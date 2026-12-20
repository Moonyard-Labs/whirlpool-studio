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
