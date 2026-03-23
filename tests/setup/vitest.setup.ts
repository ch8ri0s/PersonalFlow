// Backward-compatibility shim — re-exports the happy-dom setup.
// The canonical setup files are:
//   - vitest.setup.base.ts     (shared by both projects)
//   - vitest.setup.node.ts     (node project: base + better-sqlite3 mock)
//   - vitest.setup.happydom.ts (happy-dom project: base + i18n + DOM + window.kg)
//
// This file exists only so that any code importing './vitest.setup' still works.
import './vitest.setup.happydom';
