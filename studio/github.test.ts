import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from './store.ts';
import { command, shortDefaults, type Snapshot } from './model.ts';
import { repositoryManager } from './github.ts';

const repo = 'team/movie';
const token = 'host-secret';
function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'whirlpool-github-'));

  const alice = new Store(join(root, 'alice')),
    bob = new Store(join(root, 'bob'));
  const info = { private: true, visibility: 'private', full_name: repo, default_branch: 'production' };
  let revision = 0;
  const file = { size: 0, type: 'file', encoding: 'base64', content: '', sha: '' };
  const send: typeof fetch = async (url, options) => {
    assert.equal(options?.redirect, 'error');
    assert.equal(new Headers(options?.headers).get('Authorization'), 'Bearer host-secret');
    const base = 'https://api.github.com/repos/' + repo;
    if (url === base) return Response.json(info);
    const path = base + '/contents/whirlpool/production.json';
    if (options?.method === 'PUT') {
      assert.equal(url, path);
      const data = JSON.parse(String(options.body));
      assert.equal(data.branch, info.default_branch);
      assert.equal(data.sha, file.sha || undefined);
      file.content = data.content;
      file.sha = String(++revision).padStart(40, '0');
      return Response.json({ content: file });
    }
    assert.equal(url, path + '?ref=production');
    return file.sha ? Response.json(file) : new Response(null, { status: 404 });
  };
  const first = repositoryManager(alice, send),
    second = repositoryManager(bob, send);
  t.after(() => {
    first.close();
    second.close();
    rmSync(root, { recursive: true, force: true });
  });
  const sync = (db: Store, s: Parameters<typeof first.execute>[1]) =>
    (db === alice ? first : second).execute(repo, s);
  return { alice, bob, info, file, sync, first, second };
}
test('two private workspaces share production revisions and block divergent edits', async (t) => {
  const { alice, bob, sync, file, first: manager } = setup(t);
  const initial = alice.run({ op: 'create', title: 'Movie', sample: true }) as Snapshot;
  const project = initial.project.id;
  const local = (db: Store) => ({ project, head: db.open(project).head });
  initial.project.stories[0].production = shortDefaults;
  initial.project.cuts.push({
    id: crypto.randomUUID(),
    story: initial.project.stories[0].id,
    source: 'local code',
    created: 'today',
  });
  alice.commit(initial.project, 'Add production');
  const first = local(alice);
  await sync(alice, { action: 'connect', local: first, token });
  await sync(alice, { action: 'push', ...first, sha: null });
  const saved = Buffer.from(file.content, 'base64').toString();
  assert.doesNotMatch(saved, /local code|host-secret|"jobs"|"cuts"/);
  const sha = file.sha;
  await sync(bob, { action: 'import', token, sha });
  assert.deepEqual(bob.open(project).project.stories, initial.project.stories);
  await assert.rejects(sync(bob, { action: 'import', token, sha }), /existing/);
  bob.run({ op: 'add', ...local(bob), title: 'Second' });
  await sync(bob, { action: 'push', ...local(bob), sha });
  await assert.rejects(sync(alice, { action: 'pull', ...first, sha }), /Remote changed/);
  manager.close();
  assert.deepEqual(manager.list(project), [{ repo, connected: false }]);
  await sync(alice, { action: 'connect', local: first, token });
  await sync(alice, { action: 'pull', ...first, sha: file.sha });
  assert.equal(alice.open(project).project.cuts[0].source, 'local code');
  assert.equal(alice.open(project).project.stories.length, 2);
  await assert.rejects(sync(alice, { action: 'push', ...first, sha: file.sha }), /Newer/);
  for (const db of [alice, bob]) db.run({ op: 'add', ...local(db), title: db.root });
  await sync(alice, { action: 'push', ...local(alice), sha: file.sha });
  for (const action of ['push', 'pull'] as const)
    await assert.rejects(sync(bob, { action, ...local(bob), sha: file.sha }), /Cannot sync/);
});
test('reject public, unconfigured and malformed repositories and executable state', async (t) => {
  const { alice, sync, info, file } = setup(t);
  const check = { action: 'connect', token } as const;
  assert.throws(() => command.parse({ op: 'github', repo: 'team/..', sync: check }));

  info.private = false;
  await assert.rejects(sync(alice, check), /private/);
  info.private = true;
  file.sha = 'a'.repeat(40);
  file.content = Buffer.from(
    JSON.stringify((alice.run({ op: 'create', title: 'test' }) as Snapshot).project),
  ).toString('base64');
  await assert.rejects(sync(alice, check), /Invalid Whirlpool/);
});

test('repository settings isolate projects, persist names only and disconnect immediately', async (t) => {
  const { alice, first } = setup(t);
  const create = () => {
    const { project, head } = alice.run({ op: 'create', title: 'Film' }) as Snapshot;
    return { project: project.id, head };
  };
  const local = create(),
    other = create();
  const connect = { action: 'connect', local, token } as const;
  await first.execute(repo, connect);
  await first.execute(repo, connect);
  assert.deepEqual(first.list(local.project), [{ repo, connected: true }]);
  assert.deepEqual(first.list(other.project), []);
  await assert.rejects(first.execute(repo, { action: 'check', local: other }), /Reconnect/);
  assert.ok(!alice.git(local.project, 'config', '--local', '--list').includes(token));
  first.close();
  const settings = readFileSync(join(alice.root, 'settings.sqlite'));
  assert.ok(settings.includes(repo));
  assert.ok(!settings.includes(token));
  assert.deepEqual(first.list(local.project), [{ repo, connected: false }]);
  await first.execute(repo, connect);
  assert.deepEqual(await first.execute(repo, { action: 'disconnect', ...local }), []);
  await assert.rejects(first.execute(repo, { action: 'check', local }), /Reconnect/);
  assert.equal(alice.open(local.project).head, local.head);
});
