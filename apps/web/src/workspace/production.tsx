import { TakePreview } from './media';
import { DocumentFields, DocumentText } from './document-fields';
import { GenerationReference, selectedReferences, submitGeneration } from './generation-reference';
import { Button } from '@/components/ui/button';
import { SelectMenu } from '@/components/ui/select-menu';
import { For, Show, createSignal } from 'solid-js';
import { spec, workflow, type Job, type JobProgress } from '../../../../studio/model.ts';
import { movieWorkflow, promptNotes } from '../../../../studio/movie.ts';
import { shortDefaults } from '../../../../studio/model.ts';
import { patchShot } from './creative.tsx';
import type { Context } from './creative.tsx';
export function Production(c: Context & { jobs: Job[] }) {
  const [connection, report] = createSignal('');
  const [json, write] = createSignal(''),
    [prompt, map] = createSignal(''),
    [reference, ref] = createSignal(''),
    [output, out] = createSignal('');
  const [imageEdit, setImageEdit] = createSignal(false);
  const shot = () => c.story().shots.find((s) => s.id === c.selected());
  const kind = () => reference() && !imageEdit() ? 'video' : 'image';
  const sources = () => {
    const selected = shot();
    return reference() && selected ? selectedReferences(c, selected, kind(), true) : [];
  };
  function load(w: Job['graph']) {
    setImageEdit(!!w.imageEdit);
    write(JSON.stringify(w.graph, null, 2));
    map(w.prompt);
    ref(w.reference);
    out(w.output);
  }
  return (
    <>
      <Notebook {...c} />
      <article>
        <h2>ComfyUI · API workflow</h2>
        <Button
          variant="secondary"
          onClick={() =>
            c.run(async () => {
              report('');
              report(await c.request<string>({ op: 'checkComfy' }));
            })
          }
        >
          Test connection
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            if (json() && !confirm('Replace the current workflow and mappings?')) return;
            load(movieWorkflow('keyframe', 0));
          }}
        >
          Load FLUX.3 Klein example
        </Button>
        <For each={['reference', 'motion'] as const}>
          {(stage) => (
            <Button
              variant="secondary"
              disabled={!shot()}
              onClick={() =>
                c.run(async () => {
                  if (json() && !confirm('Replace the current workflow and mappings?')) return;
                  load(movieWorkflow(stage, shot()!.duration));
                })
              }
            >
              {stage === 'reference'
                ? 'Klein · edit reference image'
                : 'LTX 2.5 · animate reference image'}
            </Button>
          )}
        </For>
        <Show when={connection()}>
          <p role="status">{connection()}</p>
        </Show>
        <p>
          Use a trusted API-format graph. Each reference job uploads one selected image. LTX uses 24
          fps and rounds the selected duration to 8n + 1 frames. Reload the preset after changing
          shots or timing.
        </p>
        <label>
          Shot
          <SelectMenu
            ariaLabel="Shot"
            class="mt-1 mb-3"
            value={c.selected()}
            placeholder="Select shot"
            options={c.story().shots.map((s, i) => ({
              value: s.id,
              label: `${i + 1} · ${s.scene}`,
            }))}
            onChange={c.pick}
          />
        </label>
        <Show when={shot()}>
          {(s) => (
            <DocumentFields
              label="prompts"
              fields={[
                { label: 'Image prompt', value: s().prompt, rows: 3, onInput: (prompt) => patchShot(c, { prompt }) },
                {
                  label: 'Motion prompt',
                  value: s().videoPrompt,
                  rows: 3,
                  onInput: (videoPrompt) => patchShot(c, { videoPrompt }),
                },
              ]}
            />
          )}
        </Show>
        <Show when={reference()}>
          <label>
            <input
              type="checkbox"
              checked={imageEdit()}
              onChange={(e) => setImageEdit(e.currentTarget.checked)}
            />
            Use image prompt for reference edit
          </label>
        </Show>
        <label>
          Import JSON
          <input
            type="file"
            accept=".json"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              if (f)
                c.run(async () => {
                  write(await f.text());
                });
            }}
          />
        </label>
        <textarea
          aria-label="Workflow JSON"
          value={json()}
          rows="5"
          onInput={(e) => write(e.currentTarget.value)}
        />
        <section>
          <label>
            Prompt · node.input
            <input
              placeholder="6.text"
              value={prompt()}
              onInput={(e) => map(e.currentTarget.value)}
            />
          </label>
          <label>
            Reference · optional
            <input
              placeholder="12.image"
              value={reference()}
              onInput={(e) => ref(e.currentTarget.value)}
            />
          </label>
          <label>
            Output node ID
            <input placeholder="9" value={output()} onInput={(e) => out(e.currentTarget.value)} />
          </label>
        </section>
        <Show when={!!reference() && shot()}>
          {(s) => <GenerationReference {...c} shot={s()} kind={kind()} sources={sources()} />}
        </Show>
        <small>Prompt sent with this workflow: {kind() === 'video' ? 'Motion prompt' : 'Image prompt'}</small>
        <Show when={reference() && !sources().length}>
          <small>Select an image for the mapped reference input.</small>
        </Show>
        <Button
          disabled={c.dirty() || !c.selected() || (!!reference() && !sources().length)}
          onClick={() =>
            c.run(async () => {
              const graph = workflow.parse({
                ...(imageEdit() && reference() ? { imageEdit: true } : {}),
                graph: JSON.parse(json()),
                prompt: prompt(),
                reference: reference(),
                output: output(),
              });
              const selected = sources();
              if (graph.reference && !selected.length) throw Error('Select a reference image');
              await submitGeneration(c, c.selected()!, graph, selected);
            })
          }
        >
          {sources().length > 1 ? 'Submit ' + sources().length + ' jobs to ComfyUI' : 'Submit to ComfyUI'}
        </Button>
      </article>
      <Jobs {...c} jobs={c.jobs} load={(job) => {
        load(job.graph);
        if (job.graph.reference) {
          const source = c.referenceAssets().find((asset) => asset.file === job.reference);
          c.chooseReferences(kind(), job.shot, source ? [source.id] : []);
        }
      }} />
    </>
  );
}

