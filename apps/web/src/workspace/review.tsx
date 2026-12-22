import { Button } from '@/components/ui/button';
import { SelectMenu } from '@/components/ui/select-menu';
import { createSignal, For, Show, onMount } from 'solid-js';
import { base64, card, testClip } from './mock.ts';
import { mediaUrl, TakePreview } from './media';
import { DeletableAsset } from './deletable-asset';
import type { CutView } from '../../../../studio/model.ts';
import type { CutRecord, Command } from '../../../../studio/model.ts';
import type { Context } from './creative.tsx';
import { inputs, isVideo, type Project, type Shot, type Story } from '../../../../studio/model.ts';
export function Takes(c: Context & { shot: Shot; choose: (id: string) => void }) {
  const image = () => c.shot.takes.find((t) => t.id === c.shot.approvedTake && !isVideo(t.file));
  function mock(video: boolean) {
    c.run(async () => {
      const source = video ? 'Mock zoom clip' : 'Mock test card';
      const url = video ? await mediaUrl(c.base().project, image()!.file) : '';
      let data: string;
      try {
        data = video ? await testClip(url, c.shot.duration) : card();
      } finally {
        if (url) URL.revokeObjectURL(url);
      }
      c.accept(
        await c.request({
          op: 'attach',
          ...c.base(),
          story: c.story().id,
          shot: c.shot.id,
          data,
          source,
        }),
      );
    });
  }
  return (
    <>
      <h3>Takes · {c.shot.takes.length}</h3>
      <label>
        {c.dirty() ? 'Save before importing' : 'Import image or video · up to 65 MB'}
        <input
          disabled={c.dirty()}
          type="file"
          accept="image/png,image/jpeg,image/webp,video/mp4,video/webm"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            if (!f) return;
            const base = c.base(),
              story = c.story().id,
              shot = c.shot.id;
            c.run(async () => {
              if (f.size > 65000000) throw Error('Choose a file below 65 MB');
              const data = await base64(f);
              c.accept(await c.request({ op: 'attach', ...base, story, shot, data, source: 'Import' }));
            });
          }}
        />
      </label>
      <Button variant="secondary" disabled={c.dirty()} onClick={() => mock(false)}>
        Mock · add test card
      </Button>
      <Show when={image()}>
        <Button variant="secondary" disabled={c.dirty()} onClick={() => mock(true)}>
          Mock · zoom approved image to WebM
        </Button>
      </Show>
      <section>
        <For each={c.shot.takes}>
          {(take) => (
            <DeletableAsset
              label={`${take.source} take`}
              onDelete={() => c.deleteAsset(
                { kind: 'take', id: take.id, story: c.story().id, shot: c.shot.id },
                `${take.source} take`,
              )}
            >
              <TakePreview project={c.base().project} file={take.file} alt={take.source} />
              <small>
                {take.source} · {take.file.slice(0, 8)}{' '}
                {inputs(c.shot) !== take.input ? '· Spec changed' : ''}
              </small>
              <Button
                variant="secondary"
                disabled={take.id === c.shot.approvedTake}
                onClick={() => c.choose(take.id)}
              >
                {take.id === c.shot.approvedTake ? 'Approved' : 'Approve take'}
              </Button>
            </DeletableAsset>
          )}
        </For>
      </section>
    </>
  );
}
type Patch = Extract<Command, { op: 'forkCut' }>['patch'];
export function Cut(c: Context & { cuts: CutRecord[] }) {
  const [view, show] = createSignal<CutView>(),
    [width, w] = createSignal(1080),
    [height, h] = createSignal(1920);
  const [instruction, say] = createSignal(''),
    [proposal, preview] = createSignal<{ shot: string; patch: Patch }>();
  const cuts = () => c.cuts.filter((x) => x.story === c.story().id);
  function load(cmd: Command) {
    c.run(async () => {
      const next = await c.request<CutView>(cmd);
      c.accept(next.snapshot);
      show(next);
      preview(undefined);
    });
  }
  const base = () => ({ ...c.base(), cut: view()!.cut.id, digest: view()!.digest });
  return (
    <article>
      <h2>Editor cuts</h2>
      <p>
        Approved takes in shot order. Missing takes leave gaps. Each build creates a separate editable
        project.
      </p>
      <section>
        <label>
          Width
          <input type="number" value={width()} onInput={(e) => w(+e.currentTarget.value)} />
        </label>
        <label>
          Height
          <input type="number" value={height()} onInput={(e) => h(+e.currentTarget.value)} />
        </label>
      </section>
      <Button
        variant="secondary"
        disabled={c.dirty()}
        onClick={() =>
          load({ op: 'compose', ...c.base(), story: c.story().id, width: width(), height: height() })
        }
      >
        Build desktop composition
      </Button>
      <For each={cuts()}>
        {(cut) => (
          <Button
            variant="secondary"
            disabled={c.dirty()}
            onClick={() => load({ op: 'readCut', ...c.base(), cut: cut.id })}
          >
            Load · {new Date(cut.created).toLocaleString()}
          </Button>
        )}
      </For>
      <Show when={view()}>
        {(v) => (
          <>
            <Show
              when={c.openEditor}
              fallback={
                <p>
                  Open this folder in the desktop editor to trim, preview and export. Reload after manual
                  edits.
                </p>
              }
            >
              {(open) => (
                <Button disabled={c.dirty()} onClick={() => c.run(() => open()(v().folder))}>
                  Open in timeline
                </Button>
              )}
            </Show>
            <code>{v().folder}</code>
            <pre>{v().source}</pre>
            <Show when={v().source !== v().cut.source}>
              <Button
                variant="secondary"
                disabled={c.dirty()}
                onClick={() => load({ op: 'recordCut', ...base() })}
              >
                Record desktop changes
              </Button>
            </Show>
            <label>
              Shot
              <SelectMenu
                ariaLabel="Shot"
                class="mt-1 mb-3"
                value={c.selected()}
                placeholder="Select shot"
                options={c.story().shots.map((s) => ({
                  value: s.id,
                  label: `${s.scene} · ${s.id.slice(0, 6)}`,
                }))}
                onChange={(value) => {
                  c.pick(value);
                  preview(undefined);
                }}
              />
            </label>
            <label>
              Codex · one numeric clip change
              <input
                placeholder="Set the end time to 3 seconds"
                value={instruction()}
                onInput={(e) => say(e.currentTarget.value)}
              />
            </label>
            <Button
              variant="secondary"
              disabled={c.dirty() || !instruction().trim() || v().source !== v().cut.source}
              onClick={() =>
                c.run(async () => {
                  const shot = c.selected()!;
                  preview({
                    shot,
                    patch: await c.request<Patch>({
                      op: 'suggestCut',
                      ...base(),
                      shot,
                      instruction: instruction(),
                    }),
                  });
                })
              }
            >
              Propose clip edit
            </Button>
            <Show when={proposal()}>
              {(p) => (
                <>
                  <p>
                    {p().patch.field} → {p().patch.value}. Fork copies the entry and registered media
                    only.
                  </p>
                  <Button
                    variant="secondary"
                    disabled={c.dirty()}
                    onClick={() => load({ op: 'forkCut', ...base(), ...p() })}
                  >
                    Apply in new cut
                  </Button>
                  <Button variant="secondary" onClick={() => preview(undefined)}>
                    Reject
                  </Button>
                </>
              )}
            </Show>
          </>
        )}
      </Show>
    </article>
  );
}
export function History(c: Context) {
  const [entries, list] = createSignal<string[]>([]),
    [old, inspect] = createSignal<Story>(),
    [revision, pickRevision] = createSignal('');
  onMount(() =>
    c.run(async () => {
      list(await c.request({ op: 'history', ...c.base() }));
    }),
  );
  function restore(s: Shot) {
    c.edit({
      shots: c.story().shots.map((now) => now.id === s.id ? {
        ...s,
        takes: now.takes,
        approvedTake: now.takes.some((take) => take.id === s.approvedTake) ? s.approvedTake : null,
      } : now),
    });
    c.pick(s.id);
    c.setPage('Storyboard');
  }
  return (
    <article>
      <h2>Project revisions</h2>
      <SelectMenu
        ariaLabel="Compare a revision"
        class="mt-1 mb-3"
        disabled={c.dirty()}
        value={revision()}
        placeholder="Compare a revision…"
        options={entries().map((line) => ({
          value: line.split(' ')[0],
          label: `${line.slice(0, 7)} · ${line.slice(line.indexOf(' ') + 1)}`,
        }))}
        onChange={(value) => {
          pickRevision(value);
          inspect(undefined);
          c.run(async () => {
            const p = await c.request<Project>({ op: 'inspect', ...c.base(), revision: value });
            const s = p.stories.find((s) => s.id === c.story().id);
            if (!s) throw Error('Story did not exist yet');
            inspect(s);
          });
        }}
      />
      <Show when={old()}>
        {(s) => (
          <>
            <section>
              <div>
                <small>Current script</small>
                <pre>{c.story().script}</pre>
              </div>
              <div>
                <small>Earlier script</small>
                <pre>{s().script}</pre>
              </div>
            </section>
            <Button
              variant="secondary"
              disabled={c.dirty()}
              onClick={() => {
                c.edit({
                  drafts: [
                    ...c.story().drafts,
                    { id: crypto.randomUUID(), title: 'Restored script', text: s().script },
                  ],
                });
                c.setPage('Writing');
              }}
            >
              Restore as alternative
            </Button>
            <For each={s().shots}>
              {(shot) => (
                <details>
                  <summary>
                    {shot.scene} · {shot.id.slice(0, 6)}
                  </summary>
                  <pre>{JSON.stringify(shot, null, 2)}</pre>
                  <Button
                    variant="secondary"
                    disabled={c.dirty() || !c.story().shots.some((x) => x.id === shot.id)}
                    onClick={() => restore(shot)}
                  >
                    Restore shot only
                  </Button>
                </details>
              )}
            </For>
          </>
        )}
      </Show>
    </article>
  );
}
