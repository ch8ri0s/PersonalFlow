// SPDX-License-Identifier: EUPL-1.2
/**
 * Gmail scan sub-API: gmail:scan:* channels.
 * Story 5.2: Discover Contacts from Gmail; extended Story 5.12.
 *
 * Backend GmailScanService emits ScanProgress with snake_case keys (KG
 * convention). The renderer's GmailScanProgress type is camelCase. Transform
 * at the IPC boundary here so consumers (onboarding flow, GmailScanProgress
 * component) read the camelCase shape declared in window.d.ts.
 */
import { ipcRenderer, type IpcRendererEvent } from 'electron';
import {
  transformScanProgressFromBackend,
  transformScanProgressResult,
} from './helpers/transforms';
import { listenerRegistry } from './helpers/listenerRegistry';

export const gmailScanAPI = {
  start: (params?: {
    incremental?: boolean;
    max_emails?: number;
    /** Story 5.12: ISO datetime — only scan messages after this point */
    since?: string;
    /** Story 5.12: Stop scanning once this many unique senders have been discovered */
    max_unique_senders?: number;
  }) => ipcRenderer.invoke('gmail:scan:start', params || {}),
  getProgress: () =>
    transformScanProgressResult(ipcRenderer.invoke('gmail:scan:progress', {})),
  cancel: () => ipcRenderer.invoke('gmail:scan:cancel', {}),
  getStatus: () =>
    transformScanProgressResult(ipcRenderer.invoke('gmail:scan:status', {})),
  createSuggestions: () =>
    ipcRenderer.invoke('gmail:scan:createSuggestions', {}),
  getContactSuggestions: (params?: { limit?: number; offset?: number }) =>
    ipcRenderer.invoke('gmail:getContactSuggestions', params || {}),
  rejectSuggestion: (params: { suggestionId: string; reason?: string }) =>
    ipcRenderer.invoke('gmail:rejectSuggestion', params),
  onProgress: (callback: (progress: any) => void) => {
    const listener = (_: IpcRendererEvent, arg: any) =>
      callback(transformScanProgressFromBackend(arg));

    let channelListeners = listenerRegistry.get('gmail:scan:progress');
    if (!channelListeners) {
      channelListeners = new Map();
      listenerRegistry.set('gmail:scan:progress', channelListeners);
    }
    channelListeners.set(callback, listener);

    ipcRenderer.on('gmail:scan:progress', listener);
    return () => {
      ipcRenderer.removeListener('gmail:scan:progress', listener);
      channelListeners!.delete(callback);
      if (channelListeners!.size === 0) {
        listenerRegistry.delete('gmail:scan:progress');
      }
    };
  },
};
