---
title: 'Story 61.6 — Retire the old graph'
type: 'refactor'
created: '2026-07-29'
baseline_revision: '3aeb8e112'
status: 'split'
split_into:
  [
    '61-6a-retire-expand-on-click',
    '61-6b-retire-min-connections-selector',
    '61-6c-retire-network-controls',
    '61-6d-retire-legend-filtering',
    '61-6e-collapse-mode-vocabulary',
  ]
split_reason: 'dev session timed out twice at 180min (runs 6404 + 5938, 0 commits); too large for one session'
review_loop_iteration: 0
followup_review_recommended: false
context:
  - '{project-root}/_bmad-output/implementation-artifacts/epic-61-context.md'
  - '{project-root}/_bmad-output/implementation-artifacts/deferred-work.md'
warnings: ['oversized']
---

> **⚠️ THIS STORY WAS SPLIT (2026-07-30). Do not implement it directly.**
> Its dev session timed out twice at the 180-minute limit (runs 6404 + 5938, 0 commits). It is now the **canonical reference** for five sequential sub-stories that carve up the Groups below:
>
> - **61-6a** — Groups F+G (expand-on-click machinery + dead layout modules)
> - **61-6b** — Group A (min-connections selector)
> - **61-6c** — Group B (Network controls + `graphModeRelations` producer)
> - **61-6d** — Groups C+D (legend filtering + dead filter paths; madge 5→3)
> - **61-6e** — Groups E+H (mode-vocabulary collapse + duplicate detail panel)
>
> Run order a→b→c→d→e. Each sub-spec re-locates the line numbers below against the current tree (a/b both edit `useExpandCollapseGraph.ts`). The Groups, Boundaries, and the "three seams that look dead" analysis below are authoritative; the sub-specs slice them.

<intent-contract>

## Intent

**Problem:** Epic 61 shipped two modes plus a focus camera, but the old graph's machinery is still mounted beside it: a min-connections selector that is inert yet still forces a full ForceAtlas2 relayout and camera reset, a depth selector and relation-type checkboxes on the classic Network page, legend entries that filter on click, a third `allRelationships` mode, expand-on-click competing with focus for the same node click, dead filter paths in `graphFilters.ts`, and an unstyled duplicate detail panel that renders a raw i18n key.

**Approach:** Delete all of it outright — no deprecation shims — while preserving the three seams that only look dead: the `filterByRelationType` plumbing (which has a live mode-derived producer), the `normalizeGraphNodeMode` coercion boundary, and the dimming/selection path that shares the node-click handler with expansion.

## Boundaries & Constraints

**Always:**

- `normalizeGraphNodeMode` (`useGraphNodeModePersistence.ts:76-80`) survives **verbatim**, including its "never throws / legacy `allRelationships` falls back" contract. It is an allowlist, so deleting the union member is safe on disk — but it is the only coercion between the free-form setting `app.networkGraphMode` and `getDeclutterPolicy`, which Story 61.5 deliberately made **throw** on an unknown mode. Feeding a store value straight through crashes the canvas on a stale setting.
- `filterByRelationType` — the prop, the threading, and every consumer (`SigmaGraphCanvas` edge reducer, `graphFilters.ts`, `drawDashedEdges.ts`, `drawCommunityHalos.ts`, `useGraphDeclutterDisclosure.ts`, `useExpandCollapseGraph.ts`) — **stays**. Only its _checkbox producer_ dies. `GraphModeCanvas.tsx:28-33` derives it from the active mode; that derivation becomes the single producer for both hosts.
- Classic `/network` keeps rendering the graph and stays routed. It is reachable via the `/reports` redirect and Dashboard bookmarks even though its nav item is commented out.
- Zoom in/out/reset remain as manual overrides (FR-NG16). Reset must still restore the full visible extent.
- `GraphLegend` stays and keeps exporting `ENTITY_COLORS` (5 consumers). Only its click-to-filter behaviour goes.
- `expandCollapse.selectNode` / `clearAllDimming` are **dimming**, not expansion — keep them. Remove only the `expandCollapse.handleNodeClick(nodeId)` call at `SigmaGraphCanvas.tsx:398`; the `onNodeClick?.(nodeId)` at `:403` is Story 61.3/61.4's focus path.
- Every deletion is a deletion. No `@deprecated`, no unused re-export, no commented-out block.

