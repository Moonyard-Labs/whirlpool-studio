import { TakePreview } from './media';
import { Button } from '@/components/ui/button';
import { SelectMenu } from '@/components/ui/select-menu';
import { For, Show, createSignal } from 'solid-js';
import { workflow, type Job } from '../../../../studio/model.ts';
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
  const notes = () => c.story().production ?? shortDefaults;
  const fields = [
    ['memory', 'Continuity and decisions'],
    ['style', 'Visual direction'],
    ['voice', 'Narrator and timing'],
    ['foley', 'Effects prompt and mix'],
    ['edit', 'Cut, captions and checks'],
    ['handoff', 'Next session'],
  ] as const;
  function load(w: Job['graph']) {
    setImageEdit(!!w.imageEdit);
    write(JSON.stringify(w.graph, null, 2));
    map(w.prompt);
    ref(w.reference);
    out(w.output);
  }
  return (
    <>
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
        <section>
          <For each={fields}>
            {([key, label]) => (
              <label>
                {label}
                <textarea
                  rows="4"
                  maxLength={16000}
                  value={notes()[key]}
                  onInput={(e) =>
                    c.edit({ production: { ...notes(), [key]: e.currentTarget.value } })
                  }
                />
              </label>
            )}
          </For>
        </section>
        <label>
          Reusable prompts
          <textarea
            rows="5"
            maxLength={16000}
            value={notes().library ?? ''}
            onInput={(e) => c.edit({ production: { ...notes(), library: e.currentTarget.value } })}
          />
        </label>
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
                ? 'Klein · edit approved image'
                : 'LTX 2.5 · animate approved image'}
            </Button>
          )}
        </For>
        <Show when={connection()}>
          <p role="status">{connection()}</p>
        </Show>
        <p>
          Use a trusted API-format graph. Reference workflows upload the approved image. LTX uses 24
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
            options={c
              .story()
              .shots.map((s, i) => ({ value: s.id, label: `${i + 1} · ${s.scene}` }))}
            onChange={c.pick}
          />
        </label>
        <label>
          <Show when={shot()}>
            Image prompt
            <textarea
              rows="3"
              value={shot()!.prompt}
              onInput={(e) => patchShot(c, { prompt: e.currentTarget.value })}
            />
          </Show>
        </label>
        <Show when={shot()}>
          <label>
            Motion prompt
            <textarea
              rows="3"
              value={shot()!.videoPrompt}
              onInput={(e) => patchShot(c, { videoPrompt: e.currentTarget.value })}
            />
          </label>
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
        <Button
          disabled={c.dirty() || !c.selected()}
          onClick={() =>
            c.run(async () => {
              const graph = workflow.parse({
                ...(imageEdit() && reference() ? { imageEdit: true } : {}),
                graph: JSON.parse(json()),
                prompt: prompt(),
                reference: reference(),
                output: output(),
              });
              c.accept(
                await c.request({
                  op: 'submit',
                  ...c.base(),
                  story: c.story().id,
                  shot: c.selected()!,
                  workflow: graph,
                }),
              );
            })
          }
        >
          Submit to ComfyUI
        </Button>
      </article>
      <For each={c.jobs.filter((j) => j.story === c.story().id)}>
        {(j) => (
          <article>
            <small>
              {j.created} · {j.hash.slice(0, 10)} · {j.endpoint}
            </small>
            <h3>
              {c.story().shots.find((s) => s.id === j.shot)?.scene} / {j.status}
            </h3>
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
            <Button
              variant="secondary"
              onClick={() => {
                load(j.graph);
                c.pick(j.shot);
              }}
            >
              Load workflow
            </Button>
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
            <Show when={j.status === 'queued'}>
              <For each={['refresh', 'cancel'] as const}>
                {(op) => (
                  <Button
                    variant="secondary"
                    disabled={c.dirty()}
                    onClick={() =>
                      c.run(async () => c.accept(await c.request({ op, ...c.base(), job: j.id })))
                    }
                  >
                    {op === 'refresh' ? 'Check & retrieve' : 'Cancel pending'}
                  </Button>
                )}
              </For>
            </Show>
          </article>
        )}
      </For>
    </>
  );
}
