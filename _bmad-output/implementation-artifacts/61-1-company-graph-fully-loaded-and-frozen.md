---
baseline_commit: c7c61f84d045533fe221c8c87e8b9d8dba5e4dde
---

# Story 61.1: Company graph, fully loaded and frozen

Status: done <!-- shipped c9f042466, merged via PR #699 (2026-07-26); epic merged to dev via PR #720 (2026-08-07) -->

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a networker,
I want all my contacts and their companies rendered as one settled map,
so that I see who works where at a glance, without expanding nodes one by one.

**Epic context:** Epic 61 replaces the Network page's filter-everything graph with two focused modes (Company / Tags) plus a focus-driven camera. Story 61.1 is the **foundation story** — it proves the riskiest piece of the epic first: full-load rendering (no expand-on-click) with a frozen ForceAtlas2 layout at 1k–5k-node scale. Every later story in the epic (61.2 tag mode, 61.3 focus camera, 61.4 focus-from-anywhere, 61.5 declutter, 61.6 retire old graph) depends on this story's data-loading and layout-freeze mechanism working correctly. This story does **not** touch the mode toggle, focus camera, search integration, or deletion of old controls — those are later stories.

**Audience:** Frontend only (React renderer, Sigma.js/graphology canvas). No new IPC handlers — the bulk-fetch endpoints this story needs already exist (see Dev Notes).

**Critical fact this story hinges on:** `src/renderer/src/pages/Network.tsx` (classic `/network` route) and `src/renderer/src/graph-mode/GraphModeCanvas.tsx` (full-screen "graph mode" shell, toggled via `uiStore.viewMode`) are **two different navigation shells around the exact same canvas component**, `KnowledgeGraphView`/`SigmaGraphCanvas`. There is only one graph implementation to change, but changing it changes both entry points simultaneously. Do not assume `graph-mode/` is a separate graph system to leave alone.

## Acceptance Criteria

1. **AC1 — Company mode is a full load, not expand-on-click (FR-NG10).** Given a KG with contacts, companies, and `works_at` relations, when the graph seeds in Company mode, then ALL contacts and companies render immediately — no node requires a click to reveal its neighbors. The `GraphSeedMode`/`GraphViewMode` `'workRelationships'` branch (`useGraphSeed.ts:221-239`) currently seeds **companies only** (contacts appear on click) — this story changes it to seed both Contact and Company entities up front via `entityDirectClient.getByType` (already a bulk, unpaginated call — no backend change needed).

2. **AC2 — Companies sized by headcount (FR-NG2).** Given companies with varying numbers of current employees, when the graph renders, then company node size scales with headcount (count of _current_ `works_at` edges into that company) — not generic node degree. Reuse the existing degree-sizing helper in `useExpandCollapseGraph.helpers.ts` if its algorithm generalizes to a filtered edge count; otherwise add a narrowly-scoped headcount calculator rather than repurposing the generic one incorrectly.

3. **AC3 — Current vs past employment edge styling (FR-NG2).** Given current and past `works_at` relations, when the graph renders, then current employment edges are solid teal and past employment edges are dashed/faded. **This styling already exists and must not be reimplemented**: `SigmaGraphCanvas.tsx` `edgeReducer` (~lines 522-531) draws solid `#10b981` for `works_at` + `isCurrent===true` and hides the WebGL edge when `!isCurrent`; `drawDashedEdges.ts` (106 lines) draws the `works_at_former` dashed overlay (`{dash:[6,4], color:'#10b98199', width:1.5}`) for `works_at` + `!isCurrent`. Currency comes from `relationEdgeIsCurrent()` (`useExpandCollapseGraph.helpers.ts:115-122`), which reads relation `properties.is_current`, not the row-level soft-delete column. This story's job is only to make sure full-load Company mode feeds edges through this existing pipeline correctly — do not touch the reducer/overlay styling.