**Block If:**

- Satisfying the epic's literal "`check:components` pass" would require decomposing files this story does not otherwise touch (see Design Notes — the gate is red repo-wide at 69 entries, and `useExpandCollapseGraph`'s FUNCTION_SIZE cannot clear by deletion alone).
- Removing the classic Network page or its `/network` route turns out to be required to finish the control removal.
- Wiring a trigger for `GraphSearchOverlay` or fixing the global CommandPalette's graph-mode dead click becomes necessary — both need a ⌘K coexistence decision no AC covers.

**Never:**

- Do not delete `applyGraphFilters`, `showOnlyCurrentEmployment` (live, derived from the past-employment toggle), or `countVisible*`.
- Do not reintroduce N-hop ego exploration; the degrees drop is deliberate.
- Do not add IPC handlers, change layout tuning, or touch dedup/merge code.
- Do not chase unrelated `check:components` violations.

## I/O & Edge-Case Matrix

| Scenario                          | Input / State                                                 | Expected Output / Behavior                                                            | Error Handling                           |
| --------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------- |
| Stale persisted mode              | setting `app.networkGraphMode` === `'allRelationships'`       | Coerced to `workRelationships`; canvas renders normally                               | Must never reach `getDeclutterPolicy`    |
| Non-string / null persisted mode  | setting absent or malformed                                   | Coerced to default; no throw                                                          | Same allowlist path                      |
| Legend edge-type click            | User clicks a legend entry in either mode                     | Nothing filters; no `aria-pressed`, no active styling — purely informational          | No error expected                        |
| Node click, graph mode            | Click a node with seeds loaded                                | Dimming + focus camera + detail panel; **no** neighbor fetch                          | `kg:relation:network` must not be called |
| Node click, classic `/network`    | Click a node on the classic host                              | Dimming + focus camera; relation filter derived from the active mode                  | No error expected                        |
| Cmd+Z in graph mode               | Keypress after any interaction                                | Nothing happens — undo is removed with expansion                                      | No listener, no throw                    |
| Mode switch                       | Toggle Company ↔ Tag                                          | Relation filter re-derived from the new mode for both hosts; cached positions survive | No error expected                        |
| First load after signature change | Position cache keyed on the old `computeSeedSignature` format | One cache miss, then a normal layout+freeze                                           | Must not throw on an unparseable old key |

</intent-contract>

## Code Map

**Group A — min-connections selector (dead control, full-relayout side effect)**

