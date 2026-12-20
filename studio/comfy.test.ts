import { createServer } from 'node:http';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Comfy, processJob } from './comfy.ts';
import { Store } from './store.ts';
import { shotSchema, type Snapshot } from './model.ts';

test('Comfy protocol fixture: image upload, submission, reopen, retrieve, deduplicate, outage', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'comfy-'));
  const calls: string[] = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const path = req.url!.split('?')[0];
    calls.push(path);
    if (path === '/upload/image') return res.end(JSON.stringify({ name: 'test.png' }));
    if (path === '/prompt') {
      const { prompt } = JSON.parse(Buffer.concat(chunks).toString());
      assert.equal(prompt[1].inputs.text, 'Dolly out');
      assert.equal(prompt[2].inputs.image, 'test.png');
      return res.end(JSON.stringify({ prompt_id: 'remote' }));
    }
    if (path === '/history/remote')
      return res.end(
        JSON.stringify({
          remote: { outputs: { 3: { gifs: [{ filename: 'cut.mp4', type: 'output' }] } } },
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
  const added = db.run({ op: 'add', project, title: 'A', head: initial.head }) as Snapshot;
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
  const saved = db.run({ op: 'save', story: s, head: added.head, project }) as Snapshot;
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
  const approved = db.run({ op: 'save', project, head: attached.head, story }) as Snapshot;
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
  const queued = await processJob(db, api, cmd);
  assert.equal(queued.project.jobs[0].status, 'queued');
  const next = await processJob(new Store(root), api, {
    op: 'refresh',
    project,
    head: queued.head,
    job: queued.project.jobs[0].id,
  });
  assert.equal(next.project.jobs[0].status, 'complete');
  assert.equal(next.project.stories[0].shots[0].takes.length, 2);
  assert.equal(next.project.stories[0].shots[0].approvedTake, story.shots[0].approvedTake);
  assert.deepEqual(calls, ['/upload/image', '/prompt', '/history/remote', '/view']);
  await assert.rejects(processJob(db, api, { ...cmd, head: next.head }), /Identical/);
  const failed = await processJob(db, new Comfy('http://127.0.0.1:1'), { ...cmd, head: next.head });
  assert.match(failed.project.jobs[0].error, /Cannot reach/);
});
