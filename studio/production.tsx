import { For, Show, createSignal } from 'solid-js';
import { workflow, type Job } from './model.ts';
import type { Context } from './creative.tsx';
export function Production(c: Context & { jobs: Job[] }) {
  const [json, write] = createSignal(''),
    [prompt, map] = createSignal(''),
    [reference, ref] = createSignal(''),
    [output, out] = createSignal('');
  function load(w: Job['graph']) {
    write(JSON.stringify(w.graph, null, 2));
    map(w.prompt);
    ref(w.reference);
    out(w.output);
  }
  return (
    <>
      <article>
        <h2>ComfyUI · API workflow</h2>
        <p>
          Use a trusted API-format graph. A reference mapping uploads the approved image and selects the
          video prompt. Otherwise the image prompt is used.
        </p>
        <label>
          Shot
          <select value={c.selected() || ''} onChange={(e) => c.pick(e.currentTarget.value)}>
            <For each={c.story().shots}>
              {(s, i) => (
                <option selected={s.id === c.selected()} value={s.id}>
                  {i() + 1} · {s.scene}
                </option>
              )}
            </For>
          </select>
        </label>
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
            <input placeholder="6.text" value={prompt()} onInput={(e) => map(e.currentTarget.value)} />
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
        <button
          class="primary"
          disabled={c.dirty() || !c.selected()}
          onClick={() =>
            c.run(async () => {
              const graph = workflow.parse({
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
        </button>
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
            <p>{j.output}</p>
            <button
              onClick={() => {
                load(j.graph);
                c.pick(j.shot);
              }}
            >
              Load workflow
            </button>
            <Show when={j.status === 'queued'}>
              <For each={['refresh', 'cancel'] as const}>
                {(op) => (
                  <button
                    disabled={c.dirty()}
                    onClick={() =>
                      c.run(async () => c.accept(await c.request({ op, ...c.base(), job: j.id })))
                    }
                  >
                    {op === 'refresh' ? 'Check & retrieve' : 'Cancel pending'}
                  </button>
                )}
              </For>
            </Show>
          </article>
        )}
      </For>
    </>
  );
}
