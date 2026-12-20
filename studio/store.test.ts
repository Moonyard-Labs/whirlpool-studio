import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { migrate, type Snapshot, type Project } from './model.ts';
import { Store } from './store.ts';
test('story editing survives reopening; stale writes fail', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-'));
  t.after(() => rmSync(root, { recursive: true }));
  const db = new Store(root);
  db.run({ op: 'create', title: 'Demo' });
  const project = (db.run({ op: 'list' }) as { id: string }[])[0].id;
  for (const title of ['One', 'Two']) db.run({ op: 'add', project, title, head: db.open(project).head });
  const { head, project: p } = db.open(project);
  const save = { op: 'save' as const, project, head, story: { ...p.stories[0], script: 'New script' } };
  db.run(save);
  assert.throws(() => db.run(save), /Newer/);
  const next = new Store(root).open(project).project;
  assert.deepEqual(
    next.stories.map((s) => s.script),
    ['New script', ''],
  );
  const revision = db.run({
    op: 'inspect',
    project,
    head: db.open(project).head,
    revision: head,
  }) as Project;
  assert.equal(revision.stories[0].script, '');
  const path = join(root, project, 'project.json');
  const before = readFileSync(path, 'utf8');
  const index = join(root, project, '.git', 'index.lock');
  writeFileSync(index, '');
  assert.throws(() =>
    db.run({ ...save, head: db.open(project).head, story: { ...save.story, script: 'Throw' } }),
  );
  assert.equal(readFileSync(path, 'utf8'), before);
  rmSync(index);
  writeFileSync(path, before + '\n');
  assert.throws(() => db.run({ ...save, head: db.open(project).head }), /Uncommitted/);
  assert.equal(readFileSync(path, 'utf8'), before + '\n');
});
test('migration and explicit approval protect a saved version', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-'));
  t.after(() => rmSync(root, { recursive: true }));
  const db = new Store(root);
  const { project: p, head } = db.run({ op: 'create', title: 'Sample', sample: true }) as Snapshot;
  const story = p.stories[0];
  const { id, title, series, premise, duration, updated, script } = story;
  const migrated = migrate({
    id: p.id,
    title: p.title,
    schema: 1,
    stories: [{ id, title, series, premise, duration, updated, script }],
  });
  assert.equal(migrated.stories[0].script, story.script);
  assert.deepEqual(migrated.stories[0].shots, []);
  const approve = crypto.randomUUID();
  story.drafts = [{ id: approve, title: 'Version B', text: 'B' }];
  story.approved = approve;
  story.script = 'B';
  const cmd = { op: 'save' as const, project: p.id, head, story };
  assert.throws(() => db.run(cmd), /Explicit/);
  const result = db.run({ ...cmd, approve }) as Snapshot;
  story.script = story.drafts[0].text = 'C';
  assert.throws(() => db.run({ ...cmd, head: result.head, approve }), /Fork/);
  assert.equal(db.open(p.id).project.stories[0].script, 'B');
});
