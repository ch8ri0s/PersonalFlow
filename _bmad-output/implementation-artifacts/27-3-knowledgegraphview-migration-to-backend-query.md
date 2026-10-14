# Story 27.3: KnowledgeGraphView Migration to Backend Query

Status: backlog <!-- DROPPED 2026-07-06 with Epic 27 (conflicts with the Epic 30 Sigma.js migration); see sprint-status.yaml -->

## Story

As a **user viewing the network graph**,
I want the graph view to use the new `kg:graph:visualize` backend endpoint instead of 4 parallel IPC calls plus client-side filtering,
so that loading is faster, the component code is simpler, and future frontend work doesn't have to re-implement graph filtering logic.

**Epic context:** Story 27.1 instrumented the baseline. Story 27.2 built the backend endpoint. Story 27.3 is the consumer migration — rewrite `KnowledgeGraphView.fetchShowAllGraphData` to call `window.kg.graph.visualize()` and delete the client-side logic that moved server-side. Story 27.4 does the same for entity-centered mode.

**⚠️ Critical Epic 30 collision:** `KnowledgeGraphView.tsx` is also being modified by Epic 30 (Sigma.js migration) stories 30.1–30.5 on branch `feature/epic30-interactive-graph`. Both epics touch the same file. Merge order matters. See the "Epic 30 coordination" section in Dev Notes for the full plan.

**Audience:** User-visible via faster load time and cleaner code. Migration affects only the `showAll` mode; entity-centered mode is Story 27.4.

## Acceptance Criteria

1. **`fetchShowAllGraphData` replaced**: the 4-call IPC chain (`kg.entity.getByType` × 3 + `kg:relation:query`) is replaced by a single `window.kg.graph.visualize({ mode: 'showAll', entityTypes, relationTypes, filters, limit })` call.
2. **Client-side synthetic tag creation removed**: the code that generates synthetic Tag nodes from contacts' tag properties is deleted. If Story 27.2 ported this logic server-side (Task 5 of 27.2), the backend now does it and the client just consumes the result. If Story 27.2 skipped it (the logic didn't exist client-side), this AC is a no-op — document in PR description.
3. **Client-side `applyGraphFilters` replaced by server-side filter params**: the existing filter controls in `GraphControls` UI (filter by relation type, by job title, by tags, by employment status) now pass their state to the `visualize()` call as `request.filters` instead of filtering the results client-side.
4. **`removeInsignificantHubs` and `removeOrphanedNodes` removed from client**: these helpers are now in the backend (Story 27.2 Task 6 and 7). The frontend code that called them is deleted.
5. **`fetchGraphData` LOC reduction > 50%**: the function's line count drops by at least half. Current size: ~200+ lines (lines 40–~240 in `KnowledgeGraphView.tsx`, based on `fetchShowAllGraphData` plus any associated helpers in the same file). Target: under 100 lines for the `showAll` branch.
6. **Existing graph filter UI controls continue to work**: `GraphControls` component (and whatever state it manages) passes filter state through to the backend unchanged from the user's perspective. Clicking "Filter by job title: Engineer" produces the same visible graph before and after this story.
7. **Existing component tests pass** with minimal modification. Tests that mock the old IPC calls (`kg:entity:getByType`, `kg:relation:query`) must be updated to mock `kg:graph:visualize` instead — this is a legitimate test update because the code-under-test changed, not a hack to force passing tests.
8. **Entity-centered mode is untouched**: Story 27.3 only rewrites the `showAll` branch. The code path for `entityId`-provided mode continues to use its existing implementation until Story 27.4 migrates it. **Do not accidentally break entity-centered mode** by sharing logic between the two branches.
9. **Response shape mapping**: the backend returns the renderer-agnostic `GraphNode` / `GraphEdge` shape from Story 27.2. The frontend maps this to whichever renderer shape is currently in use (React Flow's `{ data, position, ... }` or Sigma.js's graphology attributes). The mapping lives in the frontend, not the backend.
10. **No regression in Phase 1/2/3 baseline measurements from Story 27.1**: after this story ships, running Story 27.1's instrumentation against the migrated component must show Phase 1 (IPC) and Phase 2 (transform) **both reduced** compared to the baseline captured in 27.1. If either phase gets slower, the migration is suspect — investigate before merging.

