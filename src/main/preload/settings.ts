// SPDX-License-Identifier: EUPL-1.2
/**
 * Settings sub-API: kg:settings:* channels.
 */
import { ipcRenderer } from 'electron';

export const settingsAPI = {
  get: (key?: string) => ipcRenderer.invoke('kg:settings:get', { key }),
  set: (key: string, value: any) =>
    ipcRenderer.invoke('kg:settings:set', { key, value }),
  getAll: () => ipcRenderer.invoke('kg:settings:getAll'),
  update: (settings: any) => ipcRenderer.invoke('kg:settings:update', settings),
};
