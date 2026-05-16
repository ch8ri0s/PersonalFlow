// SPDX-License-Identifier: EUPL-1.2
/**
 * Path bookmark sub-API: bookmark:* channels.
 * Story 3.9
 */
import { ipcRenderer } from 'electron';

export const bookmarkAPI = {
  savePath: (params: { path: string[]; name?: string; notes?: string }) =>
    ipcRenderer.invoke('bookmark:savePath', params),
  getPaths: () => ipcRenderer.invoke('bookmark:getPaths', {}),
  getPath: (params: { pathId: string }) =>
    ipcRenderer.invoke('bookmark:getPath', params),
  deletePath: (params: { pathId: string }) =>
    ipcRenderer.invoke('bookmark:deletePath', params),
  validatePath: (params: { pathId: string }) =>
    ipcRenderer.invoke('bookmark:validatePath', params),
  updatePath: (params: { pathId: string; name?: string; notes?: string }) =>
    ipcRenderer.invoke('bookmark:updatePath', params),
};
