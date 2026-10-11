// SPDX-License-Identifier: EUPL-1.2
/**
 * Headless-eval stand-in for the 'electron' module (Story 51.1).
 *
 * The eval harness runs the shipped services in plain Node, where the
 * `electron` npm package is a CJS module exporting the binary path (a
 * string) — so `import { app } from 'electron'` is a hard SyntaxError under
 * real ESM semantics. This stub gives that import an `app` of `undefined`,
 * which is precisely the state `src/utils/electronLogger.ts` already guards
 * for headless contexts (`app && app.isReady()`).
 */
export const app = undefined;
export default {};
