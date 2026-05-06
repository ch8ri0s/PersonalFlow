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
  // TODO(phase-2.7b): activity:progress events skip the snake→camel transform —
  // silent data loss risk per feedback_preload-ipc-payload-transform.
  // Pre-existing behavior preserved verbatim by Phase 2.7a structural split.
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
      channelListeners!.delete(callback);
      if (channelListeners!.size === 0) {
        listenerRegistry.delete('activity:progress');
      }
    };
  },
};