- `src/renderer/src/components/sidebar/GraphSidebar.tsx` -- delete `MIN_CONNECTION_OPTIONS` (`:18`), `MinConnectionsSelector` (`:147-188`), its mount (`:283-287`), and store reads (`:243-245`, `:248`). File goes 265 → ~225 code lines.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- delete the store read and the dead `<50 seeds → 0` bypass (`:236-242`) and the `minSeedConnections` prop passed at `:248`.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- drop the `minSeedConnections` prop (`:150`, `:188`, `DEFAULT_MIN_SEED_CONNECTIONS` `:57`), `prevMinSeedConnectionsRef` (`:415`), the change-detect branch (`:597-599`) and the relayout+cache-refresh it triggers (`:613-628`), plus deps at `:642`, `:1069`, `:1053`.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache.ts` -- drop the third `minConnections` parameter from `computeSeedSignature` (`:76-97`). **This changes the cache-key format**: assert an old-format key is treated as a miss, not a parse error.
- `src/renderer/src/stores/ui/types.ts` (`:42`, action `:102`), `stores/ui/graphSlice.ts` (`:26`, `:40-47`, `:146`) -- remove `minSeedConnections` / `setMinSeedConnections`.
- **The store field has no other reader — confirmed.** `graphFilters.ts:65,72,88` uses a _local parameter_ named `minConnections` belonging to `removeInsignificantHubs`, which this story deletes; it never reads the store. The only remaining mentions after Group A are two doc comments (`graphDeclutterPolicy.ts:6`, `useExpandCollapseGraph.helpers.ts:284`) that describe the superseded scalar — update their wording, they are not code paths.

**Group B — classic Network page controls (degrees, relation checkboxes)**

- `src/renderer/src/pages/Network/components/DepthControl.tsx`, `.../RelationsFilter.tsx` -- **DELETE both files.**
- `src/renderer/src/pages/Network/useNetworkState.ts` -- delete `degrees`/`setDegrees` (`:5`, `:37-38`) and `relationTypeOptions`/`toggleRelation`/`selectedRelations` (`:6-9`, `:13-30`). Keep `refreshKey`, `refresh`, `selectedEntityId`, `setSelectedEntityId` — all live.
- `src/renderer/src/pages/Network/NetworkControls.tsx` -- reduces to `SearchInput` only (props 18 → ~11). Inline the pass-through wrapper if nothing remains.
- `src/renderer/src/pages/Network.tsx` -- drop the deleted props (`:11`, `:13`, `:26-29`, `:34-35`, `:113-118`, `:135`). It must now source `filterByRelationType` from the shared mode derivation, not from `selectedRelations`.
- `src/renderer/src/hooks/domain/graphModeRelations.ts` -- **NEW leaf module.** Export `relationsForMode(mode: GraphNodeMode): string[]`, moving `VIEW_MODE_RELATIONS` out of `graph-mode/GraphModeCanvas.tsx:28-33` so both hosts derive the relation filter from one source. Import the type from `useExpandCollapseGraph.positionCache` (its existing home — **do not relocate `GraphNodeMode`**; 11 non-test modules import it from there and moving it is churn with no behavioural gain). A leaf module, not a component export, keeps `pages/` out of a new cycle. Without this helper, removing the checkboxes leaves classic mode passing `undefined` — i.e. every edge type unfiltered.
- `src/renderer/src/stores/ui/types.ts` / `graphSlice.ts` -- delete the fully dead store twins `degrees`, `selectedRelations`, `selectedTags` and actions `setGraphDegrees`, `setGraphRelations`, `setGraphTags` (`graphSlice.ts:24`, `:27`, `:155-160`).

**Group C — job-title / company / tag filter inputs (props with no UI)**

- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- delete the never-passed props `filterByJobTitle`, `filterByCompany`, `filterByTag` (`:66-69`, `:90-93`, `:174-192`). Neither host supplies them. **Keep `showOnlyCurrentEmployment`** (`:116-118`) — it is live.
- `src/renderer/src/components/RelationshipGraph/graphFilters.ts` -- delete the corresponding branches (`:16-18`, `:44-55`, `:185-231`, `:283-296`) and the dead exports `removeInsignificantHubs` (`:69`) and `removeOrphanedNodes` (`:110`) — both have zero callers; `applyGraphFilters` (`:24`) and `applyGraphFiltersWithCenter` (`:264`) never call them. **`applyGraphFilters` itself stays live.**

**Group D — legend-click filtering (also kills 2 import cycles)**

- `src/renderer/src/components/RelationshipGraph/GraphLegend.tsx` -- delete `EDGE_TYPE_FILTER` (`:31-37`), the `filterOptions`/`onFilterChange` props (`:76-78`), `activeRelationTypes`/`isEdgeTypeActive` (`:92-98`), `handleEdgeTypeClick` (`:100-104`), and the `<button>` wrapper with its `onClick`/`aria-pressed`/active classes (`:131-157`) — revert to a plain non-interactive element. **Keep the `ENTITY_COLORS` export** (`:14-23`).
  - Removing the props deletes `import type { GraphFilterOptions } from '../../hooks/domain/useExpandCollapseGraph'` (`:12`) → **kills madge cycle 4**.
  - Additionally change `:11` from the barrel `'../../hooks'` to the leaf `'../../hooks/app/useTranslation'` → **kills madge cycle 5**. Both cycles route through this file.
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- delete `legendFilterOverride` / `handleLegendFilterChange` (`:154-165`) and the override branch of the filter memo (`:170-173`). **Collapse the memo to its else-branch — do not delete it**: it still feeds `activeFilterOptions` (`:199`) and the whole live filter pipeline. Drop the two props at the render site (`:449-453`).

**Group E — `allRelationships` and the three overlapping mode types**

- `src/renderer/src/stores/ui/types.ts:19-22` -- collapse the 3-value `GraphViewMode` onto the 2-value `GraphNodeMode`; `stores/ui/graphSlice.ts:25` default → `'workRelationships'`. **Do not re-literalize `LEGACY_DEFAULT_GRAPH_VIEW_MODE`** (`useGraphNodeModePersistence.ts:45`) — it is derived from the slice default and must stay derived for the "another surface chose deliberately" guard.
- `src/renderer/src/hooks/domain/useGraphSeed.ts:220-223` -- delete the third `GraphSeedMode` copy and the `viewMode = 'allRelationships'` default param (`:227`, `:261-263`).
- `src/renderer/src/components/sidebar/GraphSidebar.tsx:84-101` -- delete the third view-mode card (testid `graph-sidebar-viewmode-allRelationships`).
- Type-collapse touch list: `stores/ui/types.ts` (19-22, 41, 101), `graphSlice.ts` (11, 25, 173), `stores/uiStore.ts:38`, `stores/index.ts:22`, `graph-mode/GraphModeCanvas.tsx` (21, 28), `GraphSidebar.tsx` (13, 75-101), `useGraphSeed.ts` (220-230, 241), `useGraphDeclutterDisclosure.ts` (26, 68, 141), `hooks/domain/index.ts:60`, `useGraphNodeModePersistence.ts`.
- `useUIStore` has **no `persist` middleware** (`stores/uiStore.ts:62-63`) — `graphViewMode` never touches disk. The only on-disk value is `app.networkGraphMode`, guarded by `normalizeGraphNodeMode`. No migration script needed.

**Group F — expand-on-click machinery**

- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx:398` -- remove **only** this line. `:397` (`selectNode`) and `:403` (`onNodeClick` → focus) both stay. Note `cameraRef.selectNode` (`:727-729`) reuses `handleNodeClickRef`, so this also stops search-overlay and member-list hops from triggering fetches.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- delete `expandNode` (`:740-940`), `collapseNode` (`:942-966`), `handleNodeClick` (`:968-980`), `handleUndo` (`:984-1009`), `isNodeLoading` (`:686-698`, return `:1082`), `collectExpandedNodeIds` / `expandedNodeIds` (`:114`, `:233`, `:301`, `:346`), and the `expanded` / `loadingNeighbors` node attributes (`:212`, `:847`, `:906`, `:947`, `:1002`, `:1023`). **Keep** `selectNode` / `clearAllDimming` (`:651-682`).
- `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` -- delete the Cmd+Z listener (`:29-60`) and unmount it (`SigmaGraphCanvas.tsx:818-821`). Its remaining props (`:18-26`) are already unused stubs — **delete the file** if nothing survives.
- `resetToSeedView` (`:1012-1073`, via `resetToSeedRef` at `SigmaGraphCanvas.tsx:275-280`, `KnowledgeGraphView.tsx:103`) -- its only remaining job is restoring the seed view. If that reduces to the camera reset already provided by `focusOps`, route the reset control there and delete it; otherwise keep it and strip only its expansion-unwinding. **The reset control must keep working either way.**

