import { createEffect, createSignal, onCleanup, Show } from 'solid-js';
import { mainBridge } from '@/lib/ipc';
import { MAIN_CHANNELS } from '@desktop/main-channels';
import { isVideo } from '../../../../studio/model.ts';

export async function desktopMedia(project: string, file: string) {
  const bytes = await mainBridge.call(MAIN_CHANNELS.WORKSPACE_MEDIA, { project, file });
  const ext = file.split('.')[1];
  const type = isVideo(file) ? 'video/' + ext : 'image/' + (ext === 'jpg' ? 'jpeg' : ext);
  return new Blob([bytes], { type });
}

export async function mediaUrl(project: string, file: string) {
  if (!window.desktop) return '/media/' + project + '/' + file;
  return URL.createObjectURL(await desktopMedia(project, file));
}

export function TakePreview(props: { project: string; file: string; alt: string; thumbnail?: boolean }) {
  const [src, setSrc] = createSignal('');
  const [failed, setFailed] = createSignal(false);
  createEffect(() => {
    let disposed = false;
    let url = '';
    setSrc('');
    setFailed(false);
    mediaUrl(props.project, props.file).then(
      (value) => {
        if (disposed) URL.revokeObjectURL(value);
        else {
          url = value;
          setSrc(value);
        }
      },
      () => {
        if (!disposed) setFailed(true);
      },
    );
    onCleanup(() => {
      disposed = true;
      // Let Solid detach the media element before invalidating its source.
      if (url.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(url), 0);
    });
  });
  return (
    <Show when={src()} fallback={failed() ? 'Media unavailable' : null}>
      <Show
        when={isVideo(props.file)}
        fallback={
          props.thumbnail ? (
            <img src={src()} alt={props.alt} />
          ) : (
            <a target="_blank" rel="noreferrer" href={src()}>
              <img src={src()} alt={props.alt} />
            </a>
          )
        }
      >
        <video muted={props.thumbnail} controls={!props.thumbnail} preload="metadata" src={src()} />
      </Show>
    </Show>
  );
}
