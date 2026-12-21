import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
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
  assert.equal((await client.listTools()).tools.length, 5);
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