**Group G — dead layout modules**

- `src/renderer/src/hooks/domain/useTagLayoutResize.ts` -- **DELETE** (zero importers, not even in `hooks/domain/index.ts`).
- `runLayeredLayout` (`useExpandCollapseGraph.helpers.ts:416`) -- **DELETE** (only importer is `useTagLayoutResize`).

**Group H — duplicate node-detail panel** _(see Design Notes: deliberate reading, flagged for review)_

- `src/renderer/src/components/RelationshipGraph/NodeDetailsPanel.tsx` -- **DELETE.** Mounted at `KnowledgeGraphView.tsx:488-494` (import `:20`) with `connections={[]}`; `useGraphSelectionDetails.ts:72-78` hands it `properties: {}`; its classNames appear in no CSS; its bridge chip calls `nodeDetails.connectsCommunities` / `nodeDetails.bridgeContact`, which exist in **neither** locale. In graph mode it renders _simultaneously_ with `graph-mode/overlays/NodeDetailOverlay.tsx` on one click.
- `src/renderer/src/components/RelationshipGraph/useGraphSelectionDetails.ts` -- **DELETE** (sole consumer is the panel).
- `src/renderer/src/components/RelationshipGraph/index.ts:14` -- drop the `NodeDetailsPanel` export.

**Group I — i18n**

