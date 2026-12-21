// Explicit opt-in: runs one real GPU job and leaves the generated image on ComfyUI.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { Comfy, processJob } from './comfy.ts';
import { Store } from './store.ts';
import { workflow } from './model.ts';

const api = Comfy.configured(process.env);
try {
  console.log(await api.check());
  const queue = await (await api.send('/queue')).json();
  if (queue.queue_running.length || queue.queue_pending.length) throw Error('GPU queue busy');
  const root = mkdtempSync(join(tmpdir(), 'studio-gpu-'));
  console.log('Scratch workspace:', root);
  const db = new Store(root);
  const initial = db.run({ op: 'create', title: 'GPU check', sample: true });
  const project = initial.project.id;
  const story = initial.project.stories[0];
  const graph = JSON.parse(
    readFileSync(new URL('../docs/examples/flux3-klein-api.json', import.meta.url)),
  );
  let snap = await processJob(db, api, {
    op: 'submit',
    project,
    head: initial.head,
    story: story.id,
    shot: story.shots[0].id,
    workflow: workflow.parse({ graph, prompt: '3.text', reference: '', output: '9' }),
  });
  const job = snap.project.jobs[0];
  assert.equal(job.status, 'queued', job.error);
  console.log('Prompt:', job.remote);
  api.tunnel?.close();
  assert.equal(await api.recover(job.id), job.remote);
  for (let i = 0; i < 100 && snap.project.jobs[0].status === 'queued'; i++) {
    await delay(3000);
    snap = await processJob(new Store(root), api, {
      op: 'refresh',
      project,
      head: snap.head,
      job: job.id,
    });
  }
  const result = snap.project.jobs[0];
  assert.equal(result.status, 'complete', result.error || 'Timed out');
  const path = join(db.dir(project), 'media', result.output);
  const image = readFileSync(path);
  assert.equal(image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [512, 512]);
  assert.equal(snap.project.stories[0].shots[0].takes.length, 1);
  console.log('Retrieved 512×512 PNG:', path);
} finally {
  api.tunnel?.close();
}
