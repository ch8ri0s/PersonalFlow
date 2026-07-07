// SPDX-License-Identifier: EUPL-1.2
/**
 * Module hook that redirects 'electron' to the headless stub (Story 51.1).
 * Injected by run-eval.mjs via `node --import` before promptfoo starts, so
 * the shipped services (whose logger chain imports 'electron') load cleanly
 * in the eval process. Scoped to this process only — no src/ change.
 */
import { registerHooks } from 'node:module';

const stubUrl = new URL('./electron-stub.mjs', import.meta.url).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'electron') {
      return { url: stubUrl, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
