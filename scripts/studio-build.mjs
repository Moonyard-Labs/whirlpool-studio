import { spawnSync } from 'node:child_process';
import { existsSync, renameSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const modules = join(root, 'node_modules');
const target = join(modules, '.whirlpool');

function run(executable, args, log) {
  log.push('$ ' + [executable, ...args].join(' '));
  const result = spawnSync(executable, args, {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
  });
  if (result.stdout?.trim()) log.push(result.stdout.trimEnd());
  if (result.stderr?.trim()) log.push(result.stderr.trimEnd());
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const error = Error('Studio build failed: ' + [executable, ...args.slice(0, 3)].join(' '));
    error.log = log;
    throw error;
  }
}

// Build both artifacts away from the live directory; only a complete build replaces it.
export function buildStudio() {
  const id = `${process.pid}-${Date.now()}`;
  const staging = join(modules, `.whirlpool-stage-${id}`);
  const previous = join(modules, `.whirlpool-previous-${id}`);
  const log = [];
  try {
    run(
      process.execPath,
      [
        join(modules, 'vite/bin/vite.js'),
        'build',
        'apps/web',
        '--mode',
        'workspace',
        '--outDir',
        staging,
        '--emptyOutDir',
      ],
      log,
    );
    run(
      join(modules, 'esbuild/bin/esbuild'),
      [
        'apps/desktop/src/edit.ts',
        '--bundle',
        '--platform=node',
        '--format=esm',
        '--external:ts-morph',
        '--outfile=' + join(staging, 'edits.mjs'),
      ],
      log,
    );
    for (const file of ['workspace.html', 'edits.mjs', 'assets']) {
      if (!existsSync(join(staging, file))) {
        const error = Error(`Studio build is missing ${file}`);
        error.log = log;
        throw error;
      }
    }
    const hadPrevious = existsSync(target);
    if (hadPrevious) renameSync(target, previous);
    try {
      renameSync(staging, target);
    } catch (error) {
      if (hadPrevious && !existsSync(target)) renameSync(previous, target);
      throw error;
    }
    if (hadPrevious) rmSync(previous, { recursive: true, force: true });
    return log;
  } finally {
    if (existsSync(staging)) rmSync(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const log = buildStudio();
    process.stdout.write(log.join('\n') + '\nStudio assets rebuilt.\n');
  } catch (error) {
    if (error.log) process.stderr.write(error.log.join('\n') + '\n');
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
