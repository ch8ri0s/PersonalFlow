// SPDX-License-Identifier: EUPL-1.2
/**
 * System sub-API: kg:system:* channels.
 */
import { ipcRenderer } from 'electron';

export const systemAPI = {
  isServicesReady: () => ipcRenderer.invoke('kg:system:isReady'),
  system: (action: string, data?: any) =>
    ipcRenderer.invoke('kg:system:operation', { action, data }),
  // Story 40.4 — observation storage growth guard. Exposed as
  // `window.kg.storageStats()` because `window.kg.system` is already the
  // `kg:system:operation` function (see preload root), not a namespace.
  storageStats: () => ipcRenderer.invoke('kg:system:storageStats'),
  // Test-only: reset the database to a pristine baseline between e2e tests.
  // The backing handler only exists under NODE_ENV=test / TESTING=true on an
  // unpackaged build, so this resolves to a "not found" rejection in prod.
  resetTestState: () => ipcRenderer.invoke('kg:system:resetTestState'),
};