## Tasks / Subtasks

- [ ] **Task 1: Read the current state of `fetchShowAllGraphData`** (AC: 1, 8)
  - [ ] 1.1: Read `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` end-to-end. Identify the `showAll` branch vs the `entityCentered` branch. The two branches likely differ on the presence of an `entityId` prop
  - [ ] 1.2: Map out the current `fetchShowAllGraphData` logic: IPC calls (lines ~49–54), entity annotation (lines ~63–70), relation filtering + connected-contact tracking (lines ~76–94), contact capping (lines ~96+), synthetic tag creation (if present), hub/orphan removal (if present inline or via `graphFilters.ts`)
  - [ ] 1.3: Note which filter state lives in component state vs `useUIStore` vs props. The migration must thread this state into the `visualize()` call
  - [ ] 1.4: Verify the current LOC of `fetchShowAllGraphData` (plus any helpers in the same file that are exclusive to it) for the AC 5 >50% reduction target
- [ ] **Task 2: Rewrite `fetchShowAllGraphData` to call `window.kg.graph.visualize`** (AC: 1, 3, 6, 9)
  - [ ] 2.1: Replace the `Promise.all([kg.entity.getByType × 3, kg.invoke('kg:relation:query')])` block with a single `const result = await window.kg.graph.visualize({ mode: 'showAll', entityTypes: ['Contact', 'Company', 'Tag'], relationTypes: filterState.relationTypes, filters: { jobTitles: filterState.jobTitles, tags: filterState.tags, employmentStatus: filterState.employmentOnly ? 'current' : 'all' }, limit: MAX_GRAPH_CONTACTS })`
  - [ ] 2.2: Handle the response: `const { nodes, edges, metadata } = result.data` (assuming the `ServiceResult` wrapper convention from other handlers)
  - [ ] 2.3: Map the backend's `GraphNode` shape to the renderer's expected shape. If the current renderer is React Flow, this means mapping `{ id, type, label, metadata }` to React Flow's `{ id, data: { label, ... }, type: 'contactNode' | 'companyNode' | 'tagNode', position: { x: 0, y: 0 } }`. If the renderer is Sigma.js (Epic 30 merged), map to graphology attributes. The mapping code is ~20–30 lines and lives in a new helper `mapBackendGraphToRendererGraph` in the same file
  - [ ] 2.4: Delete the entity annotation block (`_graphType` additions) — the backend already provides `type` directly
  - [ ] 2.5: Delete the entity map construction and relation endpoint filtering — the backend already excludes dangling edges
  - [ ] 2.6: Delete the contact capping logic — the backend honors the `limit` parameter
  - [ ] 2.7: Return the mapped `{ nodes, edges }` from `fetchShowAllGraphData`
- [ ] **Task 3: Delete client-side synthetic tag creation** (AC: 2)
  - [ ] 3.1: Grep `KnowledgeGraphView.tsx`, `graphFilters.ts`, `knowledgeGraphHelpers.tsx` for "synthetic" or `_synthetic` to locate the existing code
  - [ ] 3.2: If found: delete the synthetic tag construction code from the client. The backend (Story 27.2 Task 5) now produces synthetic tag nodes in the response
  - [ ] 3.3: If NOT found: document in PR description "No client-side synthetic tag code existed; AC 2 was a no-op"
  - [ ] 3.4: Verify by re-running the graph view after the change — contacts with tag references should still show tag nodes in the graph
