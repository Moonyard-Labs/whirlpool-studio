import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WebSocket } from 'undici';
import { z } from 'zod';
import { inputs, isVideo, referenceAssets, type Command, type Job, type JobProgress } from './model.ts';
import { hash, register } from './media.ts';
import { SshTunnel } from './ssh.ts';
import type { Store } from './store.ts';

class UnconfirmedSubmission extends Error {}
class RejectedRequest extends Error {}
class ExecutionFailure extends Error {}
class ExecutionInterrupted extends Error {}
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
  status: z.object({ status_str: z.string(), messages: z.array(z.unknown()).optional() }).optional(),
  outputs: z.record(z.string(), z.unknown()).optional(),
});
const queue = z.object({
  queue_running: z.array(z.unknown()),
  queue_pending: z.array(z.unknown()),
});
const queueEntry = z.tuple([z.number(), z.string()]).rest(z.unknown());
const progressEvent = z.object({
  type: z.string(),
  data: z.object({
    prompt_id: z.string().optional(),
    node: z.string().nullish(),
    value: z.number().nonnegative().optional(),
    max: z.number().positive().optional(),
  }),
});
type Running = Extract<JobProgress, { phase: 'running' }>;
function outputFile(item: z.infer<typeof history>, job: Job) {
  const result = output.safeParse(item.outputs?.[job.graph.output]);
  if (!result.success) return;
  const { videos = [], gifs = [], images = [] } = result.data;
  return [...videos, ...gifs, ...images]
    .map((entry) => file.safeParse(entry).data)
    .find((entry) => entry !== undefined);
}
function interrupted(item: z.infer<typeof history>) {
  return item.status?.messages?.some((message) => Array.isArray(message) && message[0] === 'execution_interrupted');
}
export class Comfy {
  url: string;
  token?: string;
  tunnel?: SshTunnel;
  private watches = new Map<string, {
    progress: Running;
    renew: () => void;
    close: () => void;
  }>();
  close() {
    for (const watch of this.watches.values()) watch.close();
  }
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
    const current = queue.parse(await (await this.send('/queue')).json());
    current.queue_running.forEach(inspect);
    current.queue_pending.forEach(inspect);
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
  private async historyItem(j: Job) {
    const raw = z.record(z.string(), z.unknown()).parse(await (await this.send('/history/' + encodeURIComponent(j.remote))).json());
    if (Object.hasOwn(raw, j.remote)) return history.parse(raw[j.remote]);
  }
  private running(job: Job): Running {
    const existing = this.watches.get(job.id);
    if (existing) {
      existing.renew();
      return existing.progress;
    }
    let socket: WebSocket | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const watch = {
      progress: { phase: 'running' } as Running,
      renew() {
        clearTimeout(timer);
        timer = setTimeout(watch.close, 20000).unref();
      },
      close: () => {
        clearTimeout(timer);
        if (this.watches.get(job.id) !== watch) return;
        this.watches.delete(job.id);
        socket?.close();
      },
    };
    this.watches.set(job.id, watch);
    watch.renew();
    void (async () => {
      const dispatcher = await this.tunnel?.connect();
      if (this.watches.get(job.id) !== watch) return;
      const url = new URL((this.tunnel ? 'http://127.0.0.1' : this.url) + '/ws');
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      url.searchParams.set('clientId', job.id);
      const headers = this.token ? { Authorization: 'Bearer ' + this.token } : undefined;
      socket = new WebSocket(url, { dispatcher, headers });
      socket.addEventListener('close', watch.close);
      socket.addEventListener('error', watch.close);
      socket.addEventListener('message', (event) => {
        if (typeof event.data !== 'string') return;
        try {
          const parsed = progressEvent.safeParse(JSON.parse(event.data));
          if (!parsed.success) return;
          const { type, data } = parsed.data;
          if (data.prompt_id !== job.remote && !(type === 'executing' && !data.prompt_id)) return;
          const node = data.node ?? undefined;
          if (type === 'executing') watch.progress = { phase: 'running', node };
          if (type === 'progress' && data.value !== undefined && data.max !== undefined) {
            watch.progress = {
              phase: 'running',
              node: node ?? watch.progress.node,
              steps: { value: Math.min(data.value, data.max), max: data.max },
            };
          }
        } catch {
          // Ignore malformed provider events. HTTP polling remains authoritative.
        }
      });
    })().catch(watch.close);
    return watch.progress;
  }
  async progress(jobs: Job[]): Promise<Record<string, JobProgress>> {
    const connected = jobs.filter((job) => job.endpoint === this.url && job.remote);
    const current = connected.length ? queue.parse(await (await this.send('/queue')).json()) : undefined;
    const pending = (current?.queue_pending ?? [])
      .map((row) => queueEntry.safeParse(row).data)
      .filter((row) => row !== undefined)
      .sort(([a], [b]) => a - b);
    const statuses = await Promise.all(jobs.map(async (job): Promise<[string, JobProgress]> => {
      if (job.endpoint !== this.url)
        return [job.id, { phase: 'unavailable', detail: 'Reconnect to ' + job.endpoint }];
      if (current?.queue_running.some((row) => Array.isArray(row) && row[1] === job.remote))
        return [job.id, this.running(job)];
      this.watches.get(job.id)?.close();
      const position = pending.findIndex((row) => row[1] === job.remote) + 1;
      if (position) return [job.id, { phase: 'queued', position }];
      try {
        const item = job.remote ? await this.historyItem(job) : undefined;
        if (!item) return [job.id, { phase: 'missing' }];
        if (interrupted(item)) return [job.id, { phase: 'interrupted' }];
        if (item.status?.status_str === 'error')
          return [job.id, { phase: 'failed', detail: 'ComfyUI reported an execution error.' }];
        if (!outputFile(item, job))
          return [job.id, { phase: 'failed', detail: 'No supported output. Check the output node ID.' }];
        return [job.id, { phase: 'ready' }];
      } catch (e) {
        return [job.id, { phase: 'unavailable', detail: String(e) }];
      }
    }));
    return Object.fromEntries(statuses);
  }
  async poll(j: Job) {
    const item = await this.historyItem(j);
    if (!item) return;
    if (interrupted(item)) throw new ExecutionInterrupted('ComfyUI interrupted the workflow.');
    if (item.status?.status_str === 'error')
      throw new ExecutionFailure('ComfyUI execution failed. Inspect server history for ' + j.remote);
    const first = outputFile(item, j);
    if (!first) throw new ExecutionFailure('No supported output. Check the output node ID.');
    const res = await this.send('/view?' + new URLSearchParams(first));
    if (Number(res.headers.get('content-length')) > 256000000)
      throw new ExecutionFailure('Output exceeds 256 MB');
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
    if (c.referenceId && !c.workflow.reference) throw Error('Map a reference input before selecting an image');
    const reference = c.workflow.reference
      ? c.referenceId
        ? referenceAssets(p).find((asset) => asset.id === c.referenceId)?.file
        : shot.takes.find((t) => t.id === shot.approvedTake)?.file
      : null;
    if (reference === undefined || (reference && isVideo(reference)))
      throw Error('Select a project reference image');
    const key = hash(JSON.stringify([api.url, shot.id, inputs(shot), c.workflow, reference]));
    if (p.jobs.some((j) => j.hash === key && ['submitting', 'queued', 'complete'].includes(j.status)))
      throw Error(
        'Identical job already exists. Check its status, reuse its take or change the workflow seed.',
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
      throw Error('ComfyUI can only cancel jobs that are still pending.');
    await api.send('/queue', { delete: [job.remote] });
    job.status = 'cancelled';
  } else {
    let data;
    try {
      data = await api.poll(job);
    } catch (e) {
      if (!(e instanceof ExecutionFailure || e instanceof ExecutionInterrupted)) throw e;
      job.status = e instanceof ExecutionInterrupted ? 'cancelled' : 'failed';
      job.error = e.message;
      db.current(p.id, c.head);
      return db.commit(p, 'Generation ' + job.status + ': ' + shot.scene);
    }
    if (!data) return db.open(p.id);
    job.output = register(dir, shot, data, 'ComfyUI ' + job.id, job.input).file;
    story.updated = new Date().toISOString();
    job.status = 'complete';
  }
  db.current(p.id, c.head);
  return db.commit(p, 'Generation ' + job.status + ': ' + shot.scene);
}