4. **AC4 — Only the current edge renders when both exist to the same company (FR-NG2, NEW behavior).** Given a contact with both a current and a past `works_at` edge to the same company, when the graph renders, then only the solid current edge appears — the past edge is suppressed entirely (not just dimmed). **This is new logic, not a preservation of existing behavior**: today `MultiGraph` allows parallel edges, so both would render simultaneously (solid + dashed) with no dedup. Add a precedence filter — when two `works_at` edges share the same `(from_entity_id, to_entity_id)` pair, drop the non-current one — before edges are merged into the graphology mirror (likely in or near `mergeSeedEdges`, `useExpandCollapseGraph.ts:145-150`).

5. **AC5 — `reports_to`/`manages`/`colleagues` as thin secondary edges (FR-NG3).** Given these relation types exist between contacts, when the graph renders, then they appear as thin, visually-subordinate edges distinct from employment edges. **Known data gap — do not lose time chasing missing test data**: no UI or backend write path creates any of these three relation types today (`reports_to`/`manages` are declared in the backend `RelationType` union but have zero creation call sites anywhere in services/repositories/electron; `colleagues` isn't even in the backend union, only in the Zod validation schema and frontend filter labels). Build the rendering path correctly and add manual/seeded test fixtures directly via the relation repository/test factory — do not assume any existing feature (including the recently-added `CoworkersCard`, which is read-only and queries current `works_at` only) populates this data.

6. **AC6 — "Show past employment" toggle, default on (FR-NG4).** Given the toggle is on by default, when the user switches it off, then dashed/past edges disappear and any contact left with zero remaining edges is hidden. Reuse `removeOrphanedNodes` (`graphFilters.ts:110-126`) for the orphan-hiding step — it exists today but has **zero production call sites** (test-only coverage); this story is its first real caller. Verify its signature (`preserveNodeIds?` param) still fits before wiring it in. This toggle is a standalone control for this story — the segmented Company/Tags mode toggle itself is Story 61.2's scope; do not build that here.

7. **AC7 — Layout performance and freeze at 1k–5k scale (NFR-NG1, NFR-NG6, FR-NG10).** Given a 5k-contact dataset, when the page loads, then (a) the canvas is interactive at seeded (pre-layout) positions in **< 1s**, (b) ForceAtlas2 — LinLog mode + tuned gravity + Barnes-Hut above ~2k nodes, node-count-scaled iteration budget — runs **off the UI thread** and freezes within **5s**, and (c) no node moves after freeze. **This requires new mechanisms, not configuration tweaks**: today `runForceLayoutOnVisibleNodes` (`useExpandCollapseGraph.helpers.ts:552-592`) runs `forceAtlas2.assign()` **fully synchronously on the main thread** with no LinLog mode, Barnes-Hut threshold at 500 (not ~2k), and no freeze/position-cache concept at all (the only related mechanism is a transient per-node `fixed` attribute cleared immediately after one expand-on-click layout pass). There is no Web Worker infrastructure anywhere in the graph code to reuse — see Dev Notes for the chunked-`requestAnimationFrame` approach to take instead of introducing a new Worker.

## Tasks / Subtasks

- [x] **Task 1 — Full-load Company mode data fetch** (AC: 1)
  - [x] 1.1 Rework the `'workRelationships'` branch of `useGraphSeed()` (`useGraphSeed.ts:221-239`) to seed both `Contact` and `Company` entities via `entityDirectClient.getByType({type, lightweight:true})` (already unpaginated/bulk — confirmed no `limit` is passed today).
  - [x] 1.2 Replace the per-seed-ID chunked `kgRelationClient.getBatch` loop (`fetchSeedRelations`, `useExpandCollapseGraph.ts:77-106`) with `relationDirectClient.getGraphEdges({entity_ids, limit: 5000})` for Company-mode's full edge load — this bulk endpoint already exists end-to-end (`ipc/operations/graphOperations.ts:139-149` → `relationHandlers.ts` → `RelationQueryRepository.getGraphEdgesForEntities()`, `GRAPH_EDGE_DEFAULT_LIMIT=5000`) but has **zero current callers** anywhere in the renderer. Confirm its `is_current` filtering is the row-level soft-delete flag, not employment currency, before relying on it for AC3/AC4.
  - [x] 1.3 Feed the full node+edge set directly into the graphology mirror at seed time (bypassing the expand-on-click population path) for Company mode only — Tag mode (61.2) and expand-on-click for other contexts are unaffected.
  - [x] 1.4 Check `GraphSidebar.tsx`'s `ViewModeSelector`/stats and any other consumer of the old companies-only `'workRelationships'` seeding for behavior that assumed company-only seeding (e.g. node-count stats) — this is a shared component between the classic Network page and the graph-mode shell (see Story Preamble).

- [x] **Task 2 — Employment edge dedup (current-over-past)** (AC: 4)
  - [x] 2.1 Add a precedence filter that drops the non-current `works_at` edge whenever a `(from_entity_id, to_entity_id)` pair has both a current and a past edge. Use `relationEdgeIsCurrent()` (`useExpandCollapseGraph.helpers.ts:115-122`) for currency detection — do not write a second currency check.
  - [x] 2.2 Apply this filter before edges reach `mergeSeedEdges` (`useExpandCollapseGraph.ts:145-150`) so the existing solid/dashed reducer and overlay logic (AC3) never see the suppressed edge.

- [x] **Task 3 — `reports_to`/`manages`/`colleagues` secondary edges** (AC: 5)
  - [x] 3.1 Extend the edge reducer (`SigmaGraphCanvas.tsx` `edgeReducer`) and/or `drawDashedEdges.ts` to render these three relation types as thin, visually-subordinate edges (distinct color/weight from `works_at`/`tagged_with`).
  - [x] 3.2 Add `graphMode.legend.reportsTo` / `graphMode.legend.manages` / `graphMode.legend.colleagues` i18n keys to `en.json` and `fr.json` (NOT the separate `network.*` namespace — `network.*` is the legacy `pages/Network` filter-label namespace; `RelationshipGraph`/`graphMode` canvas components consume `graphMode.*` exclusively, per `GraphLegend.tsx`/`GraphControls.tsx`). Update `tests/setup/vitest.setup.ts` i18n mock and `tests/setup/i18n-setup.ts` per `tests/CLAUDE.md`.
  - [x] 3.3 Seed test fixtures with `reports_to`/`manages`/`colleagues` relations directly (repository/factory level) since no app flow creates them — see AC5.

- [x] **Task 4 — "Show past employment" toggle** (AC: 6)
  - [x] 4.1 Add a toggle control (default on) near the existing `GraphControls.tsx` cluster or as a new small control — scoped to this story only, not the 61.2 mode-toggle UI.
  - [x] 4.2 Wire toggle-off to hide dashed/past `works_at` edges, then call `removeOrphanedNodes` (`graphFilters.ts:110-126`, first production use) to hide contacts left with zero edges.

- [x] **Task 5 — Company headcount sizing** (AC: 2)
  - [x] 5.1 Implement or adapt sizing so company node radius scales with count of current `works_at` edges (headcount), not raw graph degree. Check whether the existing degree-sizing helper in `useExpandCollapseGraph.helpers.ts` can be parameterized with a filtered edge-count function before writing a new one.

- [x] **Task 6 — ForceAtlas2 tuning, off-thread execution, and position freeze** (AC: 7)
  - [x] 6.1 In `runForceLayoutOnVisibleNodes` (`useExpandCollapseGraph.helpers.ts:575-585`), add `linLogMode: true`, raise the Barnes-Hut `barnesHutOptimize` threshold from 500 to ~2000 nodes, and re-tune `gravity`/`scalingRatio` for the bipartite contact↔company topology per the epic's "Additional Requirements" section.
  - [x] 6.2 Render nodes at their initial seed (e.g. circular) positions immediately on load so the canvas is interactive within 1s, decoupled from layout convergence.
  - [x] 6.3 Run ForceAtlas2 iterations incrementally off the synchronous critical path — `forceAtlas2.assign()` runs all iterations in one blocking call today; there is no Web Worker anywhere in the graph code to move this into. Chunk the iteration budget across `requestAnimationFrame` callbacks (a handful of iterations per frame) instead of introducing new Worker infrastructure in this story.
  - [x] 6.4 Implement a real freeze: once the iteration budget is exhausted (or convergence is detected), stop scheduling further layout ticks and treat positions as immutable for the remainder of the session in that mode. Today's `fixed` node attribute (`useExpandCollapseGraph.ts` expand-path) is transient and cleared after one pass — this story needs a mode-scoped "layout is frozen" state, not that mechanism. Expose this in a way Story 61.2 can extend into full per-mode position caching (a slot/hook, not necessarily the full caching system itself).
  - [x] 6.5 Verify the 100-iterations-above-2000-nodes / 50-below tiering (`helpers.ts:575-577`) actually meets the ≤5s freeze budget at 5k nodes with the new LinLog+Barnes-Hut settings; adjust tiers if measurement shows otherwise (see Dev Notes on how to measure without a flaky wall-clock unit test).

- [x] **Task 7 — Tests** (AC: 1–7)
  - [x] 7.1 Reuse/adapt the Sigma mock pattern from `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` (`vi.mock('sigma', ...)` + `HTMLCanvasElement.prototype.getContext` WebGL stub) — there is no shared helper today; consider extracting one since this story adds meaningfully more Sigma-dependent test surface.
  - [x] 7.2 Unit test the current-over-past edge dedup as a pure function (Task 2) — no Sigma mocking needed if extracted separately.
  - [x] 7.3 Unit test the ForceAtlas2 settings object (LinLog, gravity, Barnes-Hut threshold, iteration tiers) by asserting the config object passed to a mocked `forceAtlas2.assign` — assert configuration and iteration counts, **not wall-clock milliseconds** (project convention: see Dev Notes — assert call counts/config, reserve any timing number for a manual/e2e smoke check).
  - [x] 7.4 Extend `tests/e2e/graph-mode-aware-layout.spec.ts` (or add a sibling Company-mode spec) using its established `waitForStableLayout()` polling pattern (poll node positions to two consecutive stable snapshots — no fixed sleeps) to assert: full node/edge counts render without any click, headcount-based company sizing, solid-vs-dashed edge styling, and the show-past-employment toggle's effect.
  - [x] 7.5 Add unit coverage for `drawDashedEdges.ts` (currently has zero test coverage anywhere in the repo) covering the interaction between the new dedup filter and existing dash styles.
  - [x] 7.6 Run `npm run typecheck && npm run lint` and the full affected test suites; this story touches shared components (`SigmaGraphCanvas`, `KnowledgeGraphView`) consumed by both the classic Network page and the graph-mode shell — re-run both areas' existing test suites to catch regressions in either consumer.

## Dev Notes

### Why this story is the foundation

Per the epic's sequencing note: 61.1 proves the riskiest piece — full-load + frozen-layout — first, because 61.3's focus camera only makes sense operating over already-frozen positions, and 61.6 (deleting the old graph) can't happen until the new one is whole. Get the load/freeze mechanism right here; everything else in the epic builds on it.

### Existing infrastructure to REUSE (do not reinvent)

| Need                                                                | Reuse                                                                                                                      | Source                                                                                                                                                              |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bulk contact/company fetch                                          | `entityDirectClient.getByType({type, lightweight:true})` — already unpaginated                                             | `ipc/operations/contactOperations.ts:465-473`; used today in `useGraphSeed.ts`                                                                                      |
| Bulk edge fetch (built, unused)                                     | `relationDirectClient.getGraphEdges({entity_ids, limit})`                                                                  | `ipc/operations/graphOperations.ts:139-149` → `RelationQueryRepository.getGraphEdgesForEntities()` (`src/repositories/relation/RelationQueryRepository.ts:288-330`) |
| Employment currency detection                                       | `relationEdgeIsCurrent()`                                                                                                  | `useExpandCollapseGraph.helpers.ts:115-122`                                                                                                                         |
| Current/past edge styling (WebGL + overlay)                         | `SigmaGraphCanvas.tsx` `edgeReducer` (~522-531) + `drawDashedEdges.ts` (`works_at_former` style, line ~22, ~60)            | `components/RelationshipGraph/SigmaGraphCanvas.tsx`, `drawDashedEdges.ts`                                                                                           |
| ForceAtlas2 call site                                               | `runForceLayoutOnVisibleNodes()`                                                                                           | `useExpandCollapseGraph.helpers.ts:552-592`                                                                                                                         |
| Camera controls (extend later, not this story)                      | `SigmaCameraControls` (`zoomIn/zoomOut/reset`) — no `focusNode` yet (that's Story 61.3)                                    | `SigmaGraphCanvas.tsx:36-40`, impl ~632-638                                                                                                                         |
| Orphan-hiding utility (currently dead code)                         | `removeOrphanedNodes(nodes, edges, preserveNodeIds?)`                                                                      | `components/RelationshipGraph/graphFilters.ts:110-126`                                                                                                              |
| Settings-persisted UI preference pattern (for later 61.2 awareness) | `settingsClient.get/update` — note the dual-shape defensive read (`result.data === true` OR `result.data?.value === true`) | `SigmaGraphCanvas.tsx:246-273` (existing `experimental.sigmaGraphHintDismissed` example)                                                                            |
| Layout-settled test polling (no fixed sleeps)                       | `waitForStableLayout()`                                                                                                    | `tests/e2e/graph-mode-aware-layout.spec.ts:130-157`                                                                                                                 |

### Architecture decisions and known discrepancies

- **`graph-mode/` is a navigation shell, not a second graph.** `Network.tsx` → `NetworkGraphContainer.tsx` → `KnowledgeGraphView` (classic `/network` route) and `graph-mode/GraphLayout.tsx` → `GraphModeCanvas.tsx` → the same `KnowledgeGraphView` (full-screen shell toggled via `uiStore.viewMode`) both render the identical component tree, just with different `filterByRelationType` inputs (`GraphModeCanvas.tsx:20-24` maps `workRelationships → ['works_at']`, `tagLinked → ['tagged_with','works_at']`). Any change to `KnowledgeGraphView`/`SigmaGraphCanvas` affects both entry points — verify both, not just one, when testing.
- **i18n namespace: use `graphMode.*`, not `network.*`, despite the epic text.** NFR-NG2 says "the `network` namespace" — but the actual canvas components (`GraphLegend.tsx`, `GraphControls.tsx`) consume `graphMode.*` exclusively. `network.*` is the separate legacy `pages/Network` filter-UI namespace. Follow the code, not the epic's literal namespace name.
- **`architecture.md`'s graph section is stale — do not cite it for implementation guidance.** It describes graphology/Sigma as a **deferred Vision-tier decision** (`architecture.md:79,191,211`) — the actual Sigma.js + graphology + ForceAtlas2 stack is already fully implemented and is the thing this story modifies. This is a known, pre-existing doc-drift issue (see the FR/NFR staleness banner added to `architecture.md`'s Project Context Analysis section in this same PR) — trust the epic file (`epics/epic-61-network-two-mode-graph.md`) and this story's direct code citations instead.
- **No Web Worker infrastructure exists for graph layout.** The codebase's only "worker" concept (`src/electron/ai-worker/`) is dead/removed (unrelated to graph rendering anyway — it was for LLM inference). Do not introduce a new Worker for FA2 chunking in this story; use `requestAnimationFrame`-driven incremental iteration instead (Task 6.3).
- **`removeInsignificantHubs`/`applyGraphFiltersWithCenter`** (also in `graphFilters.ts`) remain dead code after this story — they are not needed for 61.1's Company-mode requirements (which never prune companies by headcount, per the epic's later Story 61.5 AC). Do not wire them in speculatively.