- `src/renderer/src/i18n/locales/en.json` + `fr.json` -- delete `graphMode.sidebar.minConnectionsLabel`, `minConn{0,1,2}{Label,Desc}` (`:3147-3153`), `graphMode.sidebar.allRelationships`/`allRelationshipsDesc` (`:3130-3131`), and `network.{depth,relations,worksAt,tags,reportsTo,managerOf,colleagues}`. Mirror in `tests/setup/i18n-setup.ts`. **Grep each key for other consumers first** — `network.tags` in particular is a plausible collision. `locale-parity.test.ts` asserts en↔fr symmetry only, so any key deleted must be deleted from **both**.

**Group J — tests** (verdicts from the test-surface sweep)

- **DELETE files:** `tests/unit/hooks/useTagLayoutResize.test.ts`.
- **DELETE blocks:** `graphFilters.test.ts` (`:160-200` orphans, `:215-320` insignificant hubs, `:321-366`, `:368-401`); `useExpandCollapseGraph.helpers.test.ts` `describe('runLayeredLayout')` (`:47-187`); `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` expand/collapse/undo/cap/auto-expand/error blocks (`:174-288`, `:290-338`, `:340-420`, `:422-529`, `:531-624`, `:674-706`, `:708-765`) — **keep `seed edge population` (`:767-840`)**; `GraphSidebar.test.tsx` min-connections assertions (`:299-320`, `:353-357`, `:454-480`); `uiStore.test.ts` degrees blocks (`:954-968`); `uiStore.viewMode.test.ts` (`:72`, `:76`); `KnowledgeGraphView.sigma.test.tsx` `describe('useExpandCollapseGraph')` expand/collapse its (`:853-1110`) — **keep the dimming/reset and focus-camera describes (`:498-851`)**.
- **UPDATE:** `uiStore.test.ts:946` (`defaults to allRelationships` → `workRelationships`), fixtures `:57-59`, `:1089-1090`; `KnowledgeGraphView.sigma.test.tsx:425` (`filterByRelationType` semantics); `tests/unit/hooks/useExpandCollapseGraph.positionCache.test.ts` `describe('computeSeedSignature — min-connections threshold')` (`:243+`).
- **KEEP — do not delete:** `tests/unit/hooks/useGraphNodeModePersistence.test.ts:55`, `:167` (`maps the legacy allRelationships mode onto the default`, `normalises a legacy allRelationships store value`). Their comments name Story 61.6 explicitly; they are this story's regression guard.
- **NEW:** a test asserting a node click issues **no** `kg:relation:network` call, and one asserting a legend click changes no filter state.

**Group K — e2e** (`@visual @slow` specs are excluded from the PR gate; the other two are **not**)

