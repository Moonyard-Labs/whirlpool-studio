import { ProjectSettings } from './project-settings.tsx';
import { Button } from '@/components/ui/button';
import { createSignal, For, Show, onMount, onCleanup } from 'solid-js';
import {
  DashboardSidebarHeader,
  DashboardSidebarItem,
  DashboardSidebarSection,
  DashboardSidebarTitleBar,
} from '@/components/dashboard/navigation';
import { Dialog, DialogContent, DialogTitle, DialogPortal, DialogFooter } from '@/components/ui/dialog';
import { request } from './client';
import { SearchInput } from '@/components/ui/search-input';
import { TextField, TextFieldInput } from '@/components/ui/text-field';
import { SelectMenu } from '@/components/ui/select-menu';
import { type Snapshot, type Story, newStory } from '../../../../studio/model.ts';
import { Production } from './production.tsx';
import { Cut, History } from './review.tsx';
import { Assistant, Versions, Board } from './creative.tsx';
import { Mcp } from './mcp.tsx';
import './workspace.css';

const pages = [
  ['Stories', 'view-grid'],
  ['Writing', 'tool.pen'],
  ['Storyboard', 'image'],
  ['Production', 'video'],
  ['Edit', 'sidebar-timeline'],
  ['History', 'history'],
  ['MCP', 'ai-mcp-cli'],
];

