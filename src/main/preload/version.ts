// SPDX-License-Identifier: EUPL-1.2
/**
 * Version check sub-API: version:* channels.
 */
import { ipcRenderer } from 'electron';

export const versionAPI = {
  check: () => ipcRenderer.invoke('version:check'),
  getInfo: () => ipcRenderer.invoke('version:getInfo'),
  download: () => ipcRenderer.invoke('version:download'),
  install: () => ipcRenderer.invoke('version:install'),
  openReleases: () => ipcRenderer.invoke('version:openReleases'),
};
