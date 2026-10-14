---
title: 'Story 86.8 — Graph code stays out of the startup bundle'
type: 'chore'
created: '2026-10-14'
status: 'done'
baseline_commit: '1f7175a487e85919617e5101bbf5e51df7cf04a3'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-86-context.md'
  - '{project-root}/tests/CLAUDE.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Nothing proves that Classic mode starts without loading the graph engine: `React.lazy` keeps the canvas and graph rail out of the entry chunk only as long as no static import (a barrel re-export, a shared helper) drags `sigma`, `graphology` or `components/RelationshipGraph` back in.

**Approach:** Emit a Vite manifest plus a chunk → module-id map from the renderer build, add a post-build check that fails when the entry chunk's static import closure reaches graph code, run it in CI's Build job, and lint-ban the graph hooks' barrel imports (Story 86.8; AR1).

## Boundaries & Constraints

**Always:**

- `electron.vite.config.js` renderer build: `build.manifest: true`, and a small inline Rollup plugin whose `generateBundle` writes a JSON map next to the manifest: for every JS chunk its file name, `isEntry`, static `imports`, `dynamicImports` and `moduleIds` (paths relative to the repo root).
- `scripts/check-startup-bundle.cjs` (CommonJS, `module.exports` + `require.main === module` guard, like `scripts/diff-coverage.cjs`): reads the manifest and the map from the renderer `outDir`, walks the static-import closure of every entry chunk (dynamic imports are not followed), and fails (exit 1) when that closure contains the `vendor-graph` manual chunk or any module id under `node_modules/sigma`, `node_modules/graphology` or `components/RelationshipGraph`, printing each offending chunk and module; it exits 1 with a clear message if the build outputs are missing; otherwise exits 0. Exposed as `npm run check:startup-bundle` (no `post*` hook).
- CI: a named step running `npm run check:startup-bundle` in the `Build` job of `.github/workflows/optimized-unified-ci-cd.yml`, right after its `npm run build:electron` step.
- ESLint: `no-restricted-imports` forbids importing `useGraphSeed` or `useGraphNavigation` through the `hooks/domain/index.ts` or `hooks/index.ts` barrels (relative and alias forms), added through `SRC_RESTRICTED_IMPORT_PATTERNS` so every block that re-includes it keeps it; any existing barrel import of those hooks switches to its module path; an ESLint-API guard test (like `tests/unit/architecture/layout-import-guard.test.ts`) proves the ban fires and that module-path imports pass.
- The check passes on the tree left by Story 86.7; if it does not, the offending static import is fixed (graph code reached only through `React.lazy`), not the check.

**Never:**

- No change to `manualChunks` or chunk naming; no bundle-size budget; no `postbuild` hook (the check runs only where it is called).
- Do not remove the graph hooks from the barrels.

## I/O & Edge-Case Matrix

| Scenario               | Input / State                                                                 | Expected Output / Behavior                   | Error Handling |
| ---------------------- | ----------------------------------------------------------------------------- | -------------------------------------------- | -------------- |
| Clean tree             | real build after 86.7                                                         | exit 0                                       | N/A            |
| Static sigma import    | sample: entry → `chunk-a` (static) → module `node_modules/sigma/…`            | exit 1 naming `chunk-a` and the sigma module | N/A            |
| vendor-graph reachable | entry statically imports `vendor-graph-*.js`                                  | exit 1 naming that chunk                     | N/A            |
| Only dynamic           | entry dynamically imports a chunk containing `components/RelationshipGraph/…` | exit 0                                       | N/A            |
| Missing outputs        | no manifest or map                                                            | exit 1 "build first" message                 | N/A            |
| Barrel import          | `import { useGraphSeed } from '../hooks/domain'` in `src/renderer/src/**`     | lint error with the ban message              | N/A            |

</frozen-after-approval>

## Code Map

