import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { inputs, isVideo, type Command, type Job } from './model.ts';
import { hash, register } from './media.ts';
import { SshTunnel } from './ssh.ts';
import type { Store } from './store.ts';

class UnconfirmedSubmission extends Error {}
class RejectedRequest extends Error {}
class ExecutionFailure extends Error {}
const file = z.object({
  filename: z.string(),
  subfolder: z.string().default(''),
  type: z.literal('output'),
});
const output = z.object({
  images: z.array(z.unknown()).optional(),
  gifs: z.array(z.unknown()).optional(),
  videos: z.array(z.unknown()).optional(),
});
const history = z.object({
  status: z.object({ status_str: z.string() }).optional(),
  outputs: z.record(z.string(), z.unknown()).optional(),
});
export class Comfy {
  url: string;
  token?: string;
  tunnel?: SshTunnel;
  static configured(env: NodeJS.ProcessEnv) {
    const api = new Comfy(env.COMFY_URL || 'http://127.0.0.1:8188', env.COMFY_TOKEN);
    if (env.COMFY_SSH) {
      api.tunnel = new SshTunnel(env);
      api.url = api.tunnel.endpoint;
    }
    return api;
  }
  async check() {
    const stats = z.object({
      system: z.object({ comfyui_version: z.string().optional() }),
      devices: z.array(z.object({ name: z.string() })),
    }).parse(await (await this.send('/system_stats')).json());
    return [this.url, 'ComfyUI ' + (stats.system.comfyui_version || ''), ...stats.devices.map(d => d.name)].join(' · ');
  }
  constructor(endpoint: string, token?: string) {
    const u = new URL(endpoint);
    if (
      u.username ||
      u.password ||
      u.search ||
      u.hash ||
      !(
        u.protocol === 'https:' ||
        (u.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
      )
    )
      throw Error('Use HTTPS or a loopback tunnel for ComfyUI');
    this.url = u.href.replace(/\/$/, '');
    this.token = token;
  }
  async send(path: string, body?: FormData | object) {
    const headers = new Headers();
    if (this.token) headers.set('Authorization', 'Bearer ' + this.token);
    if (body && !(body instanceof FormData)) headers.set('Content-Type', 'application/json');
    const transport: object = this.tunnel ? { dispatcher: await this.tunnel.connect() } : {};
    const origin = this.tunnel ? 'http://127.0.0.1' : this.url;
    const r = await fetch(origin + path, {
      ...transport,
      redirect: 'error',
      headers,
      method: body ? 'POST' : 'GET',
      body: body instanceof FormData ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    }).catch(() => {
      throw Error(
        'Cannot reach ComfyUI at ' + this.url + '. Check the server, tunnel and COMFY_URL.',
      );
    });
    if (!r.ok) {
      const Failure = r.status === 400 || r.status === 422 ? RejectedRequest : Error;
      throw new Failure(
        'ComfyUI ' +
          path.split('?')[0] +
          ' returned ' +
          r.status +
          ': ' +
          (await r.text()).slice(0, 500),
      );
    }
    return r;
  }
  async submit(j: Job, dir: string) {
    const graph = structuredClone(j.graph.graph);
    const set = (mapping: string, value: string) => {
      const [node, key] = mapping.split('.');
      const target = graph[node]?.inputs;
      if (!target || !Object.hasOwn(target, key) || typeof target[key] !== 'string')
        throw Error('Expected string input at ' + mapping);
      target[key] = value;
    };
    const shot = JSON.parse(j.input);
    set(j.graph.prompt, j.reference && !j.graph.imageEdit ? shot.videoPrompt : shot.prompt);
    if (!Object.hasOwn(graph, j.graph.output)) throw Error('Output node not found');
    if (j.reference) {
      set(j.graph.reference, '');
      const form = new FormData();
      form.set(
        'image',
        new Blob([new Uint8Array(readFileSync(join(dir, 'media', j.reference)))]),
        j.reference,
      );
      const upload = z
        .object({ name: z.string(), subfolder: z.string().optional() })
        .parse(await (await this.send('/upload/image', form)).json());
      set(j.graph.reference, [upload.subfolder, upload.name].filter(Boolean).join('/'));
    }
    try {
      const result = await this.send('/prompt', {
        prompt: graph,
        client_id: j.id,
      });
      return z.object({ prompt_id: z.string().min(1) }).parse(await result.json()).prompt_id;
    } catch (e) {
      if (e instanceof RejectedRequest) throw e;
      throw new UnconfirmedSubmission(
        'Submission unconfirmed. Check queue and history. ' + String(e),
      );
    }
  }
  async recover(client: string) {
    // ComfyUI queue rows and history.prompt share [number, id, graph, extra_data, ...].
    const matches = new Set<string>();
    function inspect(row: unknown) {
      if (
        Array.isArray(row) &&
        row[3]?.client_id === client &&
        typeof row[1] === 'string' &&
        row[1]
      )
        matches.add(row[1]);
    }
    const queue = z
      .object({
        queue_running: z.array(z.unknown()),
        queue_pending: z.array(z.unknown()),
      })
      .parse(await (await this.send('/queue')).json());
    queue.queue_running.forEach(inspect);
    queue.queue_pending.forEach(inspect);
    // Read history second so a job finishing during recovery is not missed.
    const recent = z
      .record(z.string(), z.object({ prompt: z.unknown() }))
      .parse(await (await this.send('/history?max_items=100')).json());
    for (const item of Object.values(recent)) inspect(item.prompt);
    const [id] = matches;
    if (!id)
      throw Error(
        'No match in queue or latest 100 history entries. Check ComfyUI manually before retrying.',
      );
    if (matches.size !== 1) throw Error('Multiple matching prompts. Inspect ComfyUI manually.');
    return id;
  }
  async poll(j: Job) {
    const raw = z.record(z.string(), z.unknown()).parse(await (await this.send('/history/' + encodeURIComponent(j.remote))).json());
    if (!Object.hasOwn(raw, j.remote)) return;
    const item = history.parse(raw[j.remote]);
    if (item.status?.status_str === 'error')
      throw new ExecutionFailure('ComfyUI execution failed. Inspect server history for ' + j.remote);
    const out = output.parse(item.outputs?.[j.graph.output]);
    const first = [...(out.videos || []), ...(out.gifs || []), ...(out.images || [])]
      .map((item) => file.safeParse(item).data)
      .find((item) => item !== undefined);
    if (!first) throw Error('No supported output. Check the output node ID.');
    const res = await this.send('/view?' + new URLSearchParams(first));
    if (Number(res.headers.get('content-length')) > 256000000) throw Error('Output exceeds 256 MB');
    return Buffer.from(await res.arrayBuffer());
  }
}
export type Work = Extract<Command, { op: 'submit' | 'refresh' | 'cancel' | 'abandon' }>;
export async function processJob(db: Store, api: Comfy, c: Work) {
  const p = db.current(c.project, c.head);
  const story = p.stories.find(
    (s) => s.id === (c.op === 'submit' ? c.story : p.jobs.find((j) => j.id === c.job)?.story),
  );
  const shot = story?.shots.find(
    (s) => s.id === (c.op === 'submit' ? c.shot : p.jobs.find((j) => j.id === c.job)?.shot),
  );
  if (!story || !shot) throw Error('Select a saved shot');
  const dir = db.dir(p.id);
  if (c.op === 'submit') {
    const reference = c.workflow.reference
      ? shot.takes.find((t) => t.id === shot.approvedTake)?.file
      : null;
    if (reference === undefined || (reference && isVideo(reference)))
      throw Error('Approve a reference image first');
    const key = hash(JSON.stringify([api.url, shot.id, inputs(shot), c.workflow, reference]));
    if (p.jobs.some((j) => j.hash === key && ['submitting', 'queued', 'complete'].includes(j.status)))
      throw Error(
        'Identical job already exists. Refresh it, reuse its take or change the workflow seed.',
      );
    const job: Job = {
      id: crypto.randomUUID(),
      story: story.id,
      shot: shot.id,
      created: new Date().toISOString(),
      input: inputs(shot),
      graph: c.workflow,
      hash: key,
      endpoint: api.url,
      remote: '',
      status: 'submitting',
      error: '',
      reference,
      output: null,
    };
    p.jobs.unshift(job);
    const pending = db.commit(p, 'Request generation: ' + shot.scene);
    try {
      job.remote = await api.submit(job, dir);
      job.status = 'queued';
    } catch (e) {
      if (!(e instanceof UnconfirmedSubmission)) job.status = 'failed';
      job.error = String(e);
    }
    db.current(p.id, pending.head);
    return db.commit(p, 'Generation ' + job.status + ': ' + shot.scene);
  }
  const job = p.jobs.find((j) => j.id === c.job)!;
  if (job.endpoint !== api.url) throw Error('Reconnect to ' + job.endpoint);
  if (job.status === 'submitting' && c.op !== 'cancel') {
    if (c.op === 'abandon') {
      job.status = 'failed';
      job.error = 'Unconfirmed submission abandoned locally. No remote cancellation requested.';
    } else {
      job.remote = await api.recover(job.id);
      job.status = 'queued';
      job.error = '';
    }
    db.current(p.id, c.head);
    return db.commit(p, 'Generation ' + job.status + ': ' + shot.scene);
  }
  if (c.op === 'abandon') throw Error('Only unconfirmed submissions can be abandoned');
  if (job.status !== 'queued') throw Error('Job is not queued');
  if (c.op === 'cancel') {
    const q = z.object({ queue_pending: z.array(z.array(z.unknown())) }).parse(await (await api.send('/queue')).json());
    if (!q.queue_pending?.some((row: unknown[]) => row[1] === job.remote))
      throw Error('Not pending. Refresh instead; running jobs are not interrupted.');
    await api.send('/queue', { delete: [job.remote] });
    job.status = 'cancelled';
  } else {
    let data;
    try {
      data = await api.poll(job);
    } catch (e) {
      if (!(e instanceof ExecutionFailure)) throw e;
      job.status = 'failed';
      job.error = e.message;
      db.current(p.id, c.head);
      return db.commit(p, 'Generation failed: ' + shot.scene);
    }
    if (!data) return db.open(p.id);
    job.output = register(dir, shot, data, 'ComfyUI ' + job.id, job.input).file;
    story.updated = new Date().toISOString();
    job.status = 'complete';
  }
  db.current(p.id, c.head);
  return db.commit(p, 'Generation ' + job.status + ': ' + shot.scene);
}
