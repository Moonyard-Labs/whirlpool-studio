import { Button } from '@/components/ui/button';
import { SelectMenu } from '@/components/ui/select-menu';
import { TakePreview } from './media';
import { createSignal, Index, For, Show } from 'solid-js';
import { Takes } from './review.tsx';
import { inputs } from '../../../../studio/model.ts';
import type { Ask, Proposal, Story, Shot, Snapshot, Command } from '../../../../studio/model.ts';

export type Context = {
  openEditor?: (dir: string) => Promise<void>;
  story: () => Story;
  selected: () => string | null;
  pick: (id: string) => void;
  edit: (patch: Partial<Story>) => void;
  dirty: () => boolean;
  base: () => { project: string; head: string };
  request: <T>(c: Command) => Promise<T>;
  run: (fn: () => Promise<void>) => Promise<void>;
  setPage: (page: string) => void;
  accept: (s: Snapshot) => void;
};
export function patchShot(c: Context, partial: Partial<Shot>) {
  c.edit({ shots: c.story().shots.map((s) => (s.id === c.selected() ? { ...s, ...partial } : s)) });
}
export function Assistant(c: Context) {
  const [proposal, preview] = createSignal<{ data: Proposal; head: string; story: string }>();
  const [instruction, say] = createSignal('');
  const [mode, setMode] = createSignal<Ask['mode']>('alternatives');
  function apply(p: Proposal) {
    if (p.mode === 'alternatives') c.edit({ drafts: [...c.story().drafts, ...p.drafts] });
    if (p.mode === 'breakdown') {
      c.edit({ shots: [...c.story().shots, ...p.shots] });
      c.pick(p.shots[0].id);
    }
    if (p.mode === 'shot') patchShot(c, p.shot);
    preview(undefined);
    c.setPage(p.mode === 'alternatives' ? 'Writing' : 'Storyboard');
  }
  const current = () => {
    const v = proposal();
    if (
      v &&
      v.story === c.story().id &&
      v.head === c.base().head &&
      (v.data.mode !== 'shot' || v.data.shot.id === c.selected())
    )
      return v.data;
  };
  return (
    <article class="chat">
      <small>
        Codex · {c.story().title} ·{' '}
        {c.story().shots.find((s) => s.id === c.selected())?.scene || 'Script'}
      </small>
      <SelectMenu
        ariaLabel="Proposal type"
        class="mt-1 mb-3"
        value={mode()}
        options={[
          { value: 'alternatives', label: 'Three script alternatives' },
          { value: 'breakdown', label: 'Append shot breakdown' },
          { value: 'shot', label: 'Modify selected shot' },
        ]}
        onChange={(value) => setMode(value as Ask['mode'])}
      />
      <textarea
        placeholder="Describe the change…"
        value={instruction()}
        onInput={(e) => say(e.currentTarget.value)}
      />
      <Button
        variant="secondary"
        disabled={c.dirty() || !instruction().trim()}
        onClick={() =>
          c.run(async () => {
            const story = c.story().id,
              base = c.base();
            const data = await c.request<Proposal>({
              op: 'propose',
              ...base,
              ask: { mode: mode(), instruction: instruction(), selected: c.selected(), story },
            });
            preview({ data, story, head: base.head });
          })
        }
      >
        {c.dirty() ? 'Save before asking' : 'Request proposal'}
      </Button>
      <Show when={current()}>
        {(p) => (
          <>
            <section>
              <div>
                <small>Current</small>
                <pre>
                  {p().mode === 'shot'
                    ? JSON.stringify(
                        c.story().shots.find((s) => s.id === c.selected()),
                        null,
                        2,
                      )
                    : c.story().script}
                </pre>
              </div>
              <div>
                <small>Proposed</small>
                <pre>{JSON.stringify(p(), null, 2)}</pre>
              </div>
            </section>
            <p>
              {p().mode === 'shot' ? 'Existing takes are preserved but may become stale. ' : ''}Review
              before saving. No generation will run.
            </p>
            <Button variant="secondary" disabled={c.dirty()} onClick={() => apply(p())}>
              Apply to draft
            </Button>
            <Button variant="secondary" onClick={() => preview(undefined)}>
              Reject
            </Button>
          </>
        )}
      </Show>
    </article>
  );
}
export function Versions(c: Context & { approve: (id: string) => void }) {
  return (
    <>
      <Button
        variant="secondary"
        onClick={() =>
          c.edit({
            drafts: [
              ...c.story().drafts,
              {
                id: crypto.randomUUID(),
                title: 'Version ' + (c.story().drafts.length + 1),
                text: c.story().script,
              },
            ],
          })
        }
      >
        Fork current script
      </Button>
      <section>
        <Index each={c.story().drafts}>
          {(d, i) => {
            const update = (text: string) =>
              c.edit({ drafts: c.story().drafts.map((x, j) => (i === j ? { ...x, text } : x)) });
            return (
              <div>
                <h3>{d().title}</h3>
                <textarea
                  rows="10"
                  aria-label={d().title}
                  readOnly={c.story().approved === d().id}
                  value={d().text}
                  onInput={(e) => update(e.currentTarget.value)}
                />
                <Button
                  variant="secondary"
                  disabled={c.story().approved === d().id || !d().text.trim()}
                  onClick={() => c.approve(d().id)}
                >
                  {c.story().approved === d().id ? 'Approved' : 'Approve version'}
                </Button>
              </div>
            );
          }}
        </Index>
      </section>
    </>
  );
}
export function Board(c: Context) {
  const total = () => c.story().shots.reduce((n, s) => n + s.duration, 0);
  const [wide, setWide] = createSignal(false);
  const approved = (s: Shot) => s.takes.find((t) => t.id === s.approvedTake);
  return (
    <>
      <small>
        Planned {total().toFixed(1)}s / target {c.story().duration}s
      </small>
      <Button variant="secondary" onClick={() => setWide(!wide())}>
        {wide() ? 'Grid' : 'Sequence'}
      </Button>
      <Button
        variant="secondary"
        onClick={() => {
          const id = crypto.randomUUID();
          c.edit({
            shots: [
              ...c.story().shots,
              {
                id,
                takes: [],
                approvedTake: null,
                sceneId: crypto.randomUUID(),
                scene: 'Scene ' + (c.story().shots.length + 1),
                narration: '',
                duration: 5,
                camera: '',
                action: '',
                lighting: '',
                location: '',
                characters: '',
                prompt: '',
                videoPrompt: '',
              },
            ],
          });
          c.pick(id);
        }}
      >
        ＋ Add shot
      </Button>
      <div class="mt-3 grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <section class="!mt-0" classList={{ sequence: wide() }}>
          <Index each={c.story().shots}>
            {(s, i) => (
              <Button
                variant="secondary"
                class="workspace-card"
                classList={{ active: c.selected() === s().id }}
                onClick={() => c.pick(s().id)}
              >
                <small>
                  Shot {i + 1} · {s().duration}s
                </small>
                <Show when={approved(s())}>
                  {(t) => (
                    <>
                      <TakePreview thumbnail project={c.base().project} file={t().file} alt="" />
                      <small>
                        {inputs(s()) === t().input ? 'Approved' : 'Approved · specification changed'}
                      </small>
                    </>
                  )}
                </Show>
                {s().scene} · {s().action}
              </Button>
            )}
          </Index>
        </section>
        <Show when={c.story().shots.find((s) => s.id === c.selected())}>
          {(shot) => (
            <article class="xl:sticky xl:top-20 xl:max-h-[calc(100vh-8rem)] xl:overflow-auto">
              <div class="mb-3 flex items-center justify-between">
                <h2>Shot details</h2>
                <Button variant="secondary" onClick={() => c.setPage('Production')}>
                  Generate takes
                </Button>
              </div>
              <section>
                <For
                  each={
                    [
                      'scene',
                      'camera',
                      'lighting',
                      'location',
                      'characters',
                      'action',
                      'narration',
                      'prompt',
                      'videoPrompt',
                    ] as const
                  }
                >
                  {(field) => (
                    <label>
                      {field === 'videoPrompt'
                        ? 'Video prompt'
                        : field[0].toUpperCase() + field.slice(1)}
                      <input
                        value={shot()[field]}
                        onInput={(e) => patchShot(c, { [field]: e.currentTarget.value })}
                      />
                    </label>
                  )}
                </For>
                <label>
                  Seconds
                  <input
                    type="number"
                    value={shot().duration}
                    onInput={(e) => patchShot(c, { duration: +e.currentTarget.value })}
                  />
                </label>
              </section>
              <Takes {...c} shot={shot()} choose={(approvedTake) => patchShot(c, { approvedTake })} />
            </article>
          )}
        </Show>
      </div>
    </>
  );
}
