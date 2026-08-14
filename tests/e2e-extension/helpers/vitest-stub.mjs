// Inert stand-in for the `vitest` module, injected ONLY into the Playwright
// chrome-extension e2e process via electron-stub-resolver.
//
// Why this exists: the extension harness transitively loads a test helper
// (tests/helpers/mock-vector-repository.ts) that does `import { vi } from 'vitest'`
// — pulled in through facade-factory -> kg-test-setup. Loading the real vitest
// runtime drags in `@vitest/expect`, which registers global jest matchers under
// `Symbol($$jest-matchers-object)`. `@playwright/test`'s expect has already
// claimed that symbol as non-configurable, so vitest's redefine throws
// `Cannot redefine property: Symbol($$jest-matchers-object)` and Playwright
// aborts the run with "No tests found".
//
// The extension specs assert exclusively with Playwright's own `expect`, and the
// helper's mock factory is never actually called in this process, so a real
// vitest is unnecessary here. This stub lets the static `import { vi } from 'vitest'`
// resolve to harmless no-ops without loading vitest. It is NEVER used by the
// vitest test suite itself (register-electron-stub is only `--import`ed by the
// e2e:extension scripts).

// A single self-referential, callable Proxy: any property access or call returns
// itself, so chains like `vi.fn().mockResolvedValue([])` resolve to no-ops.
const sink = new Proxy(function sink() {}, {
  get: () => sink,
  apply: () => sink,
  construct: () => sink,
});

export const vi = sink;
export const expect = sink;
export const describe = sink;
export const it = sink;
export const test = sink;
export const beforeAll = sink;
export const afterAll = sink;
export const beforeEach = sink;
export const afterEach = sink;
export const vitest = sink;

export default sink;
