import { createSignal, Index, Show, type Component } from 'solid-js';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { AddShot, patchShot, ShotFields, type Context } from './creative';
import { TakePreview } from './media';
import { DocumentFields } from './document-fields';
import { DeletableAsset } from './deletable-asset';
import { GenerationReference, selectedReferences, submitGeneration } from './generation-reference';
import { Cut, History, Takes } from './review';
import { Jobs, Notebook } from './production';
import { inputs, isVideo, type CutRecord, type Job, type Shot } from '../../../../studio/model.ts';
import { movieWorkflow } from '../../../../studio/movie.ts';

function Preview(c: Context & { shot: Shot; video: boolean; jobs: Job[] }) {
  const [choice, select] = createSignal<string>();
  const takes = () => c.shot.takes.filter((t) => isVideo(t.file) === c.video);
  const current = () =>
    takes().find((t) => t.id === choice()) ??
    takes().find((t) => t.id === c.shot.approvedTake) ??
    takes().at(-1);
  const index = () => takes().findIndex((t) => t.id === current()?.id);
  const field = c.video ? 'videoPrompt' : 'prompt';
  const kind = c.video ? 'video' : 'image';
  const sources = () => selectedReferences(c, c.shot, kind, c.video);
  const videoBatch = () => c.video && sources().length > 1;
  const sourceLabel = () => {
    const take = current();
    const file = c.jobs.find((j) => j.shot === c.shot.id && 'ComfyUI ' + j.id === take?.source)?.reference;
    return file && (c.referenceAssets().find((asset) => asset.file === file)?.label ?? file);
  };
  const hint = () =>
    c.video && !sources().length
      ? 'Select a reference image to generate video.'
      : c.video && c.shot.duration > 10
        ? 'Motion supports up to 10 seconds.'
        : !c.shot[field].trim()
          ? 'Enter a prompt to generate.'
          : c.dirty()
            ? 'Save revision to generate.'
            : '';
  function generate() {
    c.run(async () => {
      const selected = sources();
      const asset = selected[0];
      const workflow = movieWorkflow(c.video ? 'motion' : asset ? 'reference' : 'keyframe', c.shot.duration);
      for (const { inputs } of Object.values(workflow.graph)) {
        for (const key of ['seed', 'noise_seed']) {
          if (typeof inputs[key] === 'number')
            inputs[key] = crypto.getRandomValues(new Uint32Array(1))[0];
        }
      }
      const model = c.video ? 'LTX 2.5' : asset ? 'Klein reference edit' : 'FLUX.3 Klein';
      if (
        !confirm(
            (videoBatch() ? 'Generate ' + selected.length + ' videos' : 'Generate a new ' + kind) +
            ' for ' +
            c.shot.scene +
            ' using ' +
            model +
            (videoBatch() ? ', one per selected source' : asset ? ' with ' + asset.label : '') +
            '? This submits to ComfyUI and may incur charges.',
        )
      )
        return;
      await submitGeneration(c, c.shot.id, workflow, selected);
    });
  }
  return (
    <article>
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <Icon name={c.video ? 'video' : 'image'} />
        <h2 class="mr-auto">{c.video ? 'Video' : 'Storyboard'}</h2>
        <Show when={takes().length}>
          <Button
            variant="secondary"
            aria-label={'Previous ' + kind}
            disabled={index() <= 0}
            onClick={() => select(takes()[index() - 1].id)}
          >
            ‹
          </Button>
          <small>
            {index() + 1} / {takes().length}
          </small>
          <Button
            variant="secondary"
            aria-label={'Next ' + kind}
            disabled={index() >= takes().length - 1}
            onClick={() => select(takes()[index() + 1].id)}
          >
            ›
          </Button>
        </Show>
      </div>
      <div class="grid items-start gap-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <div class="min-w-0">
          <Show
            when={current()}
            fallback={
              <div class="grid aspect-video place-content-center rounded-md border border-dashed bg-background text-xs text-muted-foreground">
                No {kind} yet
              </div>
            }
          >
            {(t) => (
              <>
                <DeletableAsset
                  label={kind + ' take'}
                  onDelete={() => c.deleteAsset(
                    { kind: 'take', id: t().id, story: c.story().id, shot: c.shot.id },
                    kind + ' take',
                  )}
                >
                  <div class="overview-preview">
                    <TakePreview project={c.base().project} file={t().file} alt={t().source} />
                  </div>
                </DeletableAsset>
                <div class="flex flex-wrap items-center justify-between gap-1">
                  <small>
                    {t().source}
                    {inputs(c.shot) !== t().input ? ' · Spec changed' : ''}
                  </small>
                  <Button
                    variant="secondary"
                    disabled={t().id === c.shot.approvedTake}
                    onClick={() => patchShot(c, { approvedTake: t().id })}
                  >
                    {t().id === c.shot.approvedTake ? 'Approved' : 'Approve ' + kind}
                  </Button>
                </div>
                <Show when={sourceLabel()}>
                  {(source) => <small>Generated from {source()}</small>}
                </Show>
              </>
            )}
          </Show>
        </div>
        <div>
          <DocumentFields
            label={c.video ? 'motion prompt' : 'image prompt'}
            fields={[{
              label: c.video ? 'Motion prompt' : 'Image prompt',
              value: c.shot[field],
              rows: 4,
              onInput: (value) => patchShot(c, { [field]: value }),
            }]}
          />
          <GenerationReference {...c} shot={c.shot} kind={kind} sources={sources()} />
          <Button
            aria-label={videoBatch() ? undefined : current() ? 'Generate alternative ' + kind : 'Generate ' + kind}
            disabled={!!hint()}
            onClick={generate}
          >
            {videoBatch() ? 'Generate ' + sources().length + ' videos' : current() ? 'Generate alternative' : 'Generate ' + kind}
          </Button>
          <small>
            {hint() || (c.video ? 'LTX 2.5' : sources().length ? 'Klein · image edit' : 'FLUX.3 Klein · text to image')}
          </small>
        </div>
      </div>
    </article>
  );
}

