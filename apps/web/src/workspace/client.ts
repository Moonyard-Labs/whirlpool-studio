import { mainBridge } from '@/lib/ipc';
import { MAIN_CHANNELS } from '@desktop/main-channels';
import type { Command } from '../../../../studio/model.ts';

export async function request<T>(c: Command): Promise<T> {
  if (window.desktop)
    return (await mainBridge.call(MAIN_CHANNELS.WORKSPACE_EXECUTE, { command: c })) as T;
  const r = await fetch('/api', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(c),
  });
  const result = await r.json();
  if (!r.ok) throw Error(result.error);
  return result;
}