export function Workspace(props: {
  dashboard?: () => void;
  openEditor?: (dir: string) => Promise<void>;
  guard?: (blocked: () => boolean) => void;
}) {
  const [creating, setCreating] = createSignal<'create' | 'add'>();
  const [titleInput, setTitleInput] = createSignal('');
  const [selected, pick] = createSignal<string | null>(null);
  const [chat, toggle] = createSignal(false);
  const [projects, setProjects] = createSignal<{ id: string; title: string }[]>([]);
  const [snap, setSnap] = createSignal<Snapshot>();
  const [story, setStory] = createSignal<Story>(newStory('Untitled'));
  const [page, changePage] = createSignal('Stories');
  let content!: HTMLElement;
  function setPage(next: string) {
    changePage(next);
    content.scrollTop = 0;
  }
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
    if (!sample && !creating()) {
      setTitleInput('');
      setCreating(kind);
      return;
    }
    const title = sample ? 'Lighthouse Films' : titleInput().trim();
    if (!title) return;
    setCreating(undefined);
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
  const context = {
    openEditor: props.openEditor,
    story,
    selected,
    pick,
    edit,
    run,
    base,
    request,
    dirty,
    setPage,
    accept,
  };
  function save() {
    run(async () => accept(await request({ op: 'save', ...base(), story: story() })));
  }
  const initialize = () =>
    run(async () => {
      await list();
      const key = projects().find((p) => p.id === localStorage.project)?.id || projects()[0]?.id;
      if (key) await open(key);
    });
  onMount(initialize);
  props.guard?.(dirty);
  const beforeUnload = (e: BeforeUnloadEvent) => {
    if (dirty()) {
      e.preventDefault();
      e.returnValue = true;
    }
  };
  const keydown = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') {
      e.preventDefault();
      if (dirty()) save();
    }
  };
  window.addEventListener('beforeunload', beforeUnload);
  window.addEventListener('keydown', keydown);
  onCleanup(() => {
    window.removeEventListener('beforeunload', beforeUnload);
    window.removeEventListener('keydown', keydown);
  });
  const matches = () =>
    project()
      ?.stories.filter((s) =>
        (s.title + ' ' + s.series + ' ' + s.premise).toLowerCase().includes(query().toLowerCase()),
      )
      .sort((a, b) => b.updated.localeCompare(a.updated));
  return (
    <fieldset
      disabled={busy()}
      class="workspace flex h-screen min-w-0 flex-col overflow-hidden bg-sidebar text-xs md:flex-row"
    >
      <Dialog
        open={!!creating()}
        onOpenChange={(open) => {
          if (!open) setCreating(undefined);
        }}
      >
        <DialogPortal>
          <DialogContent>
            <DialogTitle>{creating() === 'add' ? 'New story' : 'New project'}</DialogTitle>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (creating()) add(creating()!);
              }}
            >
              <TextField class="mb-4" value={titleInput()} onChange={setTitleInput}>
                <TextFieldInput
                  uiSize="compact"
                  aria-label={creating() === 'add' ? 'Story title' : 'Project name'}
                  placeholder={creating() === 'add' ? 'Story title' : 'Project name'}
                />
              </TextField>
              <DialogFooter>
                <Button variant="ghost" type="button" onClick={() => setCreating(undefined)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!titleInput().trim()}>
                  Create
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </DialogPortal>
      </Dialog>
      <aside class="relative flex min-h-0 shrink-0 flex-col md:w-69">
        <Show when={props.dashboard}>
          <div class="absolute inset-x-0 top-0 h-10" style="-webkit-app-region: drag;" />
        </Show>
        <Show when={window.desktop?.platform !== 'win32'} fallback={<DashboardSidebarTitleBar />}>
          <DashboardSidebarHeader />
        </Show>
        <div class="flex flex-col gap-2 overflow-auto px-3 pb-3">
          <Show when={props.dashboard}>
            <DashboardSidebarItem
              icon="arrow-left"
              label="Back to dashboard"
              onClick={props.dashboard}
            />
          </Show>
          <label>
            Project
            <SelectMenu
              ariaLabel="Project"
              class="mt-1 mb-3"
              disabled={dirty()}
              value={project()?.id}
              options={projects().map((p) => ({ value: p.id, label: p.title }))}
              onChange={(key) => run(() => open(key))}
            />
          </label>
          <Button variant="secondary" disabled={dirty()} onClick={() => add('create')}>
            ＋ New project
          </Button>
          <DashboardSidebarItem
            icon="settings"
            label="Project settings"
            active={page() === 'Project settings'}
            disabled={dirty()}
            onClick={() => setPage('Project settings')}
          />
          <Show when={project()}>
            <DashboardSidebarSection title="Workspace">
              <nav class="grid grid-cols-3 md:block">
                <For each={pages}>
                  {([name, icon], i) => (
                    <DashboardSidebarItem
                      icon={icon}
                      label={name}
                      active={page() === name}
                      disabled={i() > 0 && name !== 'MCP' && !project()?.stories.length}
                      onClick={() => setPage(name)}
                    />
                  )}
                </For>
              </nav>
            </DashboardSidebarSection>
            <Show when={project()?.stories.length}>
              <small>In focus</small>
              <span>{story().title}</span>
            </Show>
          </Show>
        </div>
      </aside>
      <main
        ref={content}
        class="min-h-0 min-w-0 flex-1 overflow-auto rounded-lg border bg-background md:my-2 md:mr-2"
      >
        <header class="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b bg-background px-5 py-3">
          <div class="mr-auto">
            <small>
              {project()?.title || 'Local workspace'} / {snap()?.head.slice(0, 7) || 'Start'}
            </small>
            <h1>{page()}</h1>
          </div>
          <Show when={project()}>
            <Button disabled={dirty()} onClick={() => add('add')}>
              ＋ New story
            </Button>
          </Show>
          <Show when={project()?.stories.length && page() !== 'Project settings'}>
            <Button variant="secondary" onClick={() => toggle(!chat())}>
              Codex
            </Button>
          </Show>
          <Show when={dirty()}>
            <Button
              variant="secondary"
              onClick={() => {
                if (confirm('Discard unsaved edits?')) accept(snap()!);
              }}
            >
              Discard
            </Button>
            <Button onClick={save}>Save revision ⌘S</Button>
          </Show>
        </header>
        <div class="mx-auto max-w-6xl p-5">
          <Show when={busy()}>
            <progress />
          </Show>
          <Show when={error()}>
            <p role="alert">{error()}</p>
            <Show when={!project()}>
              <Button variant="secondary" onClick={initialize}>
                Retry connection
              </Button>
            </Show>
          </Show>
          <Show when={page() === 'Project settings'}>
            <ProjectSettings
              snapshot={snap()}
              ids={projects().map((p) => p.id)}
              run={run}
              open={open}
              refresh={async (result) => {
                accept(result);
                setQuery('');
                await list();
              }}
            />
          </Show>
          <Show
            when={project() || page() === 'Project settings'}
            fallback={
              <article>
                <h2>Start a production</h2>
                <p>Keep scripts and revisions together in a local Git project.</p>
                <Button onClick={() => add('create')}>Create project</Button>{' '}
                <Button variant="secondary" onClick={() => add('create', true)}>
                  Try sample project
                </Button>
              </article>
            }
          >
            <div hidden={!chat() || page() === 'Project settings'}>
              <Show when={project()}>
                <Assistant {...context} />
              </Show>
            </div>
            <Show when={page() === 'Stories'}>
              <SearchInput
                placeholder="Search stories, series and premises"
                value={query()}
                onValue={setQuery}
              />
              <section>
                <For
                  each={matches()}
                  fallback={
                    <p>{query() ? 'No matches.' : 'Create your first story to start writing.'}</p>
                  }
                >
                  {(s) => (
                    <Button
                      variant="secondary"
                      class="workspace-card"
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
                    </Button>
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
            <Show when={page() === 'MCP'}>
              <Mcp />
            </Show>
          </Show>
        </div>
      </main>
    </fieldset>
  );
}
