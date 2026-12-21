import { createSignal, Show } from 'solid-js';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogPortal, DialogTitle } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { SelectMenu } from '@/components/ui/select-menu';
import type { Snapshot } from '../../../../studio/model.ts';
import { request } from './client';
import { desktopMedia, TakePreview } from './media';

// Copy into the editor's library, not into the source story or an earlier cut.
export function TakeImporter(props: { store: (blob: Blob, name: string) => Promise<void> }) {
  const [open, setOpen] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal('');
  const [projects, setProjects] = createSignal<{ id: string; title: string }[]>([]);
  const [snapshot, setSnapshot] = createSignal<Snapshot>();
  const [selected, setSelected] = createSignal('');
  const takes = () =>
    snapshot()?.project.stories.flatMap((story) =>
      story.shots.flatMap((shot, index) =>
        shot.takes.map((take) => ({
          ...take,
          label: `${story.title} / Shot ${index + 1} / ${take.source}${take.id === shot.approvedTake ? ' · Approved' : ''}`,
        })),
      ),
    ) ?? [];
  const current = () => takes().find((t) => t.id === selected());
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  }
  async function load(project: string) {
    setSnapshot(undefined);
    if (!project) return;
    setSnapshot(await request<Snapshot>({ op: 'open', project }));
    setSelected(takes()[0]?.id ?? '');
  }
  function start() {
    setOpen(true);
    run(async () => {
      const list = await request<{ id: string; title: string }[]>({ op: 'list' });
      setProjects(list);
      await load(list.find((p) => p.id === localStorage.project)?.id ?? list[0]?.id ?? '');
    });
  }
  return (
    <Dialog
      open={open()}
      onOpenChange={(value) => {
        if (!busy()) setOpen(value);
      }}
    >
      <Button
        size="icon"
        variant="ghost"
        aria-label="Import story take"
        title="Import story take"
        onClick={start}
      >
        <Icon name="sidebar-timeline" />
      </Button>
      <DialogPortal>
        <DialogContent class="text-xs" onKeyDown={(event) => event.stopPropagation()}>
          <DialogTitle>Import story take</DialogTitle>
          <Show when={error()}>
            <p role="alert" class="text-destructive">
              {error()}
            </p>
          </Show>
          <SelectMenu
            ariaLabel="Story project"
            disabled={busy()}
            value={snapshot()?.project.id}
            placeholder="Select project"
            options={projects().map((p) => ({ value: p.id, label: p.title }))}
            onChange={(project) => run(() => load(project))}
          />
          <Show
            when={current()}
            fallback={<p>{busy() ? 'Loading…' : 'No saved takes in this project.'}</p>}
          >
            {(take) => (
              <>
                <SelectMenu
                  ariaLabel="Story take"
                  disabled={busy()}
                  value={selected()}
                  placeholder="Select take"
                  options={takes().map((t) => ({ value: t.id, label: t.label }))}
                  onChange={setSelected}
                />
                <div class="grid place-items-center [&_img]:max-h-56 [&_video]:max-h-56">
                  <TakePreview project={snapshot()!.project.id} file={take().file} alt={take().label} />
                </div>
                <Button
                  disabled={busy()}
                  onClick={() =>
                    run(async () => {
                      const file = take().file;
                      await props.store(await desktopMedia(snapshot()!.project.id, file), file);
                      setOpen(false);
                    })
                  }
                >
                  Import into current folder
                </Button>
              </>
            )}
          </Show>
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
}
