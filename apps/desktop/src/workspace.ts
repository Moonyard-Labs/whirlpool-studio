import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createWorkspace } from '../../../studio/service.ts';
import { assetName } from '../../../studio/model.ts';
import { applyEdits } from './edit';
import { MAIN_CHANNELS } from './main-channels';
import { mainBridge } from './main-manager';

export function registerWorkspace() {
  // Don't take the project lock just for starting the timeline editor.
  let service: ReturnType<typeof createWorkspace> | undefined;
  const workspace = () => (service ??= createWorkspace(applyEdits));
  mainBridge.handle(MAIN_CHANNELS.WORKSPACE_EXECUTE, ({ command }) => workspace().execute(command));
  mainBridge.handle(MAIN_CHANNELS.WORKSPACE_MEDIA, async ({ project, file }) => {
    const path = join(workspace().db.dir(project), 'media', assetName.parse(file));
    return new Uint8Array(await readFile(path));
  });
}