- `tests/e2e/graph-mode-aware-layout.spec.ts` -- `navigateToGraphMode()` (`:85-108`) clicks `graph-sidebar-minconn-0` at `:105`; **every test in the file depends on it**, so this breaks the PR gate if missed. Drop the click, keep `waitForSeedNodes` + `waitForStableLayout`. Reduce `switchToFilterMode()` (`:164-206`) to two modes; retarget `:239-260`, `:262-295`, `:297-324`, `:326-342`, `:344-363`, `:365-383`.
- `tests/e2e/graph-visual-e2e.electron.spec.ts` -- drop the minconn click at `:533`; reduce the 3-lens loops at `:677`, `:759`, `:830` to two; retarget the blind `dblclick` "after-expand" screenshot (`:685-713`) to a focus-camera assertion.
- `tests/e2e/pages/GraphModePage.ts` -- drop `'allRelationships'` from the union (`:16`); **DELETE** `expandNode()` (`:377-409`), `getStrandedHiddenNodes()` (`:229`), `nodeScreenPosition()` (`:321`), `backToClassic()` (`:128`) — all zero-caller.
- `tests/e2e/graph-interactions.spec.ts` -- **add the AC's per-mode loop**: for each of Company and Tag — switch mode, click a node, assert `cameraRatio` changed and the panel opened, empty-click, assert reset. Reuse `waitForStableLayout`, `cameraRatio`, `clickNodeById`, `selectGraphNodeMode`.

## Tasks & Acceptance

**Execution:**

- [ ] `src/renderer/src/components/sidebar/GraphSidebar.tsx` -- delete `MinConnectionsSelector` + `MIN_CONNECTION_OPTIONS` + the `allRelationships` card -- the two dead controls both live here; removing them is what makes the sidebar match the two-mode model.
- [ ] `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- delete the expand/collapse/undo machinery and the `minSeedConnections` prop and its relayout branch -- the single largest deletion; it is also what stops an inert selector from forcing a 5k-node relayout.
- [ ] `src/renderer/src/hooks/domain/useExpandCollapseGraph.positionCache.ts` -- drop `computeSeedSignature`'s third parameter -- the cache key must stop encoding a value that no longer exists.
- [ ] `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- remove line `:398` only, the minconn bypass, and the Cmd+Z mount -- `:397` and `:403` are dimming and focus; conflating them breaks Story 61.3/61.4.
- [ ] `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` -- delete the undo listener; delete the file if nothing survives -- its remaining props are already unused stubs.
- [ ] `src/renderer/src/components/RelationshipGraph/GraphLegend.tsx` -- strip click-to-filter; switch `useTranslation` to the leaf import -- makes the legend informational **and** removes both graph import cycles.
- [ ] `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` -- delete `legendFilterOverride`, the three never-passed filter props, and the `NodeDetailsPanel` mount; collapse the filter memo to its else-branch -- the memo still feeds the live pipeline, so collapse it rather than delete it.
- [ ] `src/renderer/src/components/RelationshipGraph/graphFilters.ts` -- delete `removeInsignificantHubs`, `removeOrphanedNodes`, and the job-title/company/tag branches -- the epic names these dead paths explicitly.
- [ ] `src/renderer/src/hooks/domain/graphModeRelations.ts` (**NEW**) + `graph-mode/GraphModeCanvas.tsx` -- extract `relationsForMode` and consume it from the graph-mode host -- **must land before the Network trim below**, which removes the classic host's only other producer.
- [ ] `src/renderer/src/pages/Network/` (`DepthControl.tsx`, `RelationsFilter.tsx` deleted; `useNetworkState.ts`, `NetworkControls.tsx`, `Network.tsx` trimmed) -- remove the depth and relation controls, source `filterByRelationType` from `relationsForMode`, keep the live refresh/selection state -- AC1's user-visible half.
- [ ] `src/renderer/src/stores/ui/types.ts`, `.../graphSlice.ts`, `stores/uiStore.ts`, `stores/index.ts` -- collapse `GraphViewMode` onto `GraphNodeMode`, drop `allRelationships`, delete the dead `degrees`/`selectedRelations`/`selectedTags` fields and actions -- one mode vocabulary instead of three.
- [ ] `src/renderer/src/hooks/domain/useGraphSeed.ts`, `.../useGraphDeclutterDisclosure.ts`, `.../index.ts` -- consume the single mode type; delete the third `GraphSeedMode` copy -- leaves `normalizeGraphNodeMode` as the only coercion point.
- [ ] `src/renderer/src/hooks/domain/useTagLayoutResize.ts` + `runLayeredLayout` in `useExpandCollapseGraph.helpers.ts` -- delete both -- zero live importers; the epic requires deletion, not deprecation.
- [ ] `src/renderer/src/components/RelationshipGraph/NodeDetailsPanel.tsx`, `.../useGraphSelectionDetails.ts`, `.../index.ts` -- delete the panel, its data hook, and its export -- removes the graph-mode double mount and a raw-i18n-key render.
- [ ] `src/renderer/src/i18n/locales/en.json`, `fr.json`, `tests/setup/i18n-setup.ts` -- delete the orphaned keys from all three -- parity is asserted en↔fr, so a one-sided delete fails the suite.
- [ ] Unit tests per **Group J** -- delete/update the listed blocks; keep the two `useGraphNodeModePersistence` legacy-mode tests -- they are this story's regression guard for the stale-setting path.
- [ ] `tests/unit/hooks/` -- **NEW** tests: a node click issues no `kg:relation:network`; a legend click mutates no filter state -- the two deletions whose failure mode is silent.
- [ ] `tests/e2e/pages/GraphModePage.ts` + `graph-mode-aware-layout.spec.ts` + `graph-visual-e2e.electron.spec.ts` -- remove doomed helpers and reduce lens loops to two modes -- `navigateToGraphMode()` clicks a control this story deletes, and it gates the PR e2e job.
- [ ] `tests/e2e/graph-interactions.spec.ts` -- add the per-mode switch → click → assert ratio+panel → empty-click → assert reset loop -- the AC's literal e2e requirement.

