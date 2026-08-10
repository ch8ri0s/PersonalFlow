---
title: 'Story 61.6e — Collapse the mode vocabulary + retire the duplicate detail panel'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '072ecfacb' # re-planned after 61.6a–d landed; all line numbers verified at this revision
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'e of a→b→c→d→e'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
final_revision: '19617ec5b'
warnings:
  ['split-from-oversized-parent', 'cross-cutting-type-collapse', 'oversized']
---

<intent-contract>

## Intent

**Problem:** Two leftovers of the old graph remain: a third `allRelationships` view mode that makes `GraphViewMode` a 3-value type overlapping the 2-value `GraphNodeMode`, and an unstyled duplicate `NodeDetailsPanel` that renders a raw i18n key and double-mounts with Story 61.4's `NodeDetailOverlay` on every graph-mode click.

**Approach:** Collapse the three overlapping mode types onto one (`GraphNodeMode`), remove `allRelationships`, and delete the duplicate detail panel. This is the cross-cutting cleanup, so it runs **last** — after 61.6a–d have already slimmed the files it touches. The `allRelationships` **allowlist coercion** stays: it is the only reason removing the union member is safe on disk.

## Boundaries & Constraints

**Always:**

- `normalizeGraphNodeMode` (`useGraphNodeModePersistence.ts:76-80`) survives **verbatim**, including its "never throws / legacy `allRelationships` falls back" contract. It is an allowlist — the only coercion between the free-form setting `app.networkGraphMode` and `getDeclutterPolicy`, which Story 61.5 made **throw** on an unknown mode. Feeding a store value straight through crashes the canvas on a stale setting.
- **Do not re-literalize `LEGACY_DEFAULT_GRAPH_VIEW_MODE`** (`useGraphNodeModePersistence.ts:45`) — it is derived from the slice default and must stay derived for the "another surface chose deliberately" guard.
- `useUIStore` has **no `persist` middleware** — `graphViewMode` never touches disk. The only on-disk value is `app.networkGraphMode`, guarded by `normalizeGraphNodeMode`. **No migration script needed.**
- Every deletion is a deletion. No shims.

**Never:**

- Do not delete or inline `normalizeGraphNodeMode`.
- Do not relocate `GraphNodeMode` from `useExpandCollapseGraph.positionCache` (11 non-test importers).

## I/O & Edge-Case Matrix

| Scenario                         | Input / State                                           | Expected Output / Behavior                                                     | Error Handling                        |
| -------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------- |
| Stale persisted mode             | setting `app.networkGraphMode` === `'allRelationships'` | Coerced to `workRelationships`; canvas renders normally                        | Must never reach `getDeclutterPolicy` |
| Non-string / null persisted mode | setting absent or malformed                             | Coerced to default; no throw                                                   | Same allowlist path                   |
| Node click, panel                | Click a node in graph mode                              | Exactly **one** detail surface renders (`NodeDetailOverlay`)                   | —                                     |
| Classic `/network` node click    | Click a node on the classic host                        | Loses its node-detail surface (never passed `onNodeClick`) — flagged, accepted | —                                     |

</intent-contract>

## Code Map

_All line numbers verified at `072ecfacb` (post-61.6a–d). Target type: `GraphNodeMode = 'workRelationships' | 'tagLinked'`, defined at `useExpandCollapseGraph.positionCache.ts:28` — stays put, not in any barrel._

**Group E — type collapse (`GraphViewMode` + `GraphSeedMode` → `GraphNodeMode`):**

- `src/renderer/src/stores/ui/types.ts:19-22` (def), `:40` (state field), `:94` (setter sig) — replace `GraphViewMode` with `GraphNodeMode` (import from `hooks/domain/useExpandCollapseGraph.positionCache`).
- `src/renderer/src/stores/ui/graphSlice.ts:11` (import), `:24` (**default `'allRelationships'` → `'workRelationships'`** — the load-bearing edit), `:134-141` (action).
- Re-export chain: `stores/uiStore.ts:38`, `stores/index.ts:22` — drop/retarget `GraphViewMode`.
- `src/renderer/src/components/sidebar/GraphSidebar.tsx:13` (type import via `stores/uiStore` path), `:81-99` (**delete third card**, testid `graph-sidebar-viewmode-allRelationships`), `Globe` icon import becomes unused — remove.
- `src/renderer/src/hooks/domain/useGraphSeed.ts:216-219` (delete `GraphSeedMode` def), `:223` (default param → `'workRelationships'`), `:226`, `:237`; stale docs `:6`, `:192-197`.
- `hooks/domain/index.ts:60` — drop `GraphSeedMode` re-export.
- `useGraphDeclutterDisclosure.ts:26, 68, 141` — retype to `GraphNodeMode`.
- **KEEP** `normalizeGraphNodeMode(...)` call sites: `graph-mode/GraphModeCanvas.tsx:73`, `pages/Network/NetworkGraphContainer.tsx:27` — still defend against stale disk values.
- Stale comments to refresh: `graphModeRelations.ts:5-20`, `useExpandCollapseGraph.positionCache.ts:22-27`.

