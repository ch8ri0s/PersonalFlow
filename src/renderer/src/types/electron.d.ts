// SPDX-License-Identifier: EUPL-1.2
/**
 * Preload does not expose `window.api`. The live bridge is `window.kg`
 * (see `src/renderer/src/types/window.d.ts`) plus typed clients in
 * `src/renderer/src/ipc/clients.ts`.
 *
 * This file used to declare a CRM-shaped ElectronAPI that never shipped.
 * `api` is optional `unknown` so leftover tests that assign a mock still
 * typecheck; do not add methods here.
 */
declare global {
  interface Window {
    api?: unknown;
  }
}

export {};