**Acceptance Criteria:**

- Given the Network page after this story, when the user inspects the controls, then no degrees selector, relation-type checkboxes, job-title/company/tag inputs, or min-connections selector exist, and zoom in/out/reset still work.
- Given the graph in either mode, when a legend edge-type entry is clicked, then no filtering occurs and the entry exposes no pressed/active state.
- Given the codebase after this story, when `grep` runs across `src/`, then `allRelationships`, `expandNode`, `collapseNode`, `runLayeredLayout`, `useTagLayoutResize`, `removeInsignificantHubs`, and `removeOrphanedNodes` have no definitions and no callers.
- Given `npm run check:circular`, when it runs, then the two graph cycles through `GraphLegend.tsx` are gone and the total is **3, down from 5** — the three survivors are backend (apple-contacts, sync, linkedin) and out of scope.
- Given `npm run check:components`, when it runs, then `useExpandCollapseGraph.ts` no longer reports `FILE_SIZE`, and the total violation set is **strictly smaller than the 69-entry baseline** with no new entry attributable to this story.
- Given a node click in graph mode, when the handler runs, then the focus camera moves and the detail panel opens, and no `kg:relation:network` request is issued.
- Given a node click in graph mode, when the panel opens, then exactly **one** detail surface renders.
- Given the classic `/network` page, when it renders in either mode, then edges are filtered by the mode-derived relation set — not left unfiltered by a missing producer.
- Given `npm run typecheck` and `npm run lint`, when they run, then both are clean with zero warnings and no new entry in either eslint-suppressions file.
- Given the PR e2e gate (`graph-interactions.spec.ts`, `graph-mode-aware-layout.spec.ts`), when CI runs, then all specs pass with no reference to a removed control.
- Given `locale-parity.test.ts`, when it runs, then en and fr remain symmetric after the key deletions.

## Spec Change Log

## Review Triage Log

## Design Notes

**The epic's AC3 asks for two gates that are already red — this spec ratchets instead.** `npm run check:circular` reports **5** cycles today and madge exits non-zero on any cycle; `npm run check:components` reports **69** violation entries and exits 1. Both were verified by running them at `3aeb8e112`. Neither is wired into `.github/workflows/` — they run only under `quality:check` — so neither currently blocks a PR. Making them literally pass means fixing three backend import cycles and 60-plus unrelated size violations, which is a different project. This spec therefore encodes the achievable, verifiable ratchet (5 → 3 cycles, strictly-smaller violation set, `useExpandCollapseGraph` off the FILE_SIZE list) and follows the phrasing precedent already set by the 61.4 and 61.5 specs. Note `useExpandCollapseGraph`'s **FUNCTION_SIZE** (901/100) will not clear by deletion alone — decomposing it is explicitly out of scope.