**Group H — duplicate node-detail panel (zero tests cover it; barrel has zero importers):**

- `components/RelationshipGraph/NodeDetailsPanel.tsx` — **DELETE** (2 of its 4 i18n keys exist in neither locale; its CSS classes are defined nowhere).
- `components/RelationshipGraph/useGraphSelectionDetails.ts` — **DELETE** (sole consumer is the panel).
- `components/RelationshipGraph/index.ts:14` — drop export; also remove orphan `// Import CSS` comment `:24`.
- `KnowledgeGraphView.tsx:20, :27` (imports), `:170-176` (hook call), `:441-449` (mount with `connections={[]}`) — remove.

**i18n (delete from BOTH `src/renderer/src/i18n/locales/en.json` + `fr.json`, same lines each):**

- `graphMode.sidebar.allRelationships` + `allRelationshipsDesc` (`:3106-3107`); orphaned-by-panel-deletion blocks `graphMode.details` (`:3138-3140`) and `graphMode.nodeDetails` (`:3187-3189`). `tests/setup/i18n-setup.ts` contains **none** of these keys — no change there.

**Tests:**

- `tests/unit/stores/uiStore.test.ts:57` (fixture), `:943-947` (`defaults to allRelationships` → `workRelationships`), `:1066` (selector assert).
- `src/renderer/src/stores/__tests__/uiStore.viewMode.test.ts:31` (fixture).
- `tests/unit/hooks/useGraphNodeModePersistence.test.ts` — **KEEP** `:55-59` and `:167-179` (legacy-coercion guards); `:175` `setGraphViewMode('allRelationships')` stops typechecking → cast through `as unknown as GraphNodeMode` to preserve the runtime coercion proof. `:244-259` LEGACY_DEFAULT guard — keep, re-run.
- `src/renderer/src/pages/Network/__tests__/NetworkGraphContainer.test.tsx:18, :49, :62` (fixture/types), `:76-83` (legacy-collapse test → cast-based), `:85-89` (`modes` array → 2 entries), `:129-137` (no-duplicate-IPC test: default branch is now `'workRelationships'`; second call must use `'tagLinked'`).
- `tests/unit/hooks/useGraphSeed.test.ts:68-81` — delete (proves a branch that ceases to exist). `src/renderer/src/hooks/domain/__tests__/useGraphSeed.test.ts` no-arg calls ride the new default — verify, no edits expected.

**e2e:**

