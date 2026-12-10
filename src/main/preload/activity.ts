// SPDX-License-Identifier: EUPL-1.2
/**
 * Activity registry sub-API: activity:* channels.
 * Story 15.1
 *
 * Param casing: the only caller is the renderer's `activityDirectClient`
 * (defaultConfig), which snake-cases outgoing keys — so cancel/retry receive
 * `activity_id`, never `activityId`.
 */
import { ipcRenderer, type IpcRendererEvent } from 'electron';
import { listenerRegistry } from './helpers/listenerRegistry';

export const activityAPI = {
  getActive: () => ipcRenderer.invoke('activity:getActive', {}),
  getRecent: (params?: { limit?: number }) =>
    ipcRenderer.invoke('activity:getRecent', params || {}),
  cancel: (params: { activity_id: string }) =>
    ipcRenderer.invoke('activity:cancel', { activity_id: params.activity_id }),
  retry: (params: { activity_id: string }) =>
    ipcRenderer.invoke('activity:retry', { activity_id: params.activity_id }),
  // No preload-side transform needed: the main process emits this channel
  // ALREADY in camelCase, transformed by `transformProgressEvent()` at
  // src/electron/handlers/migrated/activityHandlers.ts:24 before
  // `webContents.send('activity:progress', …)`. Differs intentionally
  // from `gmail:scan:progress`, which emits raw snake_case from the
  // main side and is camelCased here in the preload via
  // `transformScanProgressFromBackend()`. Both patterns are valid;
  // architectural consolidation (pick one) is Phase 3.x scope.
  onProgress: (callback: (event: any) => void) => {
    const listener = (_: IpcRendererEvent, arg: any) => callback(arg);

    let channelListeners = listenerRegistry.get('activity:progress');
    if (!channelListeners) {
      channelListeners = new Map();
      listenerRegistry.set('activity:progress', channelListeners);
    }
    channelListeners.set(callback, listener);

    ipcRenderer.on('activity:progress', listener);
    return () => {
      ipcRenderer.removeListener('activity:progress', listener);
      channelListeners.delete(callback);
      if (channelListeners.size === 0) {
        listenerRegistry.delete('activity:progress');
      }
    };
  },
};