export function Notebook(c: Context) {
  const notes = () => c.story().production ?? shortDefaults;
  const fields = [
    ['memory', 'Continuity and decisions'],
    ['style', 'Visual direction'],
    ['voice', 'Narrator and timing'],
    ['foley', 'Effects prompt and mix'],
    ['edit', 'Cut, captions and checks'],
    ['handoff', 'Next session'],
    ['library', 'Reusable prompts'],
  ] as const;
  return (
    <article>
      <h2>Production notebook</h2>
      <p>Shared with agents on save. Reload to see changes from another session.</p>
      <Button
        variant="secondary"
        disabled={c.dirty()}
        onClick={() =>
          c.run(async () => c.accept(await c.request({ op: 'open', project: c.base().project })))
        }
      >
        Reload revision
      </Button>
      <DocumentFields
        label="production notes"
        fields={fields.map(([key, label]) => ({
          label,
          value: notes()[key] ?? '',
          rows: key === 'library' ? 5 : 4,
          maxLength: 16000,
          onInput: (value) => c.edit({ production: { ...notes(), [key]: value } }),
        }))}
      />
      <label>
        Append prompts from ComfyUI API files
        <input
          type="file"
          multiple
          accept=".json"
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (!files.length) return;
            c.run(async () => {
              const additions = [];
              for (const file of files) {
                if (file.size > 2000000) throw Error('Choose workflow files under 2 MB');
                additions.push(promptNotes(file.name, await file.text()));
              }
              const library = [notes().library, ...additions].filter(Boolean).join('\n\n');
              if (library.length > 16000)
                throw Error('Prompt library exceeds 16,000 characters. Import fewer prompts.');
              c.edit({ production: { ...notes(), library } });
            });
          }}
        />
      </label>
    </article>
  );
}
const phaseLabel: Record<JobProgress['phase'], string> = {
  queued: 'Queued',
  running: 'Running',
  ready: 'Ready to import',
  failed: 'Failed on ComfyUI',
  interrupted: 'Interrupted',
  missing: 'Missing from ComfyUI',
  unavailable: 'Status unavailable',
};
function JobExecution(c: { status: JobProgress; graph: Job['graph']['graph'] }) {
  const running = () => c.status.phase === 'running' ? c.status : undefined;
  return (
    <>
      <div role="status">{phaseLabel[c.status.phase]}</div>
      <Show when={c.status.phase === 'queued' && c.status.position}>
        {(position) => <p>Queue position {position()}</p>}
      </Show>
      <Show when={running()?.node}>
        {(node) => <p>Node {node()} · {c.graph[node()]?.class_type ?? 'Workflow node'}</p>}
      </Show>
      <Show when={running()?.steps}>
        {(steps) => (
          <div>
            <progress aria-label="Current node progress" value={steps().value} max={steps().max} />
            <span> {steps().value} / {steps().max} steps</span>
          </div>
        )}
      </Show>
      <Show when={c.status.phase === 'missing'}>
        <p>ComfyUI has no queue or history entry for this prompt.</p>
      </Show>
      <Show when={'detail' in c.status && c.status.detail}>{(detail) => <p>{detail()}</p>}</Show>
    </>
  );
}
function submittedPrompt(job: Job) {
  try {
    const shot = spec.safeParse(JSON.parse(job.input));
    if (shot.success) return job.reference && !job.graph.imageEdit ? shot.data.videoPrompt : shot.data.prompt;
  } catch {
    // Earlier records may have no readable prompt snapshot.
  }
}
function SubmittedInputs(c: Context & { job: Job }) {
  const [open, setOpen] = createSignal(false);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Submitted inputs</summary>
      <Show when={open()}>
        <Show when={submittedPrompt(c.job)}>
          {(prompt) => <DocumentText text={prompt()} />}
        </Show>
        <Show when={c.job.reference} fallback={<small>No reference image</small>}>
          {(file) => (
            <div class="generation-reference-preview">
              <TakePreview project={c.base().project} file={file()} alt="Submitted reference image" />
              <small>{c.referenceAssets().find((asset) => asset.file === file())?.label ?? file()}</small>
            </div>
          )}
        </Show>
      </Show>
    </details>
  );
}
export function Jobs(c: Context & { jobs: Job[]; load?: (job: Job) => void }) {
  return (
    <For
      each={c.jobs.filter(
        (j) =>
          j.story === c.story().id &&
          (c.load ||
            (j.shot === c.selected() && j.status !== 'complete' && (j.status !== 'cancelled' || j.error))),
      )}
    >
      {(j) => (
        <article>
          <small>
            {j.created} · {j.hash.slice(0, 10)} · {j.endpoint}
          </small>
          <h3>
            {c.story().shots.find((s) => s.id === j.shot)?.scene}
            <Show when={j.status !== 'queued'}> / {j.status}</Show>
          </h3>
          <Show when={j.status === 'queued'}>
            <Show when={c.progress(j.id)} fallback={
              <p role="status">{c.progressError() || 'Checking ComfyUI status…'}</p>
            }>
              {(status) => <JobExecution status={status()} graph={j.graph.graph} />}
            </Show>
          </Show>
          <code>
            {j.error || j.remote || 'Submission unconfirmed. Check ComfyUI before retrying.'}
          </code>
          <Show when={j.output}>
            {(file) => (
              <>
                <TakePreview project={c.base().project} file={file()} alt="Generated take" />
                <Button
                  variant="secondary"
                  onClick={() => {
                    c.pick(j.shot);
                    c.setPage('Storyboard');
                  }}
                >
                  Review takes
                </Button>
              </>
            )}
          </Show>
          <Show when={c.load}>
            <SubmittedInputs {...c} job={j} />
            <Button
              variant="secondary"
              onClick={() => {
                c.load?.(j);
                c.pick(j.shot);
              }}
            >
              Load workflow
            </Button>
          </Show>
          <Show when={j.status === 'submitting'}>
            <p>
              Client ID: <code>{j.id}</code>
            </p>
            <Button
              variant="secondary"
              disabled={c.dirty()}
              onClick={() =>
                c.run(async () =>
                  c.accept(
                    await c.request({
                      op: 'refresh',
                      ...c.base(),
                      job: j.id,
                    }),
                  ),
                )
              }
            >
              Find in queue & history
            </Button>
            <Button
              variant="secondary"
              disabled={c.dirty()}
              onClick={() => {
                if (
                  confirm(
                    'Have you checked ComfyUI? This permits another submission without cancelling any remote work. Duplicate charges are possible.',
                  )
                )
                  c.run(async () =>
                    c.accept(
                      await c.request({
                        op: 'abandon',
                        ...c.base(),
                        job: j.id,
                      }),
                    ),
                  );
              }}
            >
              Abandon locally
            </Button>
          </Show>
          <Show when={j.status === 'queued' && (!c.progress(j.id) || c.progress(j.id)?.phase === 'queued')}>
            <Button
              variant="secondary"
              disabled={c.dirty()}
              onClick={() =>
                c.run(async () => c.accept(await c.request({ op: 'cancel', ...c.base(), job: j.id })))
              }
            >
              Cancel pending
            </Button>
          </Show>
        </article>
      )}
    </For>
  );
}
