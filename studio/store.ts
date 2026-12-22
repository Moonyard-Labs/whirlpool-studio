import { register, storeMedia } from './media.ts';
import { isDeepStrictEqual } from 'node:util';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  id,
  migrate,
  sampleStory,
  validateStory,
  newStory,
  projectSchema,
  title,
  type Project,
  type Snapshot,
  type Command,
} from './model.ts';

export class Store {
  root: string;
  constructor(root: string) {
    this.root = root;
    mkdirSync(root, { recursive: true, mode: 0o700 });
  }
  dir(key: string) {
    return join(this.root, id.parse(key));
  }
  git(key: string, ...args: string[]) {
    return execFileSync(
      'git',
      [
        '-c',
        'core.hooksPath=/dev/null',
        '-c',
        'commit.gpgSign=false',
        '-c',
        'user.name=Whirlpool Studio',
        '-c',
        'user.email=studio@localhost',
        ...args,
      ],
      { cwd: this.dir(key), encoding: 'utf8', stdio: 'pipe', maxBuffer: 32000000 },
    ).trim();
  }
  open(key: string): Snapshot {
    const project = migrate(JSON.parse(readFileSync(join(this.dir(key), 'project.json'), 'utf8')));
    if (project.id !== key) throw Error('Project identity mismatch');
    return { project, head: this.git(key, 'rev-parse', 'HEAD') };
  }
  current(key: string, head: string) {
    const s = this.open(key);
    if (s.head !== head) throw Error('Newer revision exists. Copy your edits and reload.');
    if (this.git(key, 'status', '--porcelain', '--untracked-files=no'))
      throw Error('Uncommitted project edits. Review and commit them in Git first.');
    return s.project;
  }
  commit(p: Project, message: string, initial = false) {
    const key = p.id,
      file = join(this.dir(key), 'project.json');
    const previous = initial ? null : readFileSync(file);
    const write = (data: string | Buffer) => {
      const tmp = file + '.' + crypto.randomUUID();
      writeFileSync(tmp, data, { flag: 'wx' });
      renameSync(tmp, file);
    };
    write(JSON.stringify(projectSchema.parse(p), null, 2) + '\n');
    try {
      const files = initial ? ['project.json', '.gitignore'] : ['project.json'];
      if (initial) this.git(key, 'add', ...files);
      this.git(key, 'commit', '--only', '-m', message, '--', ...files);
    } catch (e) {
      if (previous) write(previous);
      throw e;
    }
    return this.open(key);
  }
  initialize(project: Project, message: string) {
    const key = project.id;
    mkdirSync(this.dir(key));
    this.git(key, 'init', '-b', 'main');
    writeFileSync(join(this.dir(key), '.gitignore'), '/media/\n/cuts/\n', {
      flag: 'wx',
    });
    return this.commit(project, message, true);
  }
  run(c: Command) {
    if (c.op === 'github' || c.op === 'repositories') throw Error('Use repository handler');
    if (c.op === 'checkComfy' || c.op === 'jobProgress') throw Error('Use ComfyUI handler');
    if (c.op === 'list')
      return readdirSync(this.root)
        .filter((k) => id.safeParse(k).success && existsSync(join(this.root, k, 'project.json')))
        .map((k) => {
          try {
            const { id, title } = this.open(k).project;
            return { id, title };
          } catch (error) {
            console.error(JSON.stringify({ project: k, error: String(error) }));
            return { id: k, title: 'Needs recovery · ' + k.slice(0, 8) };
          }
        });
    if (c.op === 'create') {
      const key = crypto.randomUUID();
      return this.initialize(
        {
          schema: 2,
          cuts: [],
          jobs: [],
          id: key,
          title: title.parse(c.title),
          stories: c.sample ? [sampleStory()] : [],
        },
        'Create ' + c.title,
      );
    }
    if (c.op === 'open') return this.open(c.project);
    const p = this.current(c.project, c.head);
    if (c.op === 'history')
      return this.git(p.id, 'log', '-100', '--format=%H %s', '--', 'project.json').split('\n');
    if (c.op === 'inspect')
      return migrate(JSON.parse(this.git(p.id, 'show', c.revision + ':project.json')));
    if (c.op === 'abandon' || c.op === 'cancel' || c.op === 'refresh' || c.op === 'submit')
      throw Error('Use job handler');
    if (c.op === 'propose') throw Error('Use agent handler');
    if (c.op === 'uploadReference') {
      const data = Buffer.from(c.data, 'base64');
      if (data.length > 65000000) throw Error('Choose an image below 65 MB');
      const file = storeMedia(this.dir(p.id), data, true);
      const assets = p.generationAssets ??= [];
      const existing = assets.find((asset) => asset.file === file);
      if (existing) return { snapshot: this.open(p.id), referenceId: existing.id };
      const referenceId = crypto.randomUUID();
      assets.push({ id: referenceId, file, name: c.name });
      return { snapshot: this.commit(p, 'Upload generation reference'), referenceId };
    }
    if (c.op === 'deleteAsset') {
      const target = c.asset;
      if (target.kind === 'reference') {
        const assets = p.generationAssets;
        if (!assets?.some((asset) => asset.id === target.id)) throw Error('Reference not found');
        p.generationAssets = assets.filter((asset) => asset.id !== target.id);
        return this.commit(p, 'Delete generation reference');
      }
      const story = p.stories.find((s) => s.id === target.story);
      const shot = story?.shots.find((s) => s.id === target.shot);
      if (!story || !shot?.takes.some((take) => take.id === target.id)) throw Error('Take not found');
      shot.takes = shot.takes.filter((take) => take.id !== target.id);
      if (shot.approvedTake === target.id) shot.approvedTake = null;
      story.updated = new Date().toISOString();
      return this.commit(p, 'Delete take from ' + shot.scene);
    }
    if (c.op === 'attach') {
      const story = p.stories.find((s) => s.id === c.story);
      if (!story) throw Error('Story not found');
      const shot = story.shots.find((s) => s.id === c.shot);
      if (!shot) throw Error('Shot not found');
      register(this.dir(p.id), shot, Buffer.from(c.data, 'base64'), c.source);
      story.updated = new Date().toISOString();
      return this.commit(p, 'Attach ' + c.source + ' to ' + shot.scene);
    }
    if (c.op === 'add') {
      p.stories.unshift(newStory(c.title));
      return this.commit(p, 'Add story: ' + c.title);
    }
    if (c.op !== 'save') throw Error('Unsupported command');
    const i = p.stories.findIndex((s) => s.id === c.story.id);
    if (i < 0) throw Error('Unknown story');
    const old = p.stories[i];
    validateStory(c.story);
    if (
      old.shots.some((s) => !c.story.shots.some((next) => next.id === s.id)) ||
      c.story.shots.some(
        (s) => !isDeepStrictEqual(s.takes, old.shots.find((prev) => prev.id === s.id)?.takes || []),
      )
    )
      throw Error('Keep registered shots and takes intact');
    if (
      old.drafts.some(
        (d) =>
          d.id === old.approved &&
          !c.story.drafts.some((next) => next.id === d.id && next.text === d.text),
      )
    )
      throw Error('Fork an approved draft before editing');
    if (
      (old.approved !== c.story.approved || (old.approved && old.script !== c.story.script)) &&
      (!c.approve || c.approve !== c.story.approved)
    )
      throw Error('Explicit approval required');
    p.stories[i] = { ...c.story, updated: new Date().toISOString() };
    return this.commit(p, (c.approve ? 'Approve script: ' : 'Edit story: ') + c.story.title);
  }
}