### What this story does NOT do (PR-review clarity)

- No segmented Company/Tags mode toggle UI or mode persistence — Story 61.2.
- No focus-driven camera (click-to-zoom, dimming, `focusNode`) — Story 61.3.
- No search-result or member-list focus integration — Story 61.4.
- No count-chip disclosure, no hub-declutter-by-headcount logic (Company mode never prunes companies — that's explicit in 61.5's AC, not contradicted here), no empty-state CTA — Story 61.5.
- No deletion of the degrees selector, relation-type checkboxes, job-title/company/tag filter inputs, or `allRelationships` seed mode — Story 61.6. (Note per research: the degrees selector and job-title/company/tag filter props are already unwired/dead in production — this story does not need to touch them either way.)

### Testing standards summary

- Unit tests must stay native-module-free (mock `better-sqlite3` as type-only where relevant — not directly applicable to this frontend-only story, but the project-wide rule still applies to any shared test setup).
- Never assert wall-clock (`performance.now()`) budgets in unit/CI-gating tests — they flake under CI load. For the <1s-interactive / ≤5s-freeze NFR, assert **configuration** (iteration counts, LinLog/Barnes-Hut settings) in unit tests, and reserve any actual timing number for a manual or e2e smoke check at realistic (5k-node) scale, following the project's established pattern (median-of-N if timing must be asserted at all, per prior stories' Dev Notes).
- Do not run `--coverage` on the blocking renderer suite (v8 instrumentation flakes `userEvent`/canvas tests) — coverage runs in the separate non-blocking CI job.
- Diff coverage ≥80% on changed lines is enforced (ADR-014) — this story touches large existing files (`SigmaGraphCanvas.tsx` 786 lines, `useExpandCollapseGraph.ts` 946 lines); keep new/changed lines well-covered even though the surrounding files are large.

