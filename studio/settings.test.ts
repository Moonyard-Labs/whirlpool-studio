import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ProjectSettings } from './settings.ts';

test('SQLite keeps branch history separate and removes only disconnected repository records', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'studio-settings-'));
  const settings = new ProjectSettings(root);
  t.after(() => {
    settings.close();
    rmSync(root, { recursive: true, force: true });
  });
  const project = crypto.randomUUID();
  const other = crypto.randomUUID();
  settings.remember(project, 'org/film', 'main', 'first', 'old');
  settings.remember(project, 'org/film', 'main', 'second', 'new');
  settings.remember(project, 'org/film', 'review', 'third', 'preview');
  settings.remember(other, 'org/film', 'main', 'other', 'independent');
  settings.connect(project, 'org/backup');
  settings.close();

  assert.deepEqual(settings.repositories(project), ['org/backup', 'org/film']);
  assert.equal(settings.base(project, 'org/film', 'main')?.revision, 'second');
  assert.equal(settings.base(project, 'org/film', 'review')?.digest, 'preview');
  settings.disconnect(project, 'org/film');
  assert.equal(settings.base(project, 'org/film', 'main'), undefined);
  assert.equal(settings.base(project, 'org/film', 'review'), undefined);
  assert.deepEqual(settings.repositories(project), ['org/backup']);
  assert.equal(settings.base(other, 'org/film', 'main')?.revision, 'other');
});