- [ ] **Task 4: Replace `applyGraphFilters` with backend filter params** (AC: 3, 6)
  - [ ] 4.1: Read `src/renderer/src/components/RelationshipGraph/graphFilters.ts` to understand what `applyGraphFilters` does. Typical behavior: takes `{ nodes, edges }` plus filter state and returns a filtered `{ nodes, edges }`
  - [ ] 4.2: Identify every call site of `applyGraphFilters` (likely in `KnowledgeGraphView.tsx`, possibly in other components that share the filter model)
  - [ ] 4.3: Replace each call site with state passed to the `visualize()` call. The filter state object (whichever store or props hold it) becomes the source of truth and is serialized into `request.filters` on every fetch
  - [ ] 4.4: If the filter state changes (user toggles a checkbox), trigger a re-fetch of the graph via the existing `useEffect` dependency array. Do NOT filter the cached result client-side — re-fetch with new params. This is the whole point of moving filters server-side
  - [ ] 4.5: Delete `applyGraphFilters` from `graphFilters.ts` if it has no remaining callers after this story. If other components still use it (e.g., `GraphLegend`, `GraphStatsPanel`), leave it alone and just update `KnowledgeGraphView` — flag the other callers as follow-up in the PR description
- [ ] **Task 5: Delete `removeInsignificantHubs` and `removeOrphanedNodes` from client** (AC: 4)
  - [ ] 5.1: Find the existing implementations — likely in `graphFilters.ts` or inline in `KnowledgeGraphView.tsx`
  - [ ] 5.2: Delete the client-side implementations. The backend (Story 27.2 Tasks 6 and 7) now does this
  - [ ] 5.3: Delete any call sites that ran the client-side helpers on the response
  - [ ] 5.4: If other files still import these helpers (tests, other components), either update them to not need the helpers, or leave the helpers in place and add a deprecation comment. Flag remaining callers in the PR description
- [ ] **Task 6: Update `GraphControls` filter state wiring** (AC: 3, 6)
  - [ ] 6.1: The existing `GraphControls` component manages filter state. Locate it (`src/renderer/src/components/RelationshipGraph/GraphControls.tsx`) and check how state flows
  - [ ] 6.2: Ensure every filter the UI exposes is represented in the `visualize()` request: `relationTypes`, `jobTitles`, `tags`, `employmentStatus`. If `GraphControls` has a filter that Story 27.2's Zod schema doesn't cover, either extend Story 27.2's schema (small backend PR) or drop the filter UI for now. Do NOT silently drop filter effects
  - [ ] 6.3: Filter state changes must trigger a re-fetch. Wire the state to the `useEffect` dependency array that calls `fetchShowAllGraphData`. Debounce if necessary (if users toggle many filters in quick succession) — 300ms debounce is typical
- [ ] **Task 7: LOC reduction verification** (AC: 5)
  - [ ] 7.1: After all deletions, run `wc -l src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` and note the new size
  - [ ] 7.2: Specifically count the LOC of the `fetchShowAllGraphData` function (from its `async function` declaration to its closing `}`)
  - [ ] 7.3: Assert: the new `fetchShowAllGraphData` is <50% of its original size. Original is ~200 lines per the epic spec; target is <100 lines
  - [ ] 7.4: If the function is still >100 lines, identify what can be further delegated to the backend. Common culprits: leftover transformation logic, dead code that wasn't obvious, helper functions that could be inlined. Don't pad the function with comments to artificially shrink it — deletions must be real
