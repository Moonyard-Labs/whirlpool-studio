import { Overview } from './overview';
import { DocumentFields } from './document-fields';
import { ProjectSettings } from './project-settings.tsx';
import { Button } from '@/components/ui/button';
import { batch, createEffect, createMemo, createSignal, For, Show, onMount, onCleanup } from 'solid-js';
import {
  DashboardSidebarHeader,
  DashboardSidebarItem,
  DashboardSidebarSection,
  DashboardSidebarTitleBar,
} from '@/components/dashboard/navigation';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogPortal,
  DialogFooter,
} from '@/components/ui/dialog';
import { request } from './client';
import { SearchInput } from '@/components/ui/search-input';
import { TextField, TextFieldInput } from '@/components/ui/text-field';
import { SelectMenu } from '@/components/ui/select-menu';
import { type JobProgress, type Snapshot, type Story, type WorkspaceAsset, newStory, referenceAssets } from '../../../../studio/model.ts';
import { Production } from './production.tsx';
import { Cut, History } from './review.tsx';
import { Assistant, Versions, Board, type GenerationKind } from './creative.tsx';
import { base64 } from './mock.ts';
import { Mcp } from './mcp.tsx';
import './workspace.css';

const pages = [
  ['Stories', 'view-grid'],
  ['Overview', 'sidebar-timeline'],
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
  const assets = createMemo(() => project() ? referenceAssets(project()!) : []);
  const [referenceChoices, setReferenceChoices] = createSignal<Record<string, string[]>>({});
  const referenceKey = (kind: GenerationKind, shot: string) =>
    `whirlpool.reference.${base().project}.${shot}.${kind}`;
  function referenceChoice(kind: GenerationKind, shot: string) {
    const key = referenceKey(kind, shot);
    const choices = referenceChoices();
    if (Object.hasOwn(choices, key)) return choices[key];
    const stored = localStorage.getItem(key);
    return stored === 'none' ? [] : stored?.split(',');
  }
  function chooseReferences(kind: GenerationKind, shot: string, ids: string[]) {
    const key = referenceKey(kind, shot);
    localStorage.setItem(key, ids.join(',') || 'none');
    setReferenceChoices((choices) => ({ ...choices, [key]: ids }));
  }
  async function uploadReference(file: File) {
    if (file.size > 65000000) throw Error('Choose an image below 65 MB');
    const { snapshot, referenceId } = await request<{ snapshot: Snapshot; referenceId: string }>({
      op: 'uploadReference',
      ...base(),
      name: file.name,
      data: await base64(file),
    });
    setSnap(snapshot);
    return referenceId;
  }
  const [progress, setProgress] = createSignal<Record<string, JobProgress>>({});
  const [progressError, setProgressError] = createSignal('');
  const importRetries = new Map<string, { after: number; detail: string }>();
  createEffect(() => {
    const saved = project();
    if (!saved?.jobs.some((job) => job.status === 'queued')) {
      setProgress({});
      setProgressError('');
      return;
    }
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    onCleanup(() => {
      stopped = true;
      clearTimeout(timer);
    });
    async function poll(project: string) {
      try {
        const result = await request<Record<string, JobProgress>>({ op: 'jobProgress', project });
        if (stopped) return;
        const terminal = Object.entries(result).filter(([, status]) =>
          status.phase === 'ready' || status.phase === 'failed' || status.phase === 'interrupted',
        );
        const next = terminal.find(([id]) => (importRetries.get(id)?.after ?? 0) <= Date.now());
        for (const [id] of terminal) {
          const retry = importRetries.get(id);
          if (retry && retry.after > Date.now())
            result[id] = { phase: 'unavailable', detail: retry.detail };
        }
        setProgress(result);
        setProgressError('');
        if (next && !busy()) {
          const [job] = next;
          await run(async () => {
            const v = await request<Snapshot>({ op: 'refresh', ...base(), job });
            importRetries.delete(job);
            if (!stopped && v.head !== snap()?.head) acceptJobRefresh(v);
          }, (e) => {
            if (stopped) return;
            const detail = 'Could not update generation. Retrying automatically. ' + String(e);
            importRetries.set(job, { after: Date.now() + 30000, detail });
            setProgress((current) => ({ ...current, [job]: { phase: 'unavailable', detail } }));
          });
        }
      } catch (e) {
        if (!stopped) {
          setProgress({});
          setProgressError(String(e));
        }
      } finally {
        if (!stopped) timer = setTimeout(() => void poll(project), 3000);
      }
    }
    void poll(saved.id);
  });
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
    select(
      v.project.stories.find((s) => s.id === key) || v.project.stories[0] || newStory('Untitled'),
    );
  }
  function acceptJobRefresh(v: Snapshot) {
    const draft = story();
    const saved = v.project.stories.find((s) => s.id === draft.id);
    // The refresh starts from our current head and only appends takes or updates job status.
    batch(() => {
      setSnap(v);
      if (saved) setStory({
        ...draft,
        updated: saved.updated,
        shots: draft.shots.map((shot) => ({
          ...shot,
          takes: saved.shots.find((item) => item.id === shot.id)?.takes ?? shot.takes,
        })),
      });
    });
  }
  function deleteAsset(asset: WorkspaceAsset, label: string) {
    if (busy()) return;
    const approved = asset.kind === 'take' && (
      story().shots.some((shot) => shot.id === asset.shot && shot.approvedTake === asset.id) ||
      project()?.stories.find((s) => s.id === asset.story)?.shots.some(
        (shot) => shot.id === asset.shot && shot.approvedTake === asset.id,
      )
    );
    if (!confirm(`Delete ${label}?${approved ? ' This clears the approval for this take.' : ''}`)) return;
    void run(async () => {
      const snapshot = await request<Snapshot>({ op: 'deleteAsset', ...base(), asset });
      batch(() => {
        setSnap(snapshot);
        if (asset.kind === 'take' && story().id === asset.story) {
          const saved = snapshot.project.stories.find((item) => item.id === asset.story)!;
          setStory((draft) => ({
            ...draft,
            updated: saved.updated,
            shots: draft.shots.map((shot) => shot.id === asset.shot ? {
              ...shot,
              takes: shot.takes.filter((take) => take.id !== asset.id),
              approvedTake: shot.approvedTake === asset.id ? null : shot.approvedTake,
            } : shot),
          }));
        }
      });
    });
  }
  async function run(fn: () => Promise<void>, onBackgroundError?: (error: unknown) => void) {
    if (busy()) return;
    setBusy(true);
    if (!onBackgroundError) setError('');
    try {
      await fn();
    } catch (e) {
      if (onBackgroundError) onBackgroundError(e);
      else setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  const list = async () =>
    setProjects(await request<{ id: string; title: string }[]>({ op: 'list' }));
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
      setPage(kind === 'add' ? 'Overview' : 'Stories');
      await list();
    });
  }
  function approve(id: string) {
    const s = story(),
      draft = s.drafts.find((d) => d.id === id)!;
    if (!confirm('Promote this version? The previous script remains in history.')) return;
    const drafts =
      s.script && !s.approved
        ? [
            ...s.drafts,
            {
              id: crypto.randomUUID(),
              title: 'Previous script',
              text: s.script,
            },
          ]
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
    progress: (id: string) => progress()[id],
    progressError,
    referenceAssets: assets,
    referenceChoice,
    chooseReferences,
    uploadReference,
    deleteAsset,
    uploadedReference: (id: string) => project()?.generationAssets?.some((asset) => asset.id === id) ?? false,
    setPage,
    accept,
  };
  const Writing = () => (
    <article>
      <DocumentFields
        label="story & script"
        fields={[
          { label: 'Story title', value: story().title, onInput: (title) => edit({ title }) },
          { label: 'Series', value: story().series, onInput: (series) => edit({ series }) },
          {
            label: 'Duration · seconds',
            value: story().duration,
            min: 1,
            list: 'lengths',
            onInput: (value) => edit({ duration: +value }),
          },
          { label: 'Premise', value: story().premise, rows: 3, onInput: (premise) => edit({ premise }) },
          {
            label: 'Script',
            value: story().script,
            rows: 8,
            onInput: story().approved ? undefined : (script) => edit({ script }),
          },
        ]}
      />
      <datalist id="lengths">
        <option value="15" />
        <option value="30" />
        <option value="45" />
        <option value="60" />
      </datalist>
      <Versions {...context} approve={approve} />
    </article>
  );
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
    <div class="workspace flex h-screen min-w-0 flex-col overflow-hidden bg-sidebar text-xs md:flex-row">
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
              disabled={busy()}
              onClick={props.dashboard}
            />
          </Show>
          <label>
            Project
            <SelectMenu
              ariaLabel="Project"
              class="mt-1 mb-3"
              disabled={busy() || dirty()}
              value={project()?.id}
              options={projects().map((p) => ({ value: p.id, label: p.title }))}
              onChange={(key) => run(() => open(key))}
            />
          </label>
          <Button variant="secondary" disabled={busy() || dirty()} onClick={() => add('create')}>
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
      <fieldset disabled={busy()} class="workspace-actions contents">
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
                          setPage('Overview');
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
                <Writing />{' '}
              </Show>
              <Show when={page() === 'Overview'}>
                <Overview
                  {...context}
                  jobs={project()!.jobs}
                  cuts={project()!.cuts}
                  writing={Writing}
                />{' '}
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
    </div>
  );
}
