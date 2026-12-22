import { createServer } from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { WebSocketServer } from 'ws';
import { Comfy, processJob } from './comfy.ts';
import { Store } from './store.ts';
import { shotSchema, type Job, type Snapshot } from './model.ts';

test('Comfy job progress follows priority, node steps, and history without retrieving media', async (t) => {
  let running = false;
  let status: 'success' | 'interrupted' | 'error' | undefined;
  const job = { id: 'client', remote: 'prompt', graph: { output: 'save' } } as Job;
  const server = createServer((req, res) => {
    assert.equal(req.headers.authorization, 'Bearer fixture');
    assert.equal(req.method, 'GET');
    if (req.url === '/queue') return res.end(JSON.stringify({
      queue_running: running ? [[2, job.remote]] : [],
      queue_pending: running || status ? [] : [[3, 'later'], [2, job.remote], [-1, 'priority']],
    }));
    assert.equal(req.url, '/history/prompt');
    res.end(JSON.stringify(status && {
      [job.remote]: {
        status: { status_str: status === 'success' ? 'success' : 'error', messages: [
          [status === 'interrupted' ? 'execution_interrupted' : 'execution_' + status, {}],
        ] },
        outputs: status === 'success' ? { save: { images: [{ filename: 'take.png', type: 'output' }] } } : {},
      },
    } || {}));
  });
  const ws = new WebSocketServer({ server });
  ws.on('connection', (socket, req) => {
    assert.equal(req.url, '/ws?clientId=client');
    assert.equal(req.headers.authorization, 'Bearer fixture');
    socket.send(JSON.stringify({ type: 'progress', data: { prompt_id: 'prompt', node: 'sampler', value: 3, max: 8 } }));
    socket.send(JSON.stringify({ type: 'progress', data: { prompt_id: 'other', node: 'sampler', value: 8, max: 8 } }));
    socket.send('malformed');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address !== 'string');
  const api = new Comfy('http://127.0.0.1:' + address.port, 'fixture');
  t.after(() => {
    api.close();
    for (const socket of ws.clients) socket.terminate();
    ws.close();
    server.close();
  });
  job.endpoint = api.url;
  const read = async () => (await api.progress([job]))[job.id];
  assert.deepEqual(await read(), { phase: 'queued', position: 2 });
  running = true;
  assert.deepEqual(await read(), { phase: 'running' });
  let live = await read();
  for (let i = 0; i < 50 && live.phase === 'running' && !live.steps; i++) {
    await delay(20);
    live = await read();
  }
  assert.deepEqual(live, { phase: 'running', node: 'sampler', steps: { value: 3, max: 8 } });
  running = false;
  for (const [result, phase] of [['success', 'ready'], ['interrupted', 'interrupted'], ['error', 'failed']] as const) {
    status = result;
    assert.equal((await read()).phase, phase);
  }
  job.remote = '';
  assert.deepEqual(await read(), { phase: 'missing' });
  job.endpoint = 'https://different.test';
  assert.equal((await read()).phase, 'unavailable');
});

for (const mode of ['normal', 'pending', 'history', 'missing', 'ambiguous', 'rejected', 'interrupted', 'no-output', 'selected-reference'])
  test('Comfy protocol fixture: ' + mode, async (t) => {
    const confirmed = ['normal', 'interrupted', 'no-output', 'selected-reference'].includes(mode);
    const selectedImage = Buffer.from('89504e470d0a1a0a02', 'hex');
    let client = '';
    const root = mkdtempSync(join(tmpdir(), 'comfy-'));
    const calls: string[] = [];
    const server = createServer(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const path = req.url!.split('?')[0];
      calls.push(path);
      if (path === '/upload/image') {
        if (mode === 'selected-reference') assert.ok(Buffer.concat(chunks).includes(selectedImage));
        return res.end(JSON.stringify({ name: 'test.png' }));
      }
      if (path === '/prompt') {
        const { prompt, client_id } = JSON.parse(Buffer.concat(chunks).toString());
        client = client_id;
        if (mode === 'rejected') return res.writeHead(400).end('Invalid graph');
        if (!confirmed) return res.destroy();
        assert.equal(prompt[1].inputs.text, 'Dolly out');
        assert.equal(prompt[2].inputs.image, 'test.png');
        return res.end(JSON.stringify({ prompt_id: 'remote' }));
      }
      const row = [1, 'remote', {}, { client_id: client }, []];
      if (path === '/queue')
        return res.end(
          JSON.stringify({
            queue_pending: mode === 'pending' ? [row] : [],
            queue_running: mode === 'ambiguous' ? [[2, 'other', {}, { client_id: client }]] : [],
          }),
        );
      if (path === '/history')
        return res.end(
          JSON.stringify({
            unrelated: { prompt: [0, 'wrong', {}, { client_id: 'another' }] },
            ...(['ambiguous', 'history'].includes(mode) ? { remote: { prompt: row } } : {}),
          }),
        );
      if (path === '/history/remote')
        return res.end(
          JSON.stringify({
            remote: mode === 'interrupted'
              ? { status: { status_str: 'error', messages: [['execution_interrupted', {}]] } }
              : mode === 'no-output' ? { status: { status_str: 'success' }, outputs: {} } : {
              outputs: {
                3: { gifs: [{ filename: 'input.mp4', type: 'input' }, { filename: 'cut.mp4', type: 'output' }] },
              },
            },
          }),
        );
      res.end(Buffer.from('00000018667479706d703432', 'hex'));
    });
    t.after(() => {
      server.close();
      rmSync(root, { recursive: true, force: true });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw Error();
    const api = new Comfy('http://127.0.0.1:' + addr.port);
    const db = new Store(root);
    const initial = db.run({ op: 'create', title: 'Test' }) as Snapshot;
    const project = initial.project.id;
    const added = db.run({
      op: 'add',
      project,
      title: 'A',
      head: initial.head,
    }) as Snapshot;
    const s = added.project.stories[0];
    const shot = shotSchema.parse({
      id: crypto.randomUUID(),
      sceneId: crypto.randomUUID(),
      scene: 'A',
      duration: 5,
      camera: '',
      lighting: '',
      location: '',
      characters: '',
      action: '',
      narration: '',
      prompt: '',
      videoPrompt: 'Dolly out',
    });
    s.shots.push(shot);
    const saved = db.run({
      op: 'save',
      story: s,
      head: added.head,
      project,
    }) as Snapshot;
    const attached = db.run({
      op: 'attach',
      project,
      head: saved.head,
      story: s.id,
      shot: shot.id,
      source: 'Import',
      data: Buffer.from('89504e470d0a1a0a', 'hex').toString('base64'),
    }) as Snapshot;
    const story = attached.project.stories[0];
    story.shots[0].approvedTake = story.shots[0].takes[0].id;
    const approved = db.run({
      op: 'save',
      project,
      head: attached.head,
      story,
    }) as Snapshot;
    const cmd = {
      op: 'submit' as const,
      project,
      head: approved.head,
      story: s.id,
      shot: shot.id,
      workflow: {
        prompt: '1.text',
        reference: '2.image',
        output: '3',
        graph: {
          1: { class_type: 'Prompt', inputs: { text: '' } },
          2: { class_type: 'Image', inputs: { image: '' } },
          3: { class_type: 'Save', inputs: {} },
        },
      },
    };
    let request: Parameters<typeof processJob>[2] = cmd;
    if (mode === 'selected-reference') {
      const upload = {
        op: 'uploadReference' as const, project, head: approved.head, name: 'reference.png',
        data: selectedImage.toString('base64'),
      };
      assert.throws(() => db.run({ ...upload, data: 'AAAAHGZ0eXBtcDQy' }), /Choose a PNG/);
      const { snapshot, referenceId } = db.run(upload) as { snapshot: Snapshot; referenceId: string };
      const duplicate = db.run({ ...upload, head: snapshot.head }) as { snapshot: Snapshot; referenceId: string };
      assert.equal(duplicate.referenceId, referenceId);
      assert.equal(duplicate.snapshot.head, snapshot.head);
      assert.equal(snapshot.project.stories[0].shots[0].takes.length, 1);
      request = { ...cmd, head: snapshot.head, referenceId };
      await assert.rejects(processJob(db, api, { ...request, referenceId: crypto.randomUUID() }), /Select a project reference image/);
      await assert.rejects(processJob(db, api, { ...request, workflow: { ...cmd.workflow, reference: '' } }), /Map a reference input/);
    }
    let queued = await processJob(db, api, request);
    if (mode === 'rejected') {
      assert.equal(queued.project.jobs[0].status, 'failed');
      assert.match(queued.project.jobs[0].error, /Invalid graph/);
      return;
    }
    if (!confirmed) {
      const job = queued.project.jobs[0];
      assert.equal(job.status, 'submitting');
      assert.equal(client, job.id);
      await assert.rejects(processJob(db, api, { ...cmd, head: queued.head }), /Identical/);
      const lookup = {
        op: 'refresh' as const,
        project,
        head: queued.head,
        job: job.id,
      };
      const recovery = processJob(new Store(root), api, lookup);
      if (mode === 'missing' || mode === 'ambiguous') {
        await assert.rejects(recovery, mode === 'missing' ? /No match/ : /Multiple matching/);
        assert.equal(db.open(project).head, queued.head);
        const abandoned = await processJob(db, api, {
          ...lookup,
          op: 'abandon',
        });
        assert.equal(abandoned.project.jobs[0].status, 'failed');
        assert.deepEqual(calls, ['/upload/image', '/prompt', '/queue', '/history']);
        return;
      }
      queued = await recovery;
      assert.equal(queued.project.jobs[0].remote, 'remote');
      assert.equal(queued.project.jobs[0].error, '');
    }
    assert.equal(queued.project.jobs[0].status, 'queued');
    const next = await processJob(new Store(root), api, {
      op: 'refresh',
      project,
      head: queued.head,
      job: queued.project.jobs[0].id,
    });
    if (mode === 'interrupted' || mode === 'no-output') {
      const job = next.project.jobs[0];
      assert.equal(job.status, mode === 'interrupted' ? 'cancelled' : 'failed');
      assert.match(job.error, mode === 'interrupted' ? /interrupted/ : /No supported output/);
      assert.equal(next.project.stories[0].shots[0].takes.length, 1);
      assert.deepEqual(calls, ['/upload/image', '/prompt', '/history/remote']);
      return;
    }
    assert.equal(next.project.jobs[0].status, 'complete');
    assert.equal(next.project.stories[0].shots[0].takes.length, 2);
    assert.equal(next.project.stories[0].shots[0].approvedTake, story.shots[0].approvedTake);
    assert.deepEqual(calls, [
      '/upload/image',
      '/prompt',
      ...(confirmed ? [] : ['/queue', '/history']),
      '/history/remote',
      '/view',
    ]);
    await assert.rejects(processJob(db, api, { ...request, head: next.head }), /Identical/);
    const failed = await processJob(db, new Comfy('http://127.0.0.1:1'), {
      ...request,
      head: next.head,
    });
    assert.match(failed.project.jobs[0].error, /Cannot reach/);
  });
