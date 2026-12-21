import { tmpdir } from 'node:os';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { it, expect, vi } from 'vitest';
import { newStory, shotSchema } from './model.ts';
import { compose, register } from './media.ts';
vi.mock('electron', () => ({
  app: { isPackaged: false, getPath: () => tmpdir() },
  dialog: {},
  shell: {},
  ipcMain: { on: () => {} },
}));
it('compiles a generated project and round trips a timeline trim with upstream', async () => {
  const { initProject, compileProject } = await import('../apps/desktop/src/projects');
  const { applyEdits } = await import('../apps/desktop/src/edit');
  const root = mkdtempSync(join(tmpdir(), 'whirlpool-cut-'));
  try {
    const story = newStory('Pilot');
    const shot = shotSchema.parse({
      id: crypto.randomUUID(),
      sceneId: crypto.randomUUID(),
      scene: 'Harbor',
      duration: 5,
      camera: 'wide',
      lighting: '',
      location: '',
      characters: '',
      narration: '',
      action: '',
      prompt: '',
      videoPrompt: '',
    });
    story.shots = [shot];
    shot.approvedTake = register(
      root,
      shot,
      Buffer.from('00000018667479706d703432', 'hex'),
      'Test header',
    ).id;
    const dir = compose(root, story, 1080, 1920);
    await initProject(null, dir);
    expect(await compileProject(dir)).toMatchObject({ ok: true });
    const result = await applyEdits({ dir }, [
      { kind: 'set', source: 'index.tsx:shot-' + shot.id, props: { end: 3 } },
    ]);
    expect(result.skipped).toEqual([]);
    expect(readFileSync(join(dir, 'index.tsx'), 'utf8')).toContain('end={3}');
    expect(await compileProject(dir)).toMatchObject({ ok: true });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it('shares the workspace across hosts without overlapping writers or losing cuts', async () => {
  const { createWorkspace } = await import('./service.ts');
  const { applyEdits } = await import('../apps/desktop/src/edit');
  const root = mkdtempSync(join(tmpdir(), 'whirlpool-service-'));
  vi.stubEnv('WHIRLPOOL_HOME', root);
  let host: ReturnType<typeof createWorkspace> | undefined;
  try {
    host = createWorkspace(applyEdits);
    expect(() => createWorkspace(applyEdits)).toThrow(/locked/);
    await expect(host.execute({ op: 'open', project: '../' })).rejects.toThrow();
    const snap = (await host.execute({
      op: 'create',
      title: 'Pilot',
      sample: true,
    })) as import('./model.ts').Snapshot;
    const project = snap.project.id;
    const story = snap.project.stories[0];
    const shot = story.shots[0];
    const attached = (await host.execute({
      op: 'attach',
      project,
      head: snap.head,
      story: story.id,
      shot: shot.id,
      data: Buffer.from('00000018667479706d703432', 'hex').toString('base64'),
      source: 'Import',
    })) as import('./model.ts').Snapshot;
    const edited = attached.project.stories[0];
    edited.shots[0].approvedTake = edited.shots[0].takes[0].id;
    const saved = (await host.execute({
      op: 'save',
      project,
      head: attached.head,
      story: edited,
    })) as import('./model.ts').Snapshot;
    const built = (await host.execute({
      op: 'compose',
      project,
      head: saved.head,
      story: story.id,
      width: 1080,
      height: 1920,
    })) as import('./model.ts').CutView;
    host.close();
    host = createWorkspace(applyEdits);
    const reopened = await host.execute({
      op: 'readCut',
      project,
      head: built.snapshot.head,
      cut: built.cut.id,
    });
    expect(reopened).toMatchObject({ folder: built.folder, source: built.source });
  } finally {
    host?.close();
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  }
});
