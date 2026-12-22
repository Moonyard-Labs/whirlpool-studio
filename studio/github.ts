import { ProjectSettings } from './settings.ts';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import {
  projectSchema,
  repository,
  validateStory,
  type Command,
  type Project,
  type RepositoryStatus,
} from './model.ts';
import type { Store } from './store.ts';

type Sync = Extract<Command, { op: 'github' }>['sync'];
const shared = projectSchema.omit({ jobs: true, cuts: true });
type Shared = z.infer<typeof shared>;
const limit = 1_000_000;
function portable({ schema, id, title, generationAssets, stories }: Project): Shared {
  return { schema, id, title, ...(generationAssets ? { generationAssets } : {}), stories };
}
function fingerprint(value: Shared) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
function validate(value: Shared) {
  const ids = new Set<string>();
  for (const asset of value.generationAssets ?? []) {
    if (ids.has(asset.id)) throw Error('Duplicate production identifier');
    ids.add(asset.id);
  }
  for (const story of value.stories) {
    validateStory(story);
    for (const item of [
      story,
      ...story.drafts,
      ...story.shots,
      ...story.shots.flatMap((s) => s.takes),
    ]) {
      if (ids.has(item.id)) throw Error('Duplicate production identifier');
      ids.add(item.id);
    }
  }
}
function keepRecords(local: Shared, remote: Shared) {
  if (local.generationAssets?.some((asset) => !remote.generationAssets?.some((item) => isDeepStrictEqual(asset, item))))
    throw Error('Pull would remove or change a generation reference');
  for (const story of local.stories) {
    const next = remote.stories.find((s) => s.id === story.id);
    if (!next) throw Error('Pull would remove a story');
    for (const shot of story.shots) {
      const updated = next.shots.find((s) => s.id === shot.id);
      if (!updated || shot.takes.some((t) => !updated.takes.some((u) => isDeepStrictEqual(t, u))))
        throw Error('Pull would remove a shot or change a registered take');
    }
    if (story.approved && !next.drafts.some((d) => d.id === story.approved && d.text === story.script))
      throw Error('Pull would remove an approved draft');
  }
}
type Transfer =
  | { action: 'check'; local?: { project: string; head: string } }
  | { action: 'import'; sha: string }
  | Extract<Sync, { action: 'push' | 'pull' }>;

export function repositoryManager(db: Store, send = fetch) {
  const tokens = new Map<string, string>();
  const settings = new ProjectSettings(db.root);
  function list(project: string) {
    return settings
      .repositories(project)
      .map((repo) => ({ repo, connected: tokens.has(project + '/' + repo) }));
  }
  async function execute(name: string, sync: Sync) {
    const repo = repository.parse(name).toLowerCase();
    if (sync.action === 'connect') {
      const result = await syncRepository(
        db,
        settings,
        repo,
        { action: 'check', local: sync.local },
        sync.token,
        send,
      );
      if (!('state' in result)) throw Error('Expected repository status');
      if (sync.local && result.state !== 'other') {
        settings.connect(sync.local.project, repo);
        tokens.set(sync.local.project + '/' + repo, sync.token);
      } else if (!result.remote)
        throw Error('Create a local project before connecting an empty repository.');
      return result;
    }
    if (sync.action === 'import') {
      const result = await syncRepository(
        db,
        settings,
        repo,
        { action: 'import', sha: sync.sha },
        sync.token,
        send,
      );
      if (!('project' in result)) throw Error('Expected imported project');
      tokens.set(result.project.id + '/' + repo, sync.token);
      return result;
    }
    if (sync.action === 'disconnect') {
      db.current(sync.project, sync.head);
      settings.disconnect(sync.project, repo);
      tokens.delete(sync.project + '/' + repo);
      return list(sync.project);
    }
    const project = sync.action === 'check' ? sync.local.project : sync.project;
    const token = tokens.get(project + '/' + repo);
    if (!token) throw Error('Reconnect this repository in Project settings.');
    return syncRepository(db, settings, repo, sync, token, send);
  }
  return {
    list,
    execute,
    close() {
      tokens.clear();
      settings.close();
    },
  };
}