- `electron.vite.config.js:175-196,255-271` -- renderer: `root: 'src/renderer'`, `build.outDir: 'dist'`, `emptyOutDir`, `minify: 'terser'`, `rollupOptions.output.manualChunks` object (`'vendor-graph': ['sigma', 'graphology', '@react-sigma/core']` at :194); renderer `plugins` = `react()` only. Inline plugin precedent: `fixCjsShimPlugin` (:16-27), `emit-cjs-package-json` `writeBundle` (:85-95, uses `writeFileSync`/`join` imported at :3-4). ESM config (`"type": "module"`); type a plugin with JSDoc (`/** @type {import('vite').Plugin} */`). Vite 7 writes the manifest to `<outDir>/.vite/manifest.json`.
- `package.json:52,56,83,88` -- `build` (electron-vite build inline), `build:electron` (rebuild-native, copy-native-deps, electron-vite build), `check:components`, `coverage:diff`; no `post*` scripts.
- Script/test pattern: `scripts/diff-coverage.cjs` ↔ `tests/unit/config/diff-coverage.test.ts` (`createRequire(import.meta.url)` then `require('../../../scripts/…cjs')`); the vitest `node` project includes `tests/unit/config/**` and `tests/unit/architecture/**` (there is no `tests/unit/scripts/` project).
- `.github/workflows/optimized-unified-ci-cd.yml:392-420` -- `Build` job (macos-latest, `needs: [preflight, quality]`); unnamed `- run: npm run build:electron` at :412, then "Validate artifacts" (:413-417).
- Barrels: `src/renderer/src/hooks/domain/index.ts:59-64` (`useGraphNavigation`, `useGraphSeed`, type `EntityNodeData`, type `SigmaNodeAttributes`), `src/renderer/src/hooks/index.ts:69,102` (re-exports `useGraphNavigation`, type `EntityNodeData`). No current caller imports either hook through a barrel (callers use module paths: `SigmaGraphCanvas.tsx:19`, `KnowledgeGraphView.tsx:31`); type-only `EntityNodeData` barrel imports (`RelationshipGraph/EntityContextMenu.tsx:12`, `EntityDetailsModal.tsx:19`) are not banned.
- ESLint: `eslint.config.js:14-38` (`SRC_RESTRICTED_IMPORT_PATTERNS`, `importNames` example :23-31), base block inline copy :198-225, `src/**` block :237-245, Story 86.3 layout ban :251-274 (spreads the shared patterns). Guard-test precedent: `tests/unit/architecture/layout-import-guard.test.ts`.

## Tasks & Acceptance

**Execution:**

- [x] `electron.vite.config.js` -- manifest + chunk-map plugin.
- [x] `scripts/check-startup-bundle.cjs`, `package.json` -- the check and `check:startup-bundle`.
- [x] `.github/workflows/optimized-unified-ci-cd.yml` -- Build-job step after `npm run build:electron`.
- [x] `eslint.config.js` -- barrel ban via `SRC_RESTRICTED_IMPORT_PATTERNS`.
- [x] Tests -- `tests/unit/config/check-startup-bundle.test.ts` covering every I/O matrix row on sample manifests/maps (the failing case names chunk and module); an ESLint guard test for the barrel ban (relative and alias forms banned, module path allowed, type-only `EntityNodeData` allowed).

**Acceptance Criteria:**

- Given a real renderer build of this branch, when `npm run check:startup-bundle` runs, then it exits 0, and temporarily adding a static sigma import that is used (e.g. `import Sigma from 'sigma'` plus a reference) to `src/renderer/src/App.tsx` makes it exit 1 naming the chunk and module (revert after checking).

## Implementation Notes

- Planning (2026-10-14): ~1,900 tokens, kept whole (one check, its CI step and its lint guard); no open questions. Decisions: the map comes from a `generateBundle` hook (chunk `isEntry`, `imports`, `dynamicImports`, `moduleIds`) next to Vite's manifest; the check is a named `check:startup-bundle` script, never a `post*` hook; the barrel ban goes through `SRC_RESTRICTED_IMPORT_PATTERNS`; local verification uses `npx electron-vite build` (no shared native rebuild). Checkpoint 1 approved autonomously under Olivier's `/goal` run.

- Implementation (2026-10-14, subagent): `chunkModuleMapPlugin()` writes `dist/.vite/chunk-modules.json`; `scripts/check-startup-bundle.cjs` fails closed (missing/malformed outputs, no entry, unmapped chunk) and prints the import path to each offending chunk; graphology add-on packages count as graph code; the barrel ban is in `SRC_RESTRICTED_IMPORT_PATTERNS` plus a small block for `src/renderer/src/*.{ts,tsx}` (bare `./hooks`) — a broad `…/hooks` match broke `components/ContactIntelligence/index.ts`'s `export * from './hooks'` (another folder). Verified: real build → check exit 0; a used static sigma import → exit 1 naming `vendor-graph-*` and the sigma/graphology modules; restored.

- Review pass 1 patches (2026-10-14): CLI path spawned in tests (`--dir <p>`, `--dir=<p>`, missing value, unknown args exit 1); positive control (a `vendor-graph` chunk and a graph module must exist, reachable only dynamically) so an id-format change cannot turn the gate silently green; plugin moved to `scripts/chunk-module-map-plugin.mjs` and unit-tested on a fake bundle; `@react-sigma` counts as graph code; malformed outputs fail with guidance; barrel ban covers the inside-`hooks/` forms and trailing slashes; CI preflight runs the Build/tests jobs on `scripts/` and `eslint.config` changes. The patch agent stopped after reporting; the orchestrator verified. Final verification: typecheck, lint, 195 tests (33 files), check:components, check:circular exit 0; `npx electron-vite build && npm run check:startup-bundle` → OK with the positive control naming `vendor-graph-*` and `RelationshipGraph/GraphLegend.tsx`.

