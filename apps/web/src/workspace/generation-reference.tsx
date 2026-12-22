import { For, Show, type ParentProps } from 'solid-js';
import { Button } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { SelectMenu } from '@/components/ui/select-menu';
import { TakePreview } from './media';
import { DeletableAsset } from './deletable-asset';
import type { Context, GenerationKind } from './creative';
import type { Job, ReferenceAsset, Shot, Snapshot } from '../../../../studio/model.ts';

export function selectedReferences(c: Context, shot: Shot, kind: GenerationKind, useApproved: boolean) {
  const fallback = useApproved && shot.approvedTake ? [shot.approvedTake] : [];
  const selected = new Set(c.referenceChoice(kind, shot.id) ?? fallback);
  return c.referenceAssets().filter((asset) => selected.has(asset.id));
}

export async function submitGeneration(
  c: Context,
  shot: string,
  workflow: Job['graph'],
  sources: ReferenceAsset[],
) {
  const story = c.story().id;
  // Each submission updates the project revision used by the next request.
  for (const source of sources.length ? sources : [undefined]) {
    try {
      c.accept(await c.request<Snapshot>({
        op: 'submit',
        ...c.base(),
        story,
        shot,
        workflow,
        ...(source ? { referenceId: source.id } : {}),
      }));
    } catch (error) {
      if (sources.length <= 1) throw error;
      throw Error('Batch stopped at ' + source?.label + '. ' + String(error));
    }
  }
}

function ReferenceCard(props: ParentProps<{ context: Context; asset: ReferenceAsset }>) {
  return (
    <Show when={props.context.uploadedReference(props.asset.id)} fallback={props.children}>
      <DeletableAsset
        label={props.asset.label}
        onDelete={() => props.context.deleteAsset(
          { kind: 'reference', id: props.asset.id },
          props.asset.label,
        )}
      >
        {props.children}
      </DeletableAsset>
    </Show>
  );
}

export function GenerationReference(c: Context & {
  shot: Shot;
  kind: GenerationKind;
  sources: ReferenceAsset[];
}) {
  const video = () => c.kind === 'video';
  const selectedIds = () => c.sources.map((asset) => asset.id);
  return (
    <div class="mb-3 grid gap-2">
      <Show when={video()} fallback={
        <>
          <small>Image generation reference</small>
          <SelectMenu
            ariaLabel="Image generation reference"
            value={c.sources[0]?.id ?? 'none'}
            options={[
              { value: 'none', label: 'No reference image' },
              ...c.referenceAssets().map((asset) => ({ value: asset.id, label: asset.label })),
            ]}
            onChange={(id) => {
              if (id !== (c.sources[0]?.id ?? 'none'))
                c.chooseReferences(c.kind, c.shot.id, id === 'none' ? [] : [id]);
            }}
          />
          <Show when={c.sources[0]}>
            {(asset) => (
              <ReferenceCard context={c} asset={asset()}>
                <div class="generation-reference-preview">
                  <TakePreview project={c.base().project} file={asset().file} alt="Image generation reference preview" />
                </div>
              </ReferenceCard>
            )}
          </Show>
        </>
      }>
        <div role="group" aria-label="Video sources" class="grid gap-2">
          <div class="flex flex-wrap justify-between gap-1">
            <small>Video sources</small>
            <small aria-live="polite">{c.sources.length} selected</small>
          </div>
          <div class="video-source-gallery">
            <For each={c.referenceAssets()} fallback={<small>Add a storyboard image or upload a source.</small>}>
              {(asset) => {
                const checked = () => selectedIds().includes(asset.id);
                return (
                  <ReferenceCard context={c} asset={asset}>
                    <Button
                      variant="secondary"
                      class="workspace-card video-source w-full"
                      classList={{ active: checked() }}
                      aria-pressed={checked()}
                      onClick={() => c.chooseReferences(
                        c.kind,
                        c.shot.id,
                        checked() ? selectedIds().filter((id) => id !== asset.id) : [...selectedIds(), asset.id],
                      )}
                    >
                      <span class="video-source-preview">
                        <TakePreview project={c.base().project} file={asset.file} alt="" thumbnail />
                        <Show when={checked()}>
                          <span aria-hidden="true" class="video-source-check">
                            <Icon name="confirm-check" class="size-4" />
                          </span>
                        </Show>
                      </span>
                      <span class="line-clamp-2" title={asset.label}>{asset.label}</span>
                    </Button>
                  </ReferenceCard>
                );
              }}
            </For>
          </div>
          <small>ComfyUI creates one video per selected image.</small>
        </div>
      </Show>
      <label>
        {video() ? 'Upload video source images' : 'Upload image reference'}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          multiple={video()}
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            if (!files.length) return;
            e.currentTarget.value = '';
            const { kind, shot } = c;
            const ids = new Set(video() ? selectedIds() : []);
            c.run(async () => {
              for (const file of files) {
                ids.add(await c.uploadReference(file));
                c.chooseReferences(kind, shot.id, [...ids]);
              }
            });
          }}
        />
      </label>
    </div>
  );
}