**Both graph import cycles route through one file.** Cycle 4 is `useGraphSeed → GraphLegend → useExpandCollapseGraph`; cycle 5 is `hooks/index → hooks/domain/index → useGraphSeed → GraphLegend`. `GraphLegend.tsx` has exactly two non-React imports and each is one culprit: the `GraphFilterOptions` type (deleted with legend filtering) and `useTranslation` pulled from the `hooks` **barrel** rather than the `hooks/app/useTranslation` leaf. This is the known leaf-vs-barrel cycle break; it is nearly free here and should not be deferred.

**Why `NodeDetailsPanel` is in scope although the epic's ACs do not name it.** The deferred-work ledger assigns it to this story explicitly ("converging the two panels — and removing the double mount — belongs with Story 61.6's retirement of the old graph"), and it is the _old_ graph's detail panel: unstyled, fed `connections={[]}` and `properties: {}`, rendering an untranslated raw key, and double-mounting with Story 61.4's `NodeDetailOverlay` on every graph-mode click. Its one non-duplicated feature is the bridge/community chip; the epic states graph-intelligence attributes stay available to the canvas but are **not part of this epic's scope**, so losing that chip is consistent. Consequence to confirm rather than inherit silently: classic `/network` loses its only node-detail surface, since it never passes `onNodeClick` and so never mounts the overlay. Flagged for the review pass — same treatment 61.5 gave its Company-mode contact-visibility reading.

**The three seams that look dead and are not.** (1) `filterByRelationType` reads like checkbox state but `GraphModeCanvas` derives it from the mode; deleting the plumbing with the checkbox unfilters every edge. (2) `normalizeGraphNodeMode` is an _allowlist_, which is the only reason deleting the union member is safe on disk — a denylist would let a stale setting reach `getDeclutterPolicy`, which 61.5 made throw. (3) `SigmaGraphCanvas.tsx:397/398/403` are three different jobs on one handler — dimming, expansion, focus — and only the middle one dies.

## Verification

**Commands:**

- `npm run typecheck` -- expected: clean on both projects
- `npm run lint` -- expected: 0 errors/warnings; no new suppressions entry
- `npm run check:circular` -- expected: **3** cycles (apple-contacts, sync, linkedin); neither `GraphLegend` cycle present
- `npm run check:components` -- expected: total entries < 69; `useExpandCollapseGraph.ts` absent from `FILE_SIZE`
- `npx vitest run tests/unit/hooks tests/unit/stores tests/unit/renderer tests/unit/components/RelationshipGraph src/renderer/src/hooks/domain/__tests__ src/renderer/src/components/sidebar/__tests__ src/renderer/src/stores/__tests__` -- expected: green
- `npx vitest run tests/unit/architecture/locale-parity.test.ts` -- expected: green
- `grep -rn "allRelationships\|expandNode\|collapseNode\|runLayeredLayout\|useTagLayoutResize\|removeInsignificantHubs\|removeOrphanedNodes" src/` -- expected: only `normalizeGraphNodeMode`'s legacy-coercion doc comment matches
- `node scripts/native-cache-manager.cjs ensure electron && npx playwright test --project=electron tests/e2e/graph-interactions.spec.ts tests/e2e/graph-mode-aware-layout.spec.ts` -- expected: green (these two are in the PR gate)

**Manual checks (if no CLI):**

- `graph-visual-e2e.electron.spec.ts` is tagged `@visual @slow` and runs nightly/local only — fix it, but a PR cannot verify it. Flag `npm run test:e2e` before merge, per the 61.1/61.3/61.4/61.5 precedent and the epic-wide e2e debt already recorded in the ledger.
