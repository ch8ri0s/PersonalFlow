/**
 * Bring the renderer's canonical `window.kg` / `globalThis.kg` ambient
 * declarations into the e2e Playwright program.
 *
 * Spec code inside `page.evaluate()` callbacks executes in the renderer,
 * where the preload bridge exposes `kg` (src/main/preload.ts). The canonical
 * types for that surface live in src/renderer/src/types/window.d.ts, which
 * declares them on `globalThis` via `declare global` — but the e2e tsconfig
 * only includes tests/e2e/**, so without this reference every
 * `globalThis.kg` access in a spec fails with TS7017.
 *
 * A triple-slash reference (rather than copying types) keeps the e2e suite
 * pinned to the same declarations the renderer itself compiles against.
 */
/// <reference path="../../../src/renderer/src/types/window.d.ts" />
