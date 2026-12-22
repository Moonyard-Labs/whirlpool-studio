import { repositoryManager } from './github.ts';
import { mkdirSync, rmdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { timeline } from './timeline.ts';
import { Comfy, processJob } from './comfy.ts';
import { propose } from './agent.ts';
import { Store } from './store.ts';
import { command } from './model.ts';

// One owner per workspace, whether opened by Electron or the loopback host.
export function createWorkspace(writer: typeof import('../apps/desktop/src/edit').applyEdits) {
  const running = new Set<string>();
  const comfy = Comfy.configured(process.env);
  const db = new Store(process.env.WHIRLPOOL_HOME || join(homedir(), 'Whirlpool'));
  const github = repositoryManager(db);
  const lock = join(db.root, '.studio-lock');
  try {
    mkdirSync(lock);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
    throw Error('Workspace locked. Close the other Studio host and retry.');
  }
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    process.off('exit', close);
    github.close();
    comfy.close();
    comfy.tunnel?.close();
    rmdirSync(lock);
  }
  process.once('exit', close);
  async function execute(input: unknown) {
    if (closed) throw Error('Workspace closed');
    const c = command.parse(input);
    if (c.op === 'jobProgress') {
      const { project } = db.open(c.project);
      return comfy.progress(project.jobs.filter((job) =>
        job.status === 'queued' && (!c.story || job.story === c.story),
      ));
    }
    if ('project' in c && running.has(c.project) && c.op !== 'open')
      throw Error('Project request in progress; retry when finished');
    let result;
    if (c.op === 'repositories') return github.list(c.project);
    if (c.op === 'github') {
      const key =
        'project' in c.sync ? c.sync.project : 'local' in c.sync ? c.sync.local?.project : undefined;
      if (key && running.has(key)) throw Error('Project busy. Retry when finished.');
      if (key) running.add(key);
      try {
        return await github.execute(c.repo, c.sync);
      } finally {
        if (key) running.delete(key);
      }
    }
    if (c.op === 'checkComfy') result = await comfy.check();
    else if (c.op === 'submit' || c.op === 'refresh' || c.op === 'cancel' || c.op === 'abandon') {
      running.add(c.project);
      try {
        result = await processJob(db, comfy, c);
      } finally {
        running.delete(c.project);
      }
    } else if (
      c.op === 'readCut' ||
      c.op === 'recordCut' ||
      c.op === 'suggestCut' ||
      c.op === 'forkCut' ||
      c.op === 'compose'
    ) {
      result = await timeline(db, c, writer);
    } else result = c.op === 'propose' ? await propose(c.ask, db.current(c.project, c.head)) : db.run(c);
    return result;
  }
  return { db, execute, close };
}