async function syncRepository(
  db: Store,
  settings: ProjectSettings,
  repo: string,
  sync: Transfer,
  token: string,
  send: typeof fetch,
) {
  const local = sync.action === 'check' ? sync.local : sync.action === 'import' ? undefined : sync;
  if (local) db.current(local.project, local.head);
  const api = async (path: string, body?: object) => {
    const response = await send('https://api.github.com/repos/' + repo + path, {
      method: body ? 'PUT' : 'GET',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
    }).catch(() => {
      throw Error('Could not reach GitHub. Check the connection and retry.');
    });
    if (response.status === 404 && path && !body) return null;
    if (!response.ok)
      throw Error(
        'GitHub request failed (' +
          response.status +
          '). Check access, branch rules and remote changes.',
      );
    return response.json().catch(() => {
      throw Error('Invalid GitHub response');
    });
  };
  const metadata = z
    .object({
      private: z.literal(true),
      visibility: z.literal('private'),
      full_name: z.string(),
      default_branch: z.string().min(1),
    })
    .safeParse(await api(''));
  if (!metadata.success || metadata.data.full_name.toLowerCase() !== repo.toLowerCase())
    throw Error('Only private GitHub repositories are supported');
  const info = metadata.data;
  const path = '/contents/whirlpool/production.json';
  const blob = z.string().regex(/^[a-f0-9]{40}$/);
  const response = z
    .object({
      type: z.literal('file'),
      encoding: z.literal('base64'),
      size: z.number().max(limit),
      content: z.string().max(1500000),
      sha: blob,
    })
    .nullable()
    .safeParse(await api(path + '?ref=' + encodeURIComponent(info.default_branch)));
  if (!response.success) throw Error('Expected a production file under 1 MB');
  const file = response.data;
  let remote: Shared | undefined;
  if (file !== null) {
    try {
      remote = shared.parse(JSON.parse(Buffer.from(file.content, 'base64').toString('utf8')));
      validate(remote);
    } catch {
      throw Error('Invalid Whirlpool production file');
    }
  }
  const sha: string | null = file?.sha ?? null;
  if (sync.action !== 'check' && sync.sha !== sha) throw Error('Remote changed. Check again.');
  const project = local && db.current(local.project, local.head);
  const value = project && portable(project);
  function remember(data: Shared, revision: string) {
    settings.remember(data.id, repo, info.default_branch, revision, fingerprint(data));
  }
  if (sync.action === 'import') {
    if (!remote || !sha || existsSync(db.dir(remote.id)))
      throw Error('Open the existing project to sync it');
    const result = db.initialize({ ...remote, jobs: [], cuts: [] }, 'Import from ' + repo);
    remember(remote, sha);
    return result;
  }
  const previous = value && settings.base(value.id, repo, info.default_branch);
  let state: RepositoryStatus['state'];
  if (!remote) state = previous ? 'deleted' : 'empty';
  else if (!value || value.id !== remote.id) state = 'other';
  else if (isDeepStrictEqual(value, remote)) {
    state = 'synced';
    remember(value, sha!);
  } else if (previous?.revision === sha) state = 'ahead';
  else state = previous?.digest === fingerprint(value) ? 'behind' : 'conflict';
  if (sync.action === 'check') {
    return {
      state,
      sha,
      remote: remote && {
        id: remote.id,
        title: remote.title,
        stories: remote.stories.length,
        approvals: remote.stories.filter((s) => s.approved).length,
      },
    } satisfies RepositoryStatus;
  }
  if (!project || !value) throw Error('Open a project first');
  if (sync.action === 'pull' && state === 'behind' && remote && sha) {
    keepRecords(value, remote);
    const result = db.commit({ ...project, ...remote }, 'Pull ' + repo + ' ' + sha.slice(0, 8));
    remember(remote, sha);
    return result;
  }
  if (sync.action === 'push' && (state === 'empty' || state === 'ahead')) {
    validate(value);
    const data = Buffer.from(JSON.stringify(value, null, 2) + '\n');
    if (data.length > limit) throw Error('Production exceeds the 1 MB sharing limit');
    const result = await api(path, {
      branch: info.default_branch,
      message: 'Share Whirlpool revision ' + sync.head.slice(0, 8),
      content: data.toString('base64'),
      sha: sha ?? undefined,
    });
    const revision = z.object({ content: z.object({ sha: blob }) }).parse(result).content.sha;
    remember(value, revision);
    return { project, head: sync.head };
  }
  throw Error('Cannot sync this revision. Check the repository again.');
}