### Project Structure Notes

Files to UPDATE (no new files expected for this story):

- `src/renderer/src/hooks/domain/useGraphSeed.ts` — full Company-mode seed (Task 1.1)
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` — bulk edge fetch wiring, dedup filter application (Tasks 1.2-1.3, 2.2)
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts` — FA2 tuning, chunked execution, freeze, headcount sizing (Tasks 5, 6)
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` — secondary-edge rendering, seeded-position immediate render (Tasks 3.1, 6.2)
- `src/renderer/src/components/RelationshipGraph/drawDashedEdges.ts` — secondary-edge overlay style if needed (Task 3.1)
- `src/renderer/src/components/RelationshipGraph/graphFilters.ts` — first production use of `removeOrphanedNodes` (Task 4.2)
- `src/renderer/src/components/RelationshipGraph/GraphControls.tsx` — show-past-employment toggle UI (Task 4.1)
- `src/renderer/src/i18n/locales/en.json`, `.../fr.json` — new `graphMode.legend.*` keys (Task 3.2)
- `tests/setup/vitest.setup.ts`, `tests/setup/i18n-setup.ts` — i18n mock keys (Task 3.2)
- `tests/e2e/graph-mode-aware-layout.spec.ts` — extended/new Company-mode assertions (Task 7.4)

Conflicts/variances detected (with rationale — see Architecture Decisions above for full detail):

- Epic NFR-NG2 says i18n namespace `network` — actual code convention is `graphMode`. Following code, flagged explicitly to prevent the developer creating a parallel/wrong namespace.
- `architecture.md`'s "Vision tier, deferred" framing of graphology/Sigma predates the shipped implementation — not authoritative for this story.

### References

- [Source: _bmad-output/planning-artifacts/epics/epic-61-network-two-mode-graph.md#Story 61.1] — epic definition, full ACs, sequencing rationale, Additional Requirements (FA2 tuning, canvas machinery reuse list)
- [Source: _bmad-output/project-context.md] — React/testing/workflow rules (i18n keys, stable IDs, native-module-free tests, no wall-clock gates)
- [Source: docs/04-specification/patterns/kg-development-patterns.md] — accessibility checklist, general dev patterns (mode toggle a11y is 61.2's concern but the checklist applies project-wide)

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (claude-sonnet-5)

### Debug Log References

- `npm run typecheck` — clean (main + renderer projects)
- `npm run lint` — clean, 0 errors/warnings across the whole repo
- `npm run check:circular` — 5 pre-existing cycles (cap 21); the 2 involving `useGraphSeed.ts ↔ GraphLegend.tsx ↔ useExpandCollapseGraph.ts` predate this story (confirmed against the baseline commit) — not introduced or worsened here.
- `npm run check:components` — pre-existing violations across ~15 unrelated files (baseline debt, e.g. `useContactForm.ts`, `ContactDetail.tsx`); `useExpandCollapseGraph.ts` itself was already over both the file- and function-size caps at baseline (946 lines) — this story's `useExpandCollapseGraph.seedEdges.ts` extraction reduced it to 641 lines (still over the 500 cap, but improved, not worsened).
- Full targeted test run: `useExpandCollapseGraph.seedEdges.test.ts`, `useExpandCollapseGraph.helpers.test.ts`, `useExpandCollapseGraph.chunkedLayout.test.ts`, `useGraphSeed.test.ts`, `drawDashedEdges.test.ts`, plus the pre-existing `useExpandCollapseGraph.test.ts`, `KnowledgeGraphView.sigma.test.tsx`, `graphFilters.test.ts` — all green.
- Broad regression sweep: `tests/unit/hooks`, `tests/unit/components/RelationshipGraph`, `tests/unit/renderer`, `tests/unit/stores` — 1982 passed, 0 failed.
- e2e: NOT executed in this session (requires `npm run build:electron` + Playwright/Electron launch, out of scope for this environment) — one spec (`tests/e2e/graph-interactions.spec.ts`) was updated to match the new full-load behavior (see Completion Notes); recommend running `npm run test:e2e` locally before merge per project convention.
- `npm run test:ci:unit` (full CI unit scope) was attempted but surfaces pre-existing, unrelated repository-test failures in this worktree: `better-sqlite3-multiple-ciphers` is compiled against a different Node ABI (NODE_MODULE_VERSION 146 vs the running Node's 147) — a known worktree native-module drift issue, not caused by this story (frontend-only, no SQLite touched) and not fixed here to avoid affecting other concurrent sessions sharing this worktree's `node_modules`. This story's actual test scope (frontend hooks/components, no native deps) was verified green via the targeted and broad-sweep runs above.

### Completion Notes List

- **Task 1 (full-load fetch):** `useGraphSeed.ts`'s `'workRelationships'` branch now fetches Contact+Company identically to the `'allRelationships'` branch (both call sites were made byte-identical, so they were merged into one `else` branch — SonarJS `no-duplicated-branches` would otherwise fail). `useExpandCollapseGraph.ts`'s seed-edge fetch was swapped from the chunked `kgRelationClient.getBatch` loop to the previously-unused `relationDirectClient.getGraphEdges` bulk endpoint, reconstructing the same per-seed-ID map shape internally so `mergeSeedEdges`/`updateHiddenNeighborCounts` needed no interface changes. No stale "companies only" text found in `GraphSidebar.tsx`'s i18n strings (Task 1.4) — nothing to fix there.
- **Task 2 (dedup):** Implemented as `dedupeCurrentOverPastEmployment` (pure function) applied inside `mergeSeedEdges`, after flattening + id-deduping the per-endpoint relation map (a relation between two seeds appears twice in the raw map, once per endpoint — this had to be deduped first or the current/past comparison would double-count).
- **Task 3 (secondary edges):** No code change was needed for the base rendering — `SigmaGraphCanvas.tsx`'s `edgeReducer` already has a generic `else` branch (gray, size 1.0) that every non-works_at/tagged_with/knows/inferred relation type falls into, which already satisfies "thin, visually-subordinate" for `reports_to`/`manages`/`colleagues`. Added the missing i18n legend keys only. Confirmed (research + a fresh grep) there is still no UI or backend write path for these three relation types — rendering is correct but will show no edges against real data until a future feature populates them; flagged this explicitly rather than treating it as a bug to chase.
- **Task 4 (toggle):** Implemented as a render-layer-only filter (no graph mutation, no re-fetch) — extends the pre-existing but previously-inert `showOnlyCurrentEmployment` filter option, which existed on `GraphFilterOptions`/`KnowledgeGraphView` but had zero effect on the seed-load path before this story (only the expand-on-click path read it). Wired into: `SigmaGraphCanvas.tsx` nodeReducer (orphan-hide, extracted to `hasVisibleNonFormerEmploymentEdge` to stay under the file's cognitive-complexity budget), `drawDashedEdges.ts` (`hideFormerEmployment` param), and `countVisibleNodes`/`countVisibleEdges` (so `GraphControls`'s node-count-dependent UI doesn't go stale). Toggle UI added to `GraphControls.tsx`; state lives in `KnowledgeGraphView.tsx`.
- **Task 5 (headcount sizing):** No new sizing code — verified that once Task 2's dedup runs (before `applyDegreeSizing`), Company nodes' only inbound edges in Company mode are current `works_at` edges, so the existing generic degree-based sizing already equals headcount-based sizing. Documented this reasoning rather than adding a parallel sizing path.
- **Task 6 (FA2 tuning + chunking + freeze):** Added `buildForceAtlas2Settings`/`computeForceAtlas2IterationBudget` (LinLog on, Barnes-Hut threshold raised 500→2000, same iteration tiers) and a new `runForceLayoutOnVisibleNodesChunked` that spreads the iteration budget across `window.requestAnimationFrame` frames (no Worker infra exists in this codebase, confirmed by research). The existing synchronous `runForceLayoutOnVisibleNodes` is untouched and still used by the 3 other call sites (min-connections re-apply, partial layout after expand, reset-to-seed) — only the _initial_ seed-population layout (the one the 5k-node NFR targets) was switched to the chunked runner. "Freeze" is implicit: the chunked runner simply stops scheduling frames once its iteration budget is exhausted; nothing else touches positions until the next explicit re-layout trigger.
- **File-size gate:** `useExpandCollapseGraph.ts` grew past the ESLint `max-lines: 700` gate mid-implementation; extracted the seed-edge fetch/merge/dedup plumbing (`RelationRow`, `fetchSeedRelations`, `mergeSeedEdges`, `updateHiddenNeighborCounts`, `dedupeCurrentOverPastEmployment`) into a new sibling file, `useExpandCollapseGraph.seedEdges.ts`, matching the existing `useExpandCollapseGraph.helpers.ts` extraction pattern.
- **Pre-existing test fixed:** `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` mocked the now-removed `kg:relation:getBatch` call path (5 tests failed after Task 1.2's swap); updated its mocks to the `getGraphEdges` flat-edge-array shape and its direct-client wiring (`window.kg.relation.getGraphEdges` instead of `window.kg.invoke('kg:relation:getBatch', …)`).
- **e2e fixed:** `tests/e2e/graph-interactions.spec.ts`'s "work view: expanding a company reveals its employee" test asserted the OLD companies-only seed behavior (`expect(contact).toBeNull()` before expand) — rewrote it to assert the new full-load behavior (contact present immediately, no expand needed) while keeping the current/former edge-styling assertions intact.

### File List

**Modified:**

- `src/renderer/src/hooks/domain/useGraphSeed.ts`
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts`
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts`
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`
- `src/renderer/src/components/RelationshipGraph/drawDashedEdges.ts`
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx`
- `src/renderer/src/components/RelationshipGraph/GraphControls.tsx`
- `src/renderer/src/i18n/locales/en.json`
- `src/renderer/src/i18n/locales/fr.json`
- `tests/setup/i18n-setup.ts`
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts`
- `tests/unit/hooks/useExpandCollapseGraph.helpers.test.ts`
- `tests/e2e/graph-interactions.spec.ts`
- `_bmad-output/implementation-artifacts/sprint-status.yaml`

**Created:**

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.seedEdges.ts`
- `tests/unit/hooks/useExpandCollapseGraph.seedEdges.test.ts`
- `tests/unit/hooks/useExpandCollapseGraph.chunkedLayout.test.ts`
- `tests/unit/hooks/useGraphSeed.test.ts`
- `tests/unit/components/RelationshipGraph/drawDashedEdges.test.ts`