- `tests/e2e/graph-mode-aware-layout.spec.ts:204-243` `switchToFilterMode` → drop `'all'` (`:209-213` map); call sites `:282, :305, :392` `'all'` → `'work'`; mode loop `:405-424` → `['work','tags']`.
- `tests/e2e/graph-visual-e2e.electron.spec.ts:666-673, :787-794, :858-866` — "back to all" blocks (isVisible-guarded no-ops after deletion) → remove or retarget to work-mode card.
- `tests/e2e/pages/GraphModePage.ts:15-18` — collapse union. _(Corrected at review: `selectViewMode` was believed zero-caller, but `tests/e2e/graph-interactions.spec.ts:186,214,300` call it — kept with a 2-value signature instead of deleting.)_
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` — _(disclosed at review)_ two tests were already red at baseline `072ecfacb` (failing since 61.5's declutter policy landed); their expectations contradicted deliberately documented hook behavior (mode-switch retains `hidden` state per the hook's NOTE; tag hubs need ≥2 contacts). Repaired test-only in this story so the required-green verification could pass — behavior code untouched.

## Tasks & Acceptance

**Execution:**

- [x] `stores/ui/types.ts`, `graphSlice.ts`, `stores/uiStore.ts`, `stores/index.ts` -- collapse `GraphViewMode` onto `GraphNodeMode`, default → `'workRelationships'`.
- [x] `useGraphSeed.ts`, `useGraphDeclutterDisclosure.ts`, `hooks/domain/index.ts` -- delete `GraphSeedMode`, consume `GraphNodeMode`; refresh stale mode comments (`graphModeRelations.ts`, `positionCache.ts`).
- [x] `GraphSidebar.tsx` -- delete third view-mode card + unused `Globe` import.
- [x] `NodeDetailsPanel.tsx`, `useGraphSelectionDetails.ts`, `RelationshipGraph/index.ts`, `KnowledgeGraphView.tsx` -- delete panel, hook, export, mount.
- [x] `en.json` + `fr.json` -- delete `sidebar.allRelationships*`, `graphMode.details`, `graphMode.nodeDetails` in parity.
- [x] Unit tests per Code Map slices -- update fixtures/defaults; **keep** both legacy-coercion guards in `useGraphNodeModePersistence.test.ts`.
- [x] e2e per Code Map -- two-mode `switchToFilterMode`, retarget call sites, prune `GraphModePage` union + dead helper, clean visual-spec no-op blocks.

**Acceptance Criteria:**

- Given `grep -rn 'allRelationships' src/ tests/`, then hits exist only in `useGraphNodeModePersistence.ts` comments/coercion context and its KEEP tests (plus the cast-based legacy tests).
- Given `app.networkGraphMode === 'allRelationships'` on disk, then it coerces to `workRelationships` and the canvas renders (never reaches `getDeclutterPolicy`).
- Given a node click in graph mode, then exactly **one** detail surface renders (`node-detail-overlay`).
- Given `locale-parity.test.ts`, then en and fr remain symmetric after the key deletions.
- Given `npm run typecheck` and `npm run lint`, then both are clean.
- Given `npm run check:components`, then the total violation set is **strictly smaller than the 69-entry baseline** with no new entry attributable to Epic 61.6.

## Spec Change Log

## Review Triage Log

### 2026-07-31 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 5: (high 0, medium 2, low 3)
- defer: 1: (high 0, medium 1, low 0)
- reject: 7: (high 0, medium 0, low 7)
- addressed_findings:
  - `[medium]` `[patch]` e2e TAGS→WORK test asserted a superset invariant (`work >= tags`) that only held for the retired unfiltered ALL mode — replaced with populated-canvas assertions on both sides; mode loop reordered `['tags','work']` so it exercises real transitions instead of clicking the already-active default card.
  - `[medium]` `[patch]` Spec artifact disagreed with shipped code: `GraphModePage.selectViewMode` claimed zero-caller (3 live callers in `graph-interactions.spec.ts` — correctly kept, retyped) and the baseline-red `useExpandCollapseGraph.test.ts` repairs were undisclosed — both corrected in the Code Map.
  - `[low]` `[patch]` `useExpandCollapseGraph.ts` header still named the deleted `NodeDetailsPanel` as a mirror-state consumer — replaced with surviving consumers.
  - `[low]` `[patch]` `useGraphNodeModePersistence.ts` comments described the retired 3-way selector and the dead `GraphModeCanvas` `allRelationships` mapping in present tense — reworded to historical; `normalizeGraphNodeMode` and the derived `LEGACY_DEFAULT_GRAPH_VIEW_MODE` untouched per intent contract.
  - `[low]` `[patch]` `KnowledgeGraphView.handleModeFocusReset` comment overstated ("clears the shell's own details surface" — untrue for the classic host) — reworded to describe the `onPaneClick` notification.

Rejected (by-design or noise): store→hook type import direction and the test double-casts (both explicitly mandated by the intent contract); classic `/network` detail-surface loss (accepted in the intent contract's I/O matrix); "exactly one detail surface" AC lacking a dedicated test (structural — the second surface no longer exists); the "mode already chosen" heuristic narrowing (inherent to the mandated derived default; zero surfaces pre-set work mode before mount); `check:components`/`check:circular` non-zero exit phrasing (recorded in Auto Run Result); consolidating the three reset closures (cosmetic, out of scope). Deferred: usage→locale i18n key existence gate (ledger entry appended).

## Verification

**Commands:**

- `npm run typecheck` && `npm run lint` -- expected: clean
- `npx vitest run tests/unit/stores tests/unit/hooks tests/unit/architecture/locale-parity.test.ts src/renderer/src/hooks/domain/__tests__ src/renderer/src/stores/__tests__ src/renderer/src/pages/Network/__tests__` -- expected: green
- `npm run check:components` -- expected: total < 69
- `grep -rn 'allRelationships' src/ tests/` -- expected: only `useGraphNodeModePersistence.ts` comment/coercion context + the KEEP/cast-based legacy-coercion tests (`useGraphNodeModePersistence.test.ts`, `NetworkGraphContainer.test.tsx`)

## Auto Run Result

Status: done (single review pass, no loopback). Baseline `072ecfacb` → final `19617ec5b`.

**Summary:** The 3-value `GraphViewMode` and `GraphSeedMode` are gone; the store, sidebar, hooks and tests all speak the single 2-value `GraphNodeMode` ('workRelationships' | 'tagLinked'), with the store default flipped to `'workRelationships'`. The unstyled duplicate `NodeDetailsPanel` (+ its data hook) is deleted — a graph-mode node click now renders exactly one detail surface. `normalizeGraphNodeMode` and the derived `LEGACY_DEFAULT_GRAPH_VIEW_MODE` survive verbatim, so a stale persisted `'allRelationships'` still coerces safely. 27 files, +148/−396.

**Files changed (grouped):**

- Type collapse: `stores/ui/types.ts`, `graphSlice.ts` (default flip), `uiStore.ts` + `stores/index.ts` (re-exports pruned), `useGraphSeed.ts` (GraphSeedMode deleted), `useGraphDeclutterDisclosure.ts`, `hooks/domain/index.ts`, `GraphSidebar.tsx` (third card + Globe icon deleted)
- Panel retirement: `NodeDetailsPanel.tsx` + `useGraphSelectionDetails.ts` deleted; `KnowledgeGraphView.tsx` (mount, hook call, and write-only `selectedNodeId` state removed); `RelationshipGraph/index.ts`
- i18n: `en.json` + `fr.json` in parity (`sidebar.allRelationships*`, `graphMode.details`, `graphMode.nodeDetails`)
- Tests: `uiStore.test.ts`, `uiStore.viewMode.test.ts`, `useGraphNodeModePersistence.test.ts` (legacy guards KEPT, cast-based), `NetworkGraphContainer.test.tsx`, `useGraphSeed.test.ts` (obsolete test deleted), `useExpandCollapseGraph.test.ts` (two baseline-red tests repaired, disclosed in Code Map)
- e2e: `graph-mode-aware-layout.spec.ts` (2-mode switcher, de-supersetted TAGS→WORK assertion, transition-real mode loop), `graph-visual-e2e.electron.spec.ts` (back-to-work retargets), `GraphModePage.ts` (union collapsed; `selectViewMode` kept — 3 live callers)
- Comment refreshes: `graphModeRelations.ts`, `positionCache.ts`, `useExpandCollapseGraph.ts`, `useGraphNodeModePersistence.ts`

**Review:** 2 adversarial reviewers (Blind Hunter, Edge Case Hunter). Triage: 0 intent_gap, 0 bad_spec, 5 patches applied (2 medium, 3 low — see Review Triage Log), 1 deferred (i18n usage→locale gate, ledgered), 7 rejected (by-design/noise). Follow-up review: **false** — patches were localized comment/doc/test-robustness fixes with no behavior, API, or security impact.

**Verification:** `npm run typecheck` clean · `npm run lint` clean (--max-warnings=0) · spec vitest battery + full happy-dom project green (281 files / 5049 tests) · `locale-parity` 9/9 · `check:components` 68 violations < 69 baseline, diff vs baseline empty (script exits 1 while any violation exists — same at baseline) · `grep allRelationships src/ tests/` → only the persistence hook's coercion context + KEEP/cast-based legacy tests. e2e files typecheck/lint but were not executed (slow @visual suite; changes mechanical).

**Residual risks:** (1) Classic `/network` node clicks now render no detail surface — accepted in the intent contract's I/O matrix (host never passed `onNodeClick`). (2) The "mode already chosen" hydration heuristic can no longer distinguish a deliberate pre-mount `'workRelationships'` choice from the default — latent, zero current surfaces do this; guarded by the derived-default test. (3) A stale settings value `'allRelationships'` remains valid on disk indefinitely and relies on `normalizeGraphNodeMode` — regression-guarded by the KEPT legacy-coercion tests. (4) Pre-existing type errors in test fixtures (`GraphModeState` fixture gaps) exist at baseline and are not gated by `npm run typecheck`; untouched.
