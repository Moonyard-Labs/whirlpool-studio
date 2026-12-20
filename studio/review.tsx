import { createSignal, For, Show, onMount } from 'solid-js';
import { base64, card, testClip } from './mock.ts';
import type { CutView } from './timeline.ts';
import type { CutRecord, Command } from './model.ts';
import type { Context } from './creative.tsx';
import { inputs, isVideo, type Project, type Shot, type Story } from './model.ts';
export function Takes(c: Context & { shot: Shot; choose: (id: string) => void }) {
  const uri = (name: string) => '/media/' + c.base().project + '/' + name;
  const image = () => c.shot.takes.find((t) => t.id === c.shot.approvedTake && !isVideo(t.file));
  function mock(video: boolean) {
    c.run(async () => {
      const source = video ? 'Mock zoom clip' : 'Mock test card';
      const data = video ? await testClip(uri(image()!.file), c.shot.duration) : card();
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
      <button disabled={c.dirty()} onClick={() => mock(false)}>
        Mock · add test card
      </button>
      <Show when={image()}>
        <button disabled={c.dirty()} onClick={() => mock(true)}>
          Mock · zoom approved image to WebM
        </button>
      </Show>
      <section>
        <For each={c.shot.takes}>
          {(take) => (
            <div>
              <Show
                when={isVideo(take.file)}
                fallback={
                  <a target="_blank" rel="noreferrer" href={uri(take.file)}>
                    <img src={uri(take.file)} alt={take.source} />
                  </a>
                }
              >
                <video controls src={uri(take.file)} />
              </Show>
              <small>
                {take.source} · {take.file.slice(0, 8)}{' '}
                {inputs(c.shot) !== take.input ? '· Spec changed' : ''}
              </small>
              <button disabled={take.id === c.shot.approvedTake} onClick={() => c.choose(take.id)}>
                {take.id === c.shot.approvedTake ? 'Approved' : 'Approve take'}
              </button>
            </div>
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
      <button
        disabled={c.dirty()}
        onClick={() =>
          load({ op: 'compose', ...c.base(), story: c.story().id, width: width(), height: height() })
        }
      >
        Build desktop composition
      </button>
      <For each={cuts()}>
        {(cut) => (
          <button disabled={c.dirty()} onClick={() => load({ op: 'readCut', ...c.base(), cut: cut.id })}>
            Load · {new Date(cut.created).toLocaleString()}
          </button>
        )}
      </For>
      <Show when={view()}>
        {(v) => (
          <>
            <p>
              Open this folder in the desktop editor to trim, preview and export. Reload after manual
              edits.
            </p>
            <code>{v().folder}</code>
            <pre>{v().source}</pre>
            <Show when={v().source !== v().cut.source}>
              <button disabled={c.dirty()} onClick={() => load({ op: 'recordCut', ...base() })}>
                Record desktop changes
              </button>
            </Show>
            <label>
              Shot
              <select
                value={c.selected() || ''}
                onChange={(e) => {
                  c.pick(e.currentTarget.value);
                  preview(undefined);
                }}
              >
                <For each={c.story().shots}>
                  {(s) => (
                    <option selected={s.id === c.selected()} value={s.id}>
                      {s.scene} · {s.id.slice(0, 6)}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <label>
              Codex · one numeric clip change
              <input
                placeholder="Set the end time to 3 seconds"
                value={instruction()}
                onInput={(e) => say(e.currentTarget.value)}
              />
            </label>
            <button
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
            </button>
            <Show when={proposal()}>
              {(p) => (
                <>
                  <p>
                    {p().patch.field} → {p().patch.value}. Fork copies the entry and registered media
                    only.
                  </p>
                  <button
                    disabled={c.dirty()}
                    onClick={() => load({ op: 'forkCut', ...base(), ...p() })}
                  >
                    Apply in new cut
                  </button>
                  <button onClick={() => preview(undefined)}>Reject</button>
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
    [old, inspect] = createSignal<Story>();
  onMount(() =>
    c.run(async () => {
      list(await c.request({ op: 'history', ...c.base() }));
    }),
  );
  function restore(s: Shot) {
    c.edit({
      shots: c.story().shots.map((now) => (now.id === s.id ? { ...s, takes: now.takes } : now)),
    });
    c.pick(s.id);
    c.setPage('Storyboard');
  }
  return (
    <article>
      <h2>Project revisions</h2>
      <select
        disabled={c.dirty()}
        onChange={(e) => {
          const revision = e.currentTarget.value;
          inspect(undefined);
          if (revision)
            c.run(async () => {
              const p = await c.request<Project>({ op: 'inspect', ...c.base(), revision });
              const s = p.stories.find((s) => s.id === c.story().id);
              if (!s) throw Error('Story did not exist yet');
              inspect(s);
            });
        }}
      >
        <option value="">Compare a revision…</option>
        <For each={entries()}>
          {(line) => (
            <option value={line.split(' ')[0]}>
              {line.slice(0, 7)} · {line.slice(line.indexOf(' ') + 1)}
            </option>
          )}
        </For>
      </select>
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
            <button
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
            </button>
            <For each={s().shots}>
              {(shot) => (
                <details>
                  <summary>
                    {shot.scene} · {shot.id.slice(0, 6)}
                  </summary>
                  <pre>{JSON.stringify(shot, null, 2)}</pre>
                  <button
                    disabled={c.dirty() || !c.story().shots.some((x) => x.id === shot.id)}
                    onClick={() => restore(shot)}
                  >
                    Restore shot only
                  </button>
                </details>
              )}
            </For>
          </>
        )}
      </Show>
    </article>
  );
}
