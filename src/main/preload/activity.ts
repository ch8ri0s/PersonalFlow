// SPDX-License-Identifier: EUPL-1.2
/**
 * Activity registry sub-API: activity:* channels.
 * Story 15.1
 */
import { ipcRenderer, type IpcRendererEvent } from 'electron';
import { listenerRegistry } from './helpers/listenerRegistry';

export const activityAPI = {
  getActive: () => ipcRenderer.invoke('activity:getActive', {}),
  getRecent: (params?: { limit?: number }) =>
    ipcRenderer.invoke('activity:getRecent', params || {}),
  cancel: (params: { activityId: string }) =>
    ipcRenderer.invoke('activity:cancel', { activity_id: params.activityId }),
  retry: (params: { activityId: string }) =>
    ipcRenderer.invoke('activity:retry', { activity_id: params.activityId }),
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