- [ ] **Task 8: Update component tests** (AC: 7)
  - [ ] 8.1: Find the existing `KnowledgeGraphView.test.tsx` file (probably under `tests/unit/renderer/` or `src/renderer/src/components/RelationshipGraph/__tests__/`)
  - [ ] 8.2: Identify tests that mock `kg.entity.getByType` or `kg:relation:query`. These need to mock `kg.graph.visualize` instead
  - [ ] 8.3: The mock should return a valid `VisualizationResponse` (from Story 27.2's types): `{ nodes: [...], edges: [...], metadata: { totalEntities: N, cappedAt: null, durationMs: 10 } }`
  - [ ] 8.4: If a test specifically verifies that `fetchShowAllGraphData` makes 4 parallel IPC calls — delete that test. It's no longer testing the right behavior
  - [ ] 8.5: If a test verifies visual output (nodes and edges rendered correctly), update the mock to return the new response shape and verify the rendered output matches
  - [ ] 8.6: Add a new test: `it('passes filter state to the backend visualize call')` — renders with a specific filter state, verifies the mock was called with matching `request.filters`
- [ ] **Task 9: Manual verification against Story 27.1 baseline** (AC: 10)
  - [ ] 9.1: Story 27.1's instrumentation is still in place (Phase 1, 2, 3 timings). Re-run the baseline capture protocol from Story 27.1 Task 7: open the graph view on the medium DB (dev DB ~16K entities), capture the three phase timings from the dev console
  - [ ] 9.2: Compare to the Story 27.1 baseline captured in `.scratch/graph-perf-baseline.md`:
    - **Phase 1 (IPC):** must be smaller (one call vs four). Target: ≥50% reduction
    - **Phase 2 (Transform):** must be much smaller (most of the work moved to backend). Target: ≥75% reduction
    - **Phase 3 (React render):** should be similar — render cost depends on node/edge count, not where the data came from. Slight reduction is OK; significant increase is a red flag
  - [ ] 9.3: Append the post-migration numbers to `.scratch/graph-perf-baseline.md` in a new "After Story 27.3" section
  - [ ] 9.4: If Phase 1 or Phase 2 got SLOWER, the migration introduced overhead. Likely causes: the new response shape is bigger than the old format, or the mapping from backend to renderer shape is expensive, or the backend is making unnecessary DB hits. Investigate before merging
- [ ] **Task 10: Typecheck, lint, full test suite** (AC: 7)
  - [ ] 10.1: `npm run typecheck` — zero errors
  - [ ] 10.2: `npm run lint -- --max-warnings=0` — zero warnings
  - [ ] 10.3: `npm run test:unit` — all pass (with the Task 8 test updates)
  - [ ] 10.4: `npm run test:integration` — all pass. Story 27.2's integration tests for the `kg:graph:visualize` endpoint must already be green from that story's work
  - [ ] 10.5: `npm run dev`, manually open the knowledge graph view in `showAll` mode. Interact with every filter in `GraphControls`. Verify the graph updates correctly. Compare visually to the same interactions in a pre-27.3 build (or from screenshots/video notes)

## Dev Notes

### Epic 30 coordination (critical)

`KnowledgeGraphView.tsx` is modified by both Epic 27 (Story 27.3 — this one) and Epic 30 (Stories 30.1–30.5 on `feature/epic30-interactive-graph`). Merge conflicts are likely.

**What Epic 30 changes:** the **rendering layer**. Epic 30 Story 30.1 introduces `experimental.sigmaGraph` feature flag and `SigmaGraphCanvas`. The conditional rendering of `ReactFlowGraph` vs `SigmaGraphCanvas` lives inside `KnowledgeGraphView`. Epic 30 Stories 30.2–30.5 refine the Sigma canvas, expand/collapse interactions, node polish, and filter-as-lens behavior.

**What Story 27.3 changes:** the **data pipeline**. This story replaces `fetchShowAllGraphData` with a single backend call and removes client-side filtering/capping/hub-removal logic. Rendering is unchanged.

**Merge order**:

1. **Preferred: Epic 30 merges first.** Sigma canvas is in place, feature flag works, but the data pipeline is still the old 4-call IPC. Story 27.3 then rewrites the data pipeline while the renderer is stable
2. **Acceptable: Story 27.3 merges first.** The data pipeline is single-call but the renderer is still React Flow. When Epic 30 merges, it touches the renderer conditional, not the data pipeline, so conflicts are limited to imports and JSX
3. **Problematic: parallel unmerged.** Both branches touch `KnowledgeGraphView.tsx` — expect conflicts in the `useEffect` that triggers fetching, the state management for filter controls, and possibly the `fetchShowAllGraphData` function itself if Epic 30 refactored it. Resolve by rebasing whichever is second onto whichever merged first

**What Story 27.3 must NOT do:**

- Don't touch `SigmaGraphCanvas` or any Epic 30-specific files
- Don't alter the `experimental.sigmaGraph` feature flag behavior
- Don't rename or restructure the renderer conditional if it exists in the current file — leave the renderer switch untouched, only modify the data fetching
- Don't assume the renderer is React Flow. The feature flag may be enabled in dev. Write the response mapping (Task 2.3) to work regardless of which renderer is mounted — ideally via a helper that inspects the flag or accepts the shape and maps generically

**If the `feature/epic30-interactive-graph` branch has already landed when this story is implemented**, read `_bmad-output/implementation-artifacts/30-1-sigma-foundation-feature-flag-poc.md`, `30-2-*.md`, `30-3-*.md`, `30-5-*.md` before writing code. The Sigma-specific hooks (`useGraphSeed`, `useNeighborCount`) may consume the old IPC calls too — if so, Story 27.3's scope expands to migrate those hooks as well. Flag this in the PR description and potentially split into a follow-up story.

### LOC reduction is a real target, not a vanity metric

The AC 5 target (>50% reduction) is not arbitrary. `fetchShowAllGraphData` currently does work that the backend is strictly better at: database queries, filtering, capping, deduplication, hub analysis. Moving these server-side:

- Reduces client bundle size
- Removes client-server round-trip redundancy
- Centralizes the filter logic for reuse by future consumers (MCP server, AI chat, etc.)
- Simplifies future refactors

If the LOC reduction is less than 50%, something's wrong. Either:

- Story 27.2's backend endpoint didn't absorb enough logic (revisit 27.2)
- The frontend is re-doing work the backend already did (delete the dead code)
- The response mapping (Task 2.3) is bigger than expected (simplify the mapping)

### Entity-centered mode is Story 27.4's job

`KnowledgeGraphView` has two code paths: `showAll` (no `entityId` prop) and `entityCentered` (with `entityId`). Story 27.3 only migrates `showAll`. Entity-centered keeps using its existing implementation until Story 27.4. This means the file may temporarily have a hybrid state: `showAll` calls `kg:graph:visualize`, `entityCentered` still calls the old IPC. That's fine and expected.

**Do not share code between the two branches during the transition.** If you find yourself extracting a helper that both branches use, STOP — that helper should come in Story 27.4 when both branches converge on the new endpoint. Sharing prematurely couples the stories and makes 27.4's work harder.

### Source tree components to touch

**Modify:**

- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` — rewrite `fetchShowAllGraphData`, delete client-side filter/cap/hub/orphan logic, update the `useEffect` that fetches data
- `src/renderer/src/components/RelationshipGraph/graphFilters.ts` — delete `applyGraphFilters`, `removeInsignificantHubs`, `removeOrphanedNodes` if no other consumers remain; otherwise leave with deprecation comments
- The test file for `KnowledgeGraphView` (find it, likely `__tests__/` sibling or `tests/unit/renderer/`) — update mocks from old IPC calls to `kg:graph:visualize`
- `.scratch/graph-perf-baseline.md` (from Story 27.1) — append post-migration numbers

**Read only:**

- `src/renderer/src/components/RelationshipGraph/GraphControls.tsx` — understand filter state flow
- `src/renderer/src/components/RelationshipGraph/knowledgeGraphHelpers.tsx` — synthetic tag logic if present
- `src/main/preload.ts` — confirm `window.kg.graph.visualize` is exposed (Story 27.2 Task 8.6)
- `_bmad-output/implementation-artifacts/27-2-backend-graph-query-endpoint.md` — know the request/response shapes
- `_bmad-output/implementation-artifacts/30-1-sigma-foundation-feature-flag-poc.md` + siblings — know what Epic 30 is doing if the branches are being merged in parallel

**Must NOT touch:**

- `ReactFlowGraph.tsx` or `SigmaGraphCanvas.tsx` — renderer-specific, Epic 30's territory
- Any Epic 30 files under `src/renderer/src/components/RelationshipGraph/sigma/` (if that directory exists)
- `GraphVisualizationService` or the `kg:graph:visualize` handler — Story 27.2's territory. If Story 27.3 discovers a missing filter or wrong shape, fix it in 27.2 (small PR), don't hack around it in the frontend

### Architecture constraints

- **Non-breaking for entity-centered mode.** The two code paths are independent until Story 27.4 converges them. Don't share code prematurely
- **Filter state flows from UI → request, not request → UI.** The filter controls produce state; that state becomes `request.filters`. The backend doesn't push filter defaults back to the client — that would create a round-trip loop
- **Renderer-agnostic mapping.** Task 2.3's mapping function takes the backend shape and produces whatever the renderer needs. If the renderer is swapped (Epic 30), only this mapping changes, not the fetch logic
- **No client-side caching of the response.** Re-fetch on every filter change. Caching would require invalidation logic that's not worth the complexity for graph views at this scale

### Previous story intelligence

- **Story 27.1** added phase instrumentation. The instrumentation stays in place — this story uses it to verify the migration actually improved performance (Task 9)
- **Story 27.2** built the backend endpoint. The request/response shapes are defined there. Match them exactly
- **Epic 25's `GraphRecipes`** is what the backend uses internally. The frontend doesn't need to know — it just calls `window.kg.graph.visualize()`
- **Epic 26's `InMemoryGraphIndex`** accelerates the backend. Again, frontend doesn't know
- **Epic 30's Sigma migration** is the rendering layer. Frontend renderer is conditional; data pipeline is unified
- **i18n discipline** — any new user-facing strings use translation keys. Story 27.3 likely adds none (it's a data pipeline refactor, not a UI change), but if error messages or loading states are touched, they must be translated
- **React keys rule** — from MEMORY.md: always stable IDs. Story 27.3's response mapping must use `entity.id` as the React key, never array indexes
- **camelCase in renderer, snake_case in backend.** The backend `GraphNode` shape from Story 27.2 uses camelCase (`from`, `to`, `type`, `label`, `metadata`) — the backend serializer should have already converted. Verify in the test; if snake_case leaks through, fix at the serialization boundary, not in the renderer
- **`bmad` cspell false positive** — still a known issue, ignore

### Testing standards

- **Unit tests** for the component update mocks to return `VisualizationResponse` shape. Don't mock deeper than the IPC boundary — the tests should verify the component consumes the response correctly, not test the backend
- **Integration tests** (Story 27.2's work) already cover the backend endpoint. Don't duplicate
- **Manual testing** required for AC 10 (baseline comparison). Automated perf testing of React rendering is fragile; the `.scratch/graph-perf-baseline.md` append is the artifact
- **Visual regression** — ideally, before/after screenshots of the graph view with various filter combinations. Not strictly required by AC but strongly recommended to catch silent regressions

### Dependencies

- **Hard dependency on Story 27.2**: the `kg:graph:visualize` endpoint must exist. If 27.2 isn't merged, 27.3 cannot be implemented
- **Soft dependency on Story 27.1**: the phase instrumentation is needed to verify AC 10. If 27.1 isn't merged, the Task 9 verification is impossible and the dev has to decide whether to ship blind or wait
- **No dependency on Story 27.4**: entity-centered migration is 27.4's responsibility. This story leaves that branch alone
- **Soft dependency on Epic 30**: see the "Epic 30 coordination" section. Both orders work, but the preferred sequence is Epic 30 → Story 27.3

### Risks and gotchas

1. **Epic 30 merge conflict in `KnowledgeGraphView.tsx`.** The single most likely source of rework. Mitigation: merge one branch first, rebase the other. See Dev Notes "Merge order"
2. **Renderer shape mapping overhead.** Task 2.3's mapping function runs on every fetch. If it's slow (e.g., lots of object spreads, per-node property computation), it eats into the Phase 2 savings. Keep it simple — one `.map()` per array, no nested loops, no JSON.parse in the mapping hot path
3. **Filter state debouncing.** Task 6.3 mentions 300ms debounce. Without it, typing in a "filter by job title" text input fires a backend call on every keystroke. This is a UX regression compared to the pre-migration client-side filter. Implement the debounce; don't rely on users to manually commit their filter input
4. **`GraphControls` may have filter state that doesn't map to Story 27.2's schema.** For example, a "show only contacts with >3 connections" filter exists client-side but isn't in the backend's `VisualizationFilters` shape. Task 6.2 flags this — either extend Story 27.2's schema (small PR) or drop the client filter. Don't silently break the filter
5. **Test file lives in a non-obvious location.** `KnowledgeGraphView.test.tsx` may be in `__tests__/` as a sibling, or in `tests/unit/renderer/components/RelationshipGraph/`, or even doesn't exist. Task 8.1 handles discovery; if no tests exist, add a minimal one (render + assert no crash + assert the mock was called)
6. **`applyGraphFilters` might have callers outside `KnowledgeGraphView`.** Task 4.5 flags this. Don't delete the function if other components still use it — leave it with a deprecation comment and let a follow-up story clean up
7. **Synthetic tag behavior might differ between client and backend.** If Story 27.2's backend implementation of synthetic tags has a different edge case (e.g., handles whitespace-only tag names differently), the user-visible graph can subtly change. Test with a contact that has edge-case tags (empty string, emoji, very long name)
8. **Performance assertion (AC 10) is relative, not absolute.** The comparison is against Story 27.1's baseline file. If that baseline is stale (dev DB changed since 27.1 ran), the comparison is meaningless. Re-run the baseline capture as part of this story to ensure it's fresh
9. **Backend response shape changes break mapping.** If Story 27.2's response shape is updated after this story's mapping is written, the mapping silently breaks. TypeScript will catch type mismatches if the types are imported from a shared location. Task 1.2 of Story 27.2 specifies the types file — import from there, not from a local type definition

### References

- Epic 27 specification: [`_bmad-output/planning-artifacts/epics/epic-27-smart-graph-visualization.md`](../planning-artifacts/epics/epic-27-smart-graph-visualization.md#epic-27-smart-graph-visualization), lines 4269–4296 (Story 27.3 ACs)
- Previous stories (hard dependencies):
  - [`27-1-frontend-performance-baseline.md`](./27-1-frontend-performance-baseline.md) — phase instrumentation, baseline doc
  - [`27-2-backend-graph-query-endpoint.md`](./27-2-backend-graph-query-endpoint.md) — the `kg:graph:visualize` endpoint and response shape
- Parallel work (Epic 30 coordination):
  - [`30-1-sigma-foundation-feature-flag-poc.md`](./30-1-sigma-foundation-feature-flag-poc.md)
  - [`30-2-expand-collapse-stable-layout.md`](./30-2-expand-collapse-stable-layout.md)
  - [`30-3-node-ux-polish-integration-audit.md`](./30-3-node-ux-polish-integration-audit.md)
  - [`30-5-filter-lens-connected-seed.md`](./30-5-filter-lens-connected-seed.md)
- Target file: [`src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx`](../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx) — 750 lines, `fetchShowAllGraphData` at line 40
- Filter helpers: [`src/renderer/src/components/RelationshipGraph/graphFilters.ts`](../../src/renderer/src/components/RelationshipGraph/graphFilters.ts)
- Preload bridge: [`src/main/preload.ts`](../../src/main/preload.ts) — `window.kg.graph.visualize` exposed by Story 27.2

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
