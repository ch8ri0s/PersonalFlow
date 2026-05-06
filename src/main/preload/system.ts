// SPDX-License-Identifier: EUPL-1.2
/**
 * System sub-API: kg:system:* channels.
 */
import { ipcRenderer } from 'electron';

export const systemAPI = {
  isServicesReady: () => ipcRenderer.invoke('kg:system:isReady'),
  system: (action: string, data?: any) =>
    ipcRenderer.invoke('kg:system:operation', { action, data }),
};