## Spec Change Log

- 2026-10-14, implementation (orchestrator): the Acceptance Criterion's probe was corrected. Trigger: sigma declares `"sideEffects": false`, so an unused bare `import 'sigma'` is tree-shaken and leaves the entry chunk byte-identical — the check rightly passes. Amended: the probe uses a static sigma import that is used. Known-bad state avoided: an AC that cannot fail. KEEP: the check, its fail-closed cases and the CI step.

## Review Triage Log

Pass 1 (2026-10-14): blind-hunter (9), edge-case-hunter (6), verification-gap (1 + 2 other); merged by root cause.

| #   | Layer      | Finding                                                                                                                                                    | Verdict | Evidence                                                                                                                                                                         | Route                                                                                                       |
| --- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | vgap       | The CLI exit path (`require.main` → `process.exit(runCheck(...))`, `--dir`) is never run by a test                                                         | high    | every test `require`s the module and calls `runCheck`; CI reads only the exit status; a refactor dropping `process.exit` keeps all 26 tests green and the gate permanently green | patch (spawn the script)                                                                                    |
| 2   | blind      | No positive control: the gate passes while matching nothing if module ids change format                                                                    | medium  | a Vite/Rolldown id change or a `toRepoRelative` regression makes every chunk look clean; the plugin↔checker contract is shown only by the manual run                             | patch (assert a `vendor-graph` chunk and a sigma module exist, dynamically reachable; unit-test the plugin) |
| 3   | blind      | `GRAPH_MODULE_RES` omits `node_modules/@react-sigma/`                                                                                                      | low     | one of the three `vendor-graph` entries; detected only by chunk name                                                                                                             | patch                                                                                                       |
| 4   | vgap+edge  | The barrel ban misses `'../domain'` / `'./domain'` / `'..'` from inside `hooks/`, and `'../hooks/'` (trailing slash)                                       | low     | ESLint-API probes pass those forms; the guard probe uses `../../hooks/domain`                                                                                                    | patch (hooks/\*\* block; trailing slash)                                                                    |
| 5   | edge       | Malformed but parseable outputs throw a raw TypeError                                                                                                      | low     | `manifest === null` or chunks without arrays fail outside the try                                                                                                                | patch                                                                                                       |
| 6   | edge       | `--dir=<path>` or `--dir` with no value silently checks the default `dist/`                                                                                | low     | may read a stale build and print a false OK                                                                                                                                      | patch                                                                                                       |
| 7   | edge+blind | CI preflight skips the Build/tests jobs when only `scripts/` or `eslint.config.js` change                                                                  | medium  | filters at `optimized-unified-ci-cd.yml:88-90`; the guard tests exist to catch exactly such edits                                                                                | patch (add `^scripts/` and `eslint\.config`)                                                                |
| 8   | vgap+blind | Only the entry chunk's static closure is checked; Classic startup also loads lazy Dashboard / shell chunks                                                 | medium  | frozen intent: "entry chunk's static closure, dynamic imports not followed"; today all 29 dynamic chunks are clean except `GraphModeCanvas` and `Network`                        | defer                                                                                                       |
| 9   | blind      | The barrel ban has no bundle effect; a direction ban (Classic code ↛ `RelationshipGraph`/`sigma`/`graphology`/`useGraphSeed`) is what keeps graph code out | medium  | module-path `useGraphSeed` pulls `RelationshipGraph/GraphLegend`; the barrel ban is the story's AC                                                                               | defer                                                                                                       |
| 10  | blind      | No docs for the gate in `CLAUDE.md` / `tests/CLAUDE.md` / `REVIEW.md`                                                                                      | low     | agent-context files                                                                                                                                                              | defer                                                                                                       |
| 11  | blind+edge | The `../hooks` regex false-positives on component-local `hooks/` dirs (`export *` / `import *`)                                                            | low     | no such import exists today (lint passes); a depth-tied rule is more than a direct correction                                                                                    | rejected                                                                                                    |
| 12  | edge       | Plugin block and `.js/.jsx` src files lack the ban                                                                                                         | low     | plugins are main-process and never import renderer hooks; the renderer has no `.js/.jsx` sources                                                                                 | rejected                                                                                                    |
| 13  | blind      | Failure report names chunks, not the source import                                                                                                         | low     | diagnostics only; needs importer tracking in the plugin                                                                                                                          | rejected                                                                                                    |
| 14  | blind      | External imports would look like unmapped chunks                                                                                                           | low     | the renderer has no `external`s                                                                                                                                                  | rejected                                                                                                    |

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0
- `npm run lint` -- expected: exit 0
- `npx vitest run tests/unit/config tests/unit/architecture` -- expected: all pass
- `npx electron-vite build && npm run check:startup-bundle` -- expected: exit 0 (use `npx electron-vite build`, not `build:electron`, to avoid rebuilding the shared native modules)
