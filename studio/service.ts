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
    comfy.tunnel?.close();
    rmdirSync(lock);
  }
  process.once('exit', close);
  async function execute(input: unknown) {
    if (closed) throw Error('Workspace closed');
    const c = command.parse(input);
    if ('project' in c && running.has(c.project) && c.op !== 'open')
      throw Error('Generation request in progress; retry when finished');
    let result;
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
