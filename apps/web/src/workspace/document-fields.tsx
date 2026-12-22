import DOMPurify from 'dompurify';
import { Marked } from 'marked';
import { createMemo, createSignal, Index, Show } from 'solid-js';
import { Button } from '@/components/ui/button';

function escapeText(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}

const markdown = new Marked({
  async: false,
  breaks: true,
  renderer: {
    html: ({ text }) => escapeText(text),
    // Keep destinations readable without loading remote media or leaving the workspace.
    link: ({ text, href }) => escapeText(text === href ? text : text + ' (' + href + ')'),
    image: ({ text, href }) => escapeText(text ? text + ' (' + href + ')' : href),
  },
});

export function DocumentText(props: { text: string }) {
  const html = createMemo(() =>
    DOMPurify.sanitize(markdown.parse(props.text, { async: false }), {
      USE_PROFILES: { html: true },
    }),
  );
  return <div class="document-text" innerHTML={html()} />;
}

type Field = {
  label: string;
  value: string | number;
  onInput?: (value: string) => void;
  rows?: number;
  maxLength?: number;
  min?: number;
  list?: string;
};

export function DocumentFields(props: { label: string; fields: Field[] }) {
  const [editing, setEditing] = createSignal(false);
  return (
    <div class="document-fields">
      <Show when={props.fields.some((field) => field.onInput)}>
        <Button
          variant="secondary"
          aria-label={(editing() ? 'Done editing ' : 'Edit ') + props.label}
          onClick={() => setEditing(!editing())}
        >
          {editing() ? 'Done' : 'Edit ' + props.label}
        </Button>
      </Show>
      <div class="document-field-list">
        <Index each={props.fields}>
          {(field) => (
            <div class="min-w-0">
              <Show
                when={editing() && field().onInput}
                fallback={
                  <>
                    <h3 class="document-field-heading">{field().label}</h3>
                    <Show
                      when={String(field().value).trim()}
                      fallback={<span class="text-muted-foreground">—</span>}
                    >
                      <DocumentText text={String(field().value)} />
                    </Show>
                  </>
                }
              >
                {(update) => (
                  <label>
                    {field().label}
                    <Show
                      when={field().rows}
                      fallback={
                        <input
                          type={typeof field().value === 'number' ? 'number' : 'text'}
                          min={field().min}
                          list={field().list}
                          value={field().value}
                          onInput={(event) => update()(event.currentTarget.value)}
                        />
                      }
                    >
                      {(rows) => (
                        <textarea
                          rows={rows()}
                          maxLength={field().maxLength}
                          value={field().value}
                          onInput={(event) => update()(event.currentTarget.value)}
                        />
                      )}
                    </Show>
                  </label>
                )}
              </Show>
            </div>
          )}
        </Index>
      </div>
    </div>
  );
}
