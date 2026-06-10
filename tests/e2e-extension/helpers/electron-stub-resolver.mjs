// ESM resolve hook: remaps `import ... from 'electron'` to our stub.
import { fileURLToPath } from 'node:url';

const STUB_URL = new URL('./electron-stub.mjs', import.meta.url).href;
// Inert vitest stand-in. A transitively-loaded test helper
// (tests/helpers/mock-vector-repository.ts, via facade-factory -> kg-test-setup)
// does `import { vi } from 'vitest'`. Loading real vitest pulls in
// `@vitest/expect`, which collides with `@playwright/test`'s expect over the
// global `Symbol($$jest-matchers-object)` and aborts the extension run
// ("Cannot redefine property … / No tests found"). The extension specs assert
// with Playwright's expect and never call the helper's factory, so resolve
// `vitest` to a harmless stub instead of the real runtime.
const VITEST_STUB_URL = new URL('./vitest-stub.mjs', import.meta.url).href;

export async function resolve(specifier, context, nextResolve) {
  if (specifier === 'electron') {
    return { url: STUB_URL, shortCircuit: true, format: 'module' };
  }
  if (specifier === 'vitest') {
    return { url: VITEST_STUB_URL, shortCircuit: true, format: 'module' };
  }
  return nextResolve(specifier, context);
}

void fileURLToPath; // silence unused import when bundler tree-shakes
