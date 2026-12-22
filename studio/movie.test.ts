import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { registerMovieTools } from './movie-mcp.ts';
import { movieWorkflow, promptNotes } from './movie.ts';
import { Store } from './store.ts';
import { command, type Snapshot } from './model.ts';

test('movie tools share saved story revisions without granting approval or rendering on preview', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'movie-'));
  const db = new Store(root);
  const snap = db.run({ op: 'create', title: 'Test', sample: true }) as Snapshot;
  const item = snap.project.stories[0];
  const project = snap.project.id,
    story = item.id,
    shot = item.shots[0].id;
  const server = new McpServer({ name: 'test', version: '1' });
  registerMovieTools(server, async (c) => db.run(command.parse(c)));
  const client = new Client({ name: 'agent', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => {
    await client.close();
    rmSync(root, { recursive: true, force: true });
  });
  assert.equal((await client.listTools()).tools.length, 9);
  const args = {
    project,
    story,
    shot,
    head: snap.head,
    production: { memory: 'Locked camera' },
    videoPrompt: 'Pan',
    approvedTake: shot,
  };
  const update = () => client.callTool({ name: 'movie_update', arguments: args });
  assert.ok(!(await update()).isError);
  assert.ok((await update()).isError);
  const current = db.open(project);
  assert.equal(current.project.stories[0].shots[0].approvedTake, null);
  assert.equal(current.project.stories[0].production?.memory, 'Locked camera');
  const result = await client.callTool({ name: 'movie_read', arguments: { project, story } });
  assert.match(JSON.stringify(result.content), /Locked camera/);
  const preview = await client.callTool({
    name: 'movie_render',
    arguments: { project, story, shot, head: current.head, stage: 'motion' },
  });
  assert.match(JSON.stringify(preview.content), /Pan/);
  assert.equal(db.open(project).head, current.head);
});

test('movie tools create a project and story, add shots and import unapproved takes', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'movie-'));
  const db = new Store(root);
  const server = new McpServer({ name: 'test', version: '1' });
  registerMovieTools(server, async (c) => db.run(command.parse(c)));
  const client = new Client({ name: 'agent', version: '1' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => {
    await client.close();
    rmSync(root, { recursive: true, force: true });
  });
  let project: string | undefined;
  const call = async (name: string, args: object) => {
    const result = await client.callTool({ name, arguments: { ...(project ? { project } : {}), ...args } });
    const text = (result.content as { text: string }[])[0].text;
    if (result.isError) throw Error(text);
    return JSON.parse(text);
  };
  await assert.rejects(call('movie_create_project', { title: ' ' }));
  const created = await call('movie_create_project', { title: 'New production' });
  project = created.project as string;
  assert.deepEqual(await client.callTool({ name: 'movie_read', arguments: {} }).then((x) =>
    JSON.parse((x.content as { text: string }[])[0].text)), [{ id: project, title: 'New production' }]);
  const story = await call('movie_create_story', { head: created.head, title: 'Episode', script: 'Boom.' });
  await assert.rejects(call('movie_create_story', { head: created.head, title: 'Stale' }), /Newer revision/);
  const target = { story: story.story };
  const shot = await call('movie_add_shot', { ...target, head: story.head, scene: 'Shot 1', duration: 3 });
  const png = join(root, 'key.png');
  writeFileSync(png, Buffer.from('89504e470d0a1a0a00000000', 'hex'));
  const text = join(root, 'secret.txt');
  writeFileSync(text, 'not media, only text');
  const into = { ...target, shot: shot.shot, head: shot.head };
  await assert.rejects(call('movie_import', { ...into, path: text }), /Expected PNG/);
  await assert.rejects(call('movie_import', { ...into, path: 'key.png' }), /absolute/);
  await assert.rejects(call('movie_import', { ...into, path: root }), /Choose a file/);
  const take = await call('movie_import', { ...into, path: png });
  await call('movie_update', { ...into, head: take.head, narration: 'Boom.', duration: 2.5 });
  const { project: saved } = db.open(project);
  assert.equal(saved.stories.length, 1);
  const item = saved.stories.find((s) => s.id === story.story);
  assert.equal(item?.script, 'Boom.');
  assert.equal(item?.approved, null);
  assert.equal(item?.shots[0].duration, 2.5);
  assert.equal(item?.shots[0].narration, 'Boom.');
  assert.deepEqual(item?.shots[0].takes.map((x) => x.id), [take.take]);
  assert.equal(item?.shots[0].approvedTake, null);
});

test('movie graphs use matching audio and video timing and separate image edit prompts', () => {
  const { graph } = movieWorkflow('motion', 4);
  const notes = promptNotes('clip.json', JSON.stringify(graph));
  assert.match(notes, /n · blurry/);
  assert.doesNotMatch(notes, /safetensors/);
  assert.equal(graph.v.inputs.length, 97);
  assert.equal(graph.a.inputs.frames_number, 97);
  assert.equal(movieWorkflow('reference', 4).imageEdit, true);
  assert.throws(() => movieWorkflow('motion', 11));
});