export function Overview(c: Context & { jobs: Job[]; cuts: CutRecord[]; writing: Component }) {
  const Writing = c.writing;
  const [review, showReview] = createSignal(false);
  const [history, inspect] = createSignal(false);
  const shot = () => c.story().shots.find((s) => s.id === c.selected());
  const frame = (s: Shot) =>
    s.takes.find((t) => !isVideo(t.file) && t.id === s.approvedTake) ??
    s.takes.findLast((t) => !isVideo(t.file));
  return (
    <div class="overview">
      <div class="mb-3 flex flex-wrap items-center gap-3">
        <h1 class="mr-auto">{c.story().title}</h1>
        <small>
          {c.story().shots.length} {c.story().shots.length === 1 ? 'shot' : 'shots'} ·{' '}
          {c.story().shots.reduce((n, s) => n + s.duration, 0)} / {c.story().duration}s
        </small>
        <AddShot {...c} />
      </div>
      <div class="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,32%)]">
        <div class="min-w-0">
          <div class="mb-2 flex gap-2 overflow-x-auto pb-2">
            <Index
              each={c.story().shots}
              fallback={
                <article class="w-full">
                  <h2>Plan the first shot</h2>
                  <p>
                    Start with the script or add a shot to pair a storyboard image with a video.
                  </p>
                </article>
              }
            >
              {(s, i) => (
                <Button
                  variant="secondary"
                  class="workspace-card scene"
                  classList={{ active: s().id === c.selected() }}
                  aria-pressed={s().id === c.selected()}
                  onClick={() => c.pick(s().id)}
                >
                  <Show
                    when={frame(s())}
                    fallback={
                      <div class="grid h-14 place-content-center rounded bg-background text-muted-foreground">
                        <Icon name="image" />
                      </div>
                    }
                  >
                    {(t) => (
                      <TakePreview thumbnail project={c.base().project} file={t().file} alt="" />
                    )}
                  </Show>
                  <span class="truncate">
                    {i + 1} · {s().scene}
                  </span>
                </Button>
              )}
            </Index>
          </div>
          <Show when={shot()}>
            {(s) => (
              <>
                <Preview {...c} shot={s()} jobs={c.jobs} video={false} />
                <Preview {...c} shot={s()} jobs={c.jobs} video />
                <Jobs {...c} jobs={c.jobs} />
                <details onToggle={(e) => showReview(e.currentTarget.open)}>
                  <summary>Import & review all takes · {s().takes.length}</summary>
                  <Show when={review()}>
                    <Takes
                      {...c}
                      shot={s()}
                      choose={(approvedTake) => patchShot(c, { approvedTake })}
                    />
                  </Show>
                </details>
              </>
            )}
          </Show>
          <details>
            <summary>Editor cuts</summary>
            <Cut {...c} cuts={c.cuts} />
          </details>
          <details onToggle={(e) => inspect(e.currentTarget.open)}>
            <summary>Revision history</summary>
            <Show when={history()}>
              <History {...c} />
            </Show>
          </details>
        </div>
        <div class="min-w-0">
          <Show when={shot()}>
            {(s) => (
              <details open>
                <summary>Shot details · {s().duration}s</summary>
                <ShotFields {...c} shot={s()} compact />
              </details>
            )}
          </Show>
          <details open>
            <summary>Story & script</summary>
            <Writing />
          </details>
          <details>
            <summary>Production notes</summary>
            <Notebook {...c} />
          </details>
        </div>
      </div>
    </div>
  );
}
