// SPDX-License-Identifier: EUPL-1.2
/**
 * iMessage contact-discovery sub-API: imessage:* channels.
 * Mobile sync — Phase 1 (iMessage). macOS only.
 */
import { ipcRenderer } from 'electron';

export const imessageAPI = {
  getStatus: () => ipcRenderer.invoke('imessage:getStatus', {}),
  sync: () => ipcRenderer.invoke('imessage:sync', {}),
  getSuggestions: () => ipcRenderer.invoke('imessage:getSuggestions', {}),
  getStats: () => ipcRenderer.invoke('imessage:getStats', {}),
  acceptSuggestion: (params: { id: string }) =>
    ipcRenderer.invoke('imessage:acceptSuggestion', params),
  ignoreSuggestion: (params: { id: string }) =>
    ipcRenderer.invoke('imessage:ignoreSuggestion', params),
  setAutoSync: (params: { enabled: boolean }) =>
    ipcRenderer.invoke('imessage:setAutoSync', params),
  openSettings: () => ipcRenderer.invoke('imessage:openSettings', {}),
};
