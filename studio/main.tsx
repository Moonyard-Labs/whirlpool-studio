import { createSignal, For, Show, onMount } from 'solid-js';
import { render } from 'solid-js/web';
import { type Command, type Snapshot, type Story, newStory } from './model.ts';
import { Production } from './production.tsx';
import { Cut, History } from './review.tsx';
import { Assistant, Versions, Board } from './creative.tsx';
import './studio.css';

async function request<T>(c: Command): Promise<T> {
  const r = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(c),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
function Studio() {
  const [selected, pick] = createSignal<string | null>(null);
  const [chat, toggle] = createSignal(false);
  const [projects, setProjects] = createSignal<{ id: string; title: string }[]>([]);
  const [snap, setSnap] = createSignal<Snapshot>();
  const [story, setStory] = createSignal<Story>(newStory('Untitled'));
  const [page, setPage] = createSignal('Stories');
  const [dirty, setDirty] = createSignal(false),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal('');
  const [query, setQuery] = createSignal('');
  const project = () => snap()?.project;
  const base = () => ({ project: project()!.id, head: snap()!.head });
  function edit(delta: Partial<Story>) {
    setStory({ ...story(), ...delta });
    setDirty(true);
  }
  function select(s: Story) {
    if (!s.shots.some((item) => item.id === selected())) pick(s.shots[0]?.id || null);
    setStory(s);
    localStorage.story = s.id;
    setDirty(false);
  }
  function accept(v: Snapshot, key = story().id) {
    setSnap(v);
    localStorage.project = v.project.id;
    select(v.project.stories.find((s) => s.id === key) || v.project.stories[0] || newStory('Untitled'));
  }
  async function run(fn: () => Promise<void>) {
    if (busy()) return;
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const list = async () => setProjects(await request<{ id: string; title: string }[]>({ op: 'list' }));
  const open = async (key: string) => {
    accept(await request({ op: 'open', project: key }), localStorage.story);
    setPage('Stories');
    setQuery('');
  };
  function add(kind: 'create' | 'add', sample = false) {
    const title = sample
      ? 'Lighthouse Films'
      : prompt(kind === 'add' ? 'Story title' : 'Project name')?.trim();
    if (!title) return;
    run(async () => {
      const result = await request<Snapshot>(
        kind === 'create' ? { op: 'create', title, sample } : { op: 'add', title, ...base() },
      );
      accept(result, '');
      setQuery('');
      setPage(kind === 'add' ? 'Writing' : 'Stories');
      await list();
    });
  }
  function approve(id: string) {
    const s = story(),
      draft = s.drafts.find((d) => d.id === id)!;
    if (!confirm('Promote this version? The previous script remains in history.')) return;
    const drafts =
      s.script && !s.approved
        ? [...s.drafts, { id: crypto.randomUUID(), title: 'Previous script', text: s.script }]
        : s.drafts;
    run(async () =>
      accept(
        await request({
          op: 'save',
          ...base(),
          story: { ...s, drafts, script: draft.text, approved: id },
          approve: id,
        }),
      ),
    );
  }
  const context = { story, selected, pick, edit, run, base, request, dirty, setPage, accept };
  function save() {
    run(async () => accept(await request({ op: 'save', ...base(), story: story() })));
  }
  onMount(() =>
    run(async () => {
      await list();
      const key = projects().find((p) => p.id === localStorage.project)?.id || projects()[0]?.id;
      if (key) await open(key);
    }),
  );
  window.onbeforeunload = (e) => {
    if (dirty()) {
      e.preventDefault();
      e.returnValue = true;
    }
  };
  window.onkeydown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') {
      e.preventDefault();
      if (dirty()) save();
    }
  };
  const matches = () =>
    project()
      ?.stories.filter((s) =>
        (s.title + ' ' + s.series + ' ' + s.premise).toLowerCase().includes(query().toLowerCase()),
      )
      .sort((a, b) => b.updated.localeCompare(a.updated));
  return (
    <fieldset disabled={busy()}>
      <aside>
        <strong>
          <span class="studio-mark" aria-hidden="true" /> Whirlpool Studio
        </strong>
        <label>
          Project
          <select
            disabled={dirty()}
            value={project()?.id || ''}
            onChange={(e) => {
              const key = e.currentTarget.value;
              run(() => open(key));
            }}
          >
            <For each={projects()}>
              {(p) => (
                <option selected={project()?.id === p.id} value={p.id}>
                  {p.title}
                </option>
              )}
            </For>
          </select>
        </label>
        <button disabled={dirty()} onClick={() => add('create')}>
          ＋ New project
        </button>
        <Show when={project()}>
          <small>Workspace</small>
          <For each={['Stories', 'Writing', 'Storyboard', 'Production', 'Edit', 'History']}>
            {(name, i) => (
              <button
                classList={{ active: page() === name }}
                disabled={i() > 0 && !project()?.stories.length}
                onClick={() => setPage(name)}
              >
                {name}
              </button>
            )}
          </For>
          <Show when={project()?.stories.length}>
            <small>In focus</small>
            <span>{story().title}</span>
          </Show>
        </Show>
      </aside>
      <main>
        <header>
          <div>
            <small>
              {project()?.title || 'Local workspace'} / {snap()?.head.slice(0, 7) || 'Start'}
            </small>
            <h1>{page()}</h1>
          </div>
          <Show when={project()}>
            <button class="primary" disabled={dirty()} onClick={() => add('add')}>
              ＋ New story
            </button>
          </Show>
          <Show when={project()?.stories.length}>
            <button onClick={() => toggle(!chat())}>Codex</button>
          </Show>
          <Show when={dirty()}>
            <button
              onClick={() => {
                if (confirm('Discard unsaved edits?')) accept(snap()!);
              }}
            >
              Discard
            </button>
            <button class="primary" onClick={save}>
              Save revision ⌘S
            </button>
          </Show>
        </header>
        <Show when={busy()}>
          <progress />
        </Show>
        <Show when={error()}>
          <p role="alert">{error()}</p>
        </Show>
        <Show
          when={project()}
          fallback={
            <article>
              <h2>Start a production</h2>
              <p>Keep scripts and revisions together in a local Git project.</p>
              <button class="primary" onClick={() => add('create')}>
                Create project
              </button>{' '}
              <button onClick={() => add('create', true)}>Try sample project</button>
            </article>
          }
        >
          <div hidden={!chat()}>
            <Assistant {...context} />
          </div>
          <Show when={page() === 'Stories'}>
            <input
              type="search"
              placeholder="Search stories, series and premises"
              value={query()}
              onInput={(e) => setQuery(e.currentTarget.value)}
            />
            <section>
              <For
                each={matches()}
                fallback={<p>{query() ? 'No matches.' : 'Create your first story to start writing.'}</p>}
              >
                {(s) => (
                  <button
                    class="card"
                    disabled={dirty()}
                    onClick={() => {
                      select(s);
                      setPage('Writing');
                    }}
                  >
                    <small>
                      {s.series || 'Standalone'} · {s.duration}s ·{' '}
                      {s.shots.length
                        ? s.shots.filter((shot) => shot.approvedTake).length +
                          '/' +
                          s.shots.length +
                          ' takes approved'
                        : s.approved
                          ? 'Script approved'
                          : 'Draft'}
                    </small>
                    <h2>{s.title}</h2>
                    <p>{s.premise || 'No premise yet'}</p>
                    <small>{new Date(s.updated).toLocaleString()}</small>
                  </button>
                )}
              </For>
            </section>
          </Show>
          <Show when={page() === 'Writing'}>
            <article>
              <label>
                Story title
                <input value={story().title} onInput={(e) => edit({ title: e.currentTarget.value })} />
              </label>
              <section>
                <label>
                  Series
                  <input
                    value={story().series}
                    onInput={(e) => edit({ series: e.currentTarget.value })}
                  />
                </label>
                <label>
                  Duration · seconds
                  <input
                    type="number"
                    min="1"
                    list="lengths"
                    value={story().duration}
                    onInput={(e) => edit({ duration: +e.currentTarget.value })}
                  />
                  <datalist id="lengths">
                    <option value="15" />
                    <option value="30" />
                    <option value="45" />
                    <option value="60" />
                  </datalist>
                </label>
              </section>
              <label>
                Premise
                <textarea
                  rows="3"
                  value={story().premise}
                  onInput={(e) => edit({ premise: e.currentTarget.value })}
                />
              </label>
              <label>
                Script
                <textarea
                  rows="8"
                  readOnly={!!story().approved}
                  value={story().script}
                  onInput={(e) => edit({ script: e.currentTarget.value })}
                />
              </label>
              <Versions {...context} approve={approve} />
            </article>
          </Show>
          <Show when={page() === 'Storyboard'}>
            <Board {...context} />
          </Show>
          <Show when={page() === 'Production'}>
            <Production {...context} jobs={project()!.jobs} />
          </Show>
          <Show when={page() === 'Edit'}>
            <Cut {...context} cuts={project()!.cuts} />
          </Show>
          <Show when={page() === 'History'}>
            <History {...context} />
          </Show>
        </Show>
      </main>
    </fieldset>
  );
}
render(() => <Studio />, document.getElementById('root')!);
