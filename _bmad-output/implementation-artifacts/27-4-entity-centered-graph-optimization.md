# Story 27.4: Entity-Centered Graph Optimization

Status: backlog <!-- DROPPED 2026-07-06 with Epic 27 (conflicts with the Epic 30 Sigma.js migration); see sprint-status.yaml -->

## Story

As a **user viewing a specific contact's network**,
I want the entity-centered graph mode to use the same optimized backend pipeline as the full-network mode,
so that both graph modes benefit from Story 27.2's endpoint, Story 26.4's in-memory acceleration, and the unified filter model — and `KnowledgeGraphView.tsx` no longer maintains two separate data-fetching code paths.

**Epic context:** Story 27.3 migrated the `showAll` branch of `KnowledgeGraphView` to `kg:graph:visualize`. Entity-centered mode (the branch where a `contactId`, `companyId`, or `entityId` prop is provided) was intentionally left untouched. Story 27.4 is where the second branch converges on the same backend endpoint, closes out the dual-path state, and completes Epic 27.

**⚠️ Epic 30 still applies:** `KnowledgeGraphView.tsx` is the same file touched by Epic 30's Sigma.js migration. Merge-order guidance from Story 27.3 carries forward. By the time this story is implemented, one of them has likely merged first.

**Audience:** User-visible via faster entity-centered load time. The optimization is most valuable for depth-2 and depth-3 views of hub contacts.

## Acceptance Criteria

1. **Entity-centered branch uses `kg:graph:visualize`**: the existing code path triggered by a `contactId`, `companyId`, or `entityId` prop is rewritten to call `window.kg.graph.visualize({ mode: 'entityCentered', centerEntityId, maxDepth: degrees, relationTypes, entityTypes, filters })`.
2. **`degrees` prop honored**: the existing `degrees` prop (default 2) is passed as `maxDepth` in the request. Behavior for depth 1, 2, 3 must match the pre-migration graph.
3. **All entity types work**: passing a `contactId` sets `centerEntityId` from that prop; `companyId` does the same from its prop; `entityId` is the generic path. The request shape is identical in all three cases — only the source of `centerEntityId` differs.
4. **`GraphRecipes.entityNetwork()` is called internally** by Story 27.2's `GraphVisualizationService` for `entityCentered` mode. Epic 26's `InMemoryGraphIndex` accelerates it when available (Story 26.4).
5. **Response time target: p95 < 100ms** for depth-2 graphs on the dev DB (~16K entities). Verified via the Story 27.1 phase instrumentation (Phase 1 IPC time).
6. **`centerNodeId` state preserved**: the existing `setCenterEntityId` behavior remains — the UI tracks which node is the center for visual styling (larger node, different color, etc.). Don't break this.
7. **Node sizing logic remains consistent**: if the current renderer computes node sizes based on degree-from-center or some other heuristic, that logic is preserved after migration. Don't change visual behavior.
8. **Existing entity-centered component tests pass** with mock updates to target `kg:graph:visualize` instead of the old IPC calls. Same rule as Story 27.3 Task 8.
9. **Unified code path**: after this story, `KnowledgeGraphView.tsx` has **one** graph-fetching function that handles both modes via a `mode` parameter. The `showAll` vs `entityCentered` branches collapse into a single `fetchGraphData(options)` that dispatches to `window.kg.graph.visualize` with the appropriate `mode`. This is the code-deduplication payoff deferred from Story 27.3.
10. **Total `KnowledgeGraphView.tsx` LOC reduced**: after this story AND Story 27.3, the file should be at least 25% shorter than its pre-Epic-27 starting size (~750 lines → under 560 lines). Not a hard assertion — a smoke check that the convergence actually saved code.
11. **No regression on entity-centered phase timings**: running Story 27.1's instrumentation after this story, Phase 1 (IPC) for entity-centered mode must be ≤ pre-migration baseline. Phase 2 (transform) must be meaningfully reduced since most of the transform work moved server-side.
12. **Manual verification**: open the app, navigate to a contact's network view, verify the graph renders correctly at degree 1, 2, and 3. Compare visually to the pre-migration behavior. Any visual regression is a blocker.

## Tasks / Subtasks

- [ ] **Task 1: Identify the entity-centered branch in `KnowledgeGraphView.tsx`** (AC: 1, 3)
  - [ ] 1.1: Read the current state of `KnowledgeGraphView.tsx` post-Story-27.3. The `showAll` branch now calls `kg:graph:visualize`; the entity-centered branch still uses whatever it was doing before (likely separate IPC calls or `buildEntityNetworkQuery` via an old handler)
  - [ ] 1.2: Map the entry-point props: `contactId`, `companyId`, `entityId`. These are aliases — the component probably normalizes them into a single `centerId` variable early. Find that normalization and confirm the logic
  - [ ] 1.3: Locate the entity-centered data-fetching function or inline fetch block. If Story 27.3 didn't rename anything, this is probably still called `fetchEntityNetworkData` or similar — grep for the function name if it exists, or for the raw IPC call pattern
  - [ ] 1.4: Note the existing fetch's parameters: depth (from `degrees` prop), relation type filters (from `filterByRelationType` prop), job title filter, etc. Every parameter must map to the new backend request
- [ ] **Task 2: Rewrite the entity-centered fetch to use `kg:graph:visualize`** (AC: 1, 2, 3, 4)
  - [ ] 2.1: Replace the existing entity-centered fetch with a single call: `const result = await window.kg.graph.visualize({ mode: 'entityCentered', centerEntityId: centerId, maxDepth: degrees, entityTypes: ['Contact', 'Company', 'Tag'], relationTypes: filterByRelationType, filters: { jobTitles: filterByJobTitle ? [filterByJobTitle] : undefined, tags: filterByTag ? [filterByTag] : undefined, employmentStatus: showOnlyCurrentEmployment ? 'current' : 'all' } })`
  - [ ] 2.2: Reuse Story 27.3's `mapBackendGraphToRendererGraph` helper. Do NOT write a second mapping function — this is the convergence point where both modes use the same helper
  - [ ] 2.3: If Story 27.3 kept the mapping inline instead of extracting a helper, extract it NOW as part of this story (small refactor) so both branches can use it
  - [ ] 2.4: Handle the response error case: if the backend returns `success: false` with an error, display the same error UI as the `showAll` branch. Don't duplicate error handling
  - [ ] 2.5: Preserve the `setCenterEntityId(centerId)` call (AC 6) so the renderer can style the center node distinctively
- [ ] **Task 3: Unify the two code paths into one fetch function** (AC: 9, 10)
  - [ ] 3.1: Create a new `fetchGraphData(options: { mode: 'showAll' | 'entityCentered', centerEntityId?: string })` function that wraps both branches. Internally, it computes the request shape based on `mode` and calls `window.kg.graph.visualize` once
  - [ ] 3.2: Delete the old `fetchShowAllGraphData` (from Story 27.3) and the entity-centered fetch function (from Task 2). Their bodies are now inside `fetchGraphData`
  - [ ] 3.3: Update the `useEffect` that triggers fetching to call `fetchGraphData` with the correct mode based on `showAll` prop (or presence of `contactId`/`companyId`/`entityId`)
  - [ ] 3.4: Verify the `useEffect` dependency array is correct — it should re-run when any filter state changes OR when the center entity ID changes (in entity-centered mode). Debouncing from Story 27.3 Task 6.3 applies here too if not already in place
- [ ] **Task 4: Preserve center-node state and visual behavior** (AC: 6, 7)
  - [ ] 4.1: The `centerEntityId` state variable (line 307 of `KnowledgeGraphView.tsx` pre-migration) is used by the renderer to identify the "center" of the graph for special styling. Keep this state in place
  - [ ] 4.2: After a successful fetch, call `setCenterEntityId(options.centerEntityId ?? null)` — `null` for `showAll` mode, the actual ID for `entityCentered`
  - [ ] 4.3: Check whether the renderer (React Flow or Sigma.js) receives the `centerEntityId` via props or via the node data itself. If via node data, add a `_isCenter: true` property to the matching node in the mapping function
  - [ ] 4.4: If the current code computes node sizes based on a "distance from center" heuristic, that logic probably uses the `depth` field from the response. `GraphRecipes.entityNetwork()` via Story 27.2's response includes depth info — verify it's in the `metadata` or as a direct field on each node. If not, extend Story 27.2 (small PR) to include it
  - [ ] 4.5: Do not change the node sizing algorithm in this story. AC 7 is explicit — preserve visual behavior
- [ ] **Task 5: Update component tests for entity-centered mode** (AC: 8)
  - [ ] 5.1: Find the entity-centered test cases in `KnowledgeGraphView.test.tsx` (or wherever the test file lives). They probably render the component with a `contactId` or `entityId` prop and mock the old IPC calls
  - [ ] 5.2: Update the mocks to target `window.kg.graph.visualize` (same pattern as Story 27.3 Task 8)
  - [ ] 5.3: Add a new test: `it('fetches entity-centered graph with the correct mode and centerEntityId')` — assert that the mock was called with `{ mode: 'entityCentered', centerEntityId: <expected id>, maxDepth: <expected depth> }`
  - [ ] 5.4: Add a test that verifies the center node state: `it('sets centerEntityId state when rendering in entity-centered mode')`
  - [ ] 5.5: Delete any test that verifies multiple IPC calls for the entity-centered mode — it's one call now
- [ ] **Task 6: Performance verification via Story 27.1 instrumentation** (AC: 5, 11)
  - [ ] 6.1: Ensure Story 27.1's phase instrumentation is still active in the component (it should be — this story doesn't remove it)
  - [ ] 6.2: Run `npm run dev`, open the app, navigate to a contact's profile, click to view their network (depth 2 default)
  - [ ] 6.3: Capture the three phase timings from the dev console for a depth-2 view of a hub contact (e.g., someone with 20+ direct relationships)
  - [ ] 6.4: Assert Phase 1 (IPC) p95 < 100ms (AC 5). Run three times and take the median — first-run cold cache is noisy
  - [ ] 6.5: Append the numbers to `.scratch/graph-perf-baseline.md` (from Story 27.1) in a new "After Story 27.4" section, alongside the "After Story 27.3" section
  - [ ] 6.6: Compare to the pre-migration entity-centered numbers from Story 27.1's baseline capture. Assert Phase 1 ≤ baseline and Phase 2 meaningfully reduced
- [ ] **Task 7: LOC smoke check** (AC: 10)
  - [ ] 7.1: Run `wc -l src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx`
  - [ ] 7.2: Compare to the pre-Epic-27 baseline (750 lines per the epic spec)
  - [ ] 7.3: Expectation: <560 lines (25% reduction). Not a hard failure if slightly above — this is a smoke check, not a strict assertion. Document the final size in the PR description
  - [ ] 7.4: If the file grew or stayed the same size, the convergence didn't actually save code. Investigate what's keeping the file bloated and trim it
- [ ] **Task 8: Manual visual verification** (AC: 12)
  - [ ] 8.1: Open the running app. Navigate to a contact you know has multiple connections
  - [ ] 8.2: Open their network view. Verify the graph renders with the contact as the center
  - [ ] 8.3: Test degrees 1, 2, 3 by interacting with whatever UI controls the depth (maybe a slider in `GraphControls`, maybe a prop-driven change)
  - [ ] 8.4: Test each filter in `GraphControls`: relation type, job title, tag, current employment. Verify the graph responds correctly
  - [ ] 8.5: Compare visually to the pre-Story-27.4 behavior. If you have screenshots from before, use them; otherwise, compare mentally to what you remember
  - [ ] 8.6: Any visual regression — missing nodes, wrong center, incorrect edge filtering, broken node sizing — is a blocker. Fix before merging
- [ ] **Task 9: Typecheck, lint, full test suite** (AC: 8)
  - [ ] 9.1: `npm run typecheck` — zero errors
  - [ ] 9.2: `npm run lint -- --max-warnings=0` — zero warnings
  - [ ] 9.3: `npm run test:unit` — all pass, including the new entity-centered tests from Task 5
  - [ ] 9.4: `npm run test:integration` — all pass
  - [ ] 9.5: Run `npm run test` (full suite) as a final sanity check

## Dev Notes

### The convergence payoff

Story 27.3 intentionally left entity-centered mode alone to keep the scope manageable. That created a temporary dual-path state: `showAll` uses the new backend endpoint, entity-centered uses the old IPC path. Story 27.4 is the payoff — both branches collapse into one `fetchGraphData(mode)` function. This is where the real maintenance-cost reduction shows up:

- One place to add a new filter (not two)
- One mapping function from backend to renderer shape (not two)
- One `useEffect` with one dependency array (not two)
- One code path to debug when graph behavior is wrong

If the convergence in Task 3 feels forced or makes the code uglier, that's a signal the two modes have diverged more than expected. In that case, it's acceptable to keep two separate functions sharing helpers — but Task 10's LOC check should still see a reduction.

### Entity-centered specifics

The existing code path for entity-centered mode likely uses `buildEntityNetworkQuery` from Story 25.4's deleted files, OR calls `GraphRecipes.entityNetwork()` directly via IPC, OR uses some older handler. Whichever it is, Story 27.2's `kg:graph:visualize` endpoint with `mode: 'entityCentered'` wraps the same functionality with a consistent API.

**The backend is doing the same work either way.** Story 27.2's `GraphVisualizationService.visualizeEntityCentered` calls `GraphRecipes.entityNetwork()` internally (Story 27.2 Task 3.1 or similar). The frontend migration doesn't change server-side performance — it changes the frontend's call shape and removes the alternative code path.

### Node sizing and center styling

The pre-migration code likely has logic like:

```typescript
const nodeSize = isCenterNode ? 40 : 20 - depth * 3;
const nodeColor = isCenterNode ? '#ff0000' : getTypeColor(type);
```

This kind of logic needs to know which node is the center. Two options:

1. **Pass `centerEntityId` to the renderer as a prop** and let the renderer mark the matching node. Simpler; no response-shape changes
2. **Mark the center node in the response mapping** with `_isCenter: true`. Requires the mapping function to know the center ID, which it does via the request options

Option 2 is cleaner. Task 4.3 suggests it. But if the existing code uses option 1, preserve it — AC 7 says "remains consistent with the current behavior."

### Source tree components to touch

**Modify:**

- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` — rewrite the entity-centered fetch, unify both code paths into `fetchGraphData(options)`, delete the old entity-centered fetch function
- The test file for `KnowledgeGraphView` (found in Task 5.1) — update mocks and add new tests
- `.scratch/graph-perf-baseline.md` — append post-27.4 numbers

**Read only:**

- `src/services/kg/search/GraphVisualizationService.ts` (from Story 27.2) — understand the `entityCentered` mode's backend behavior
- `src/renderer/src/components/RelationshipGraph/GraphControls.tsx` — confirm filter state flow is the same as `showAll`
- `_bmad-output/implementation-artifacts/27-2-backend-graph-query-endpoint.md` — request/response shapes
- `_bmad-output/implementation-artifacts/27-3-knowledgegraphview-migration-to-backend-query.md` — the `mapBackendGraphToRendererGraph` helper

**Must NOT touch:**

- `GraphRecipes.ts`, `GraphQuery.ts`, `CTEBuilder.ts`, `InMemoryGraphIndex.ts` — all backend, all Epic 25/26 territory
- `GraphVisualizationService.ts` — Story 27.2's territory. If 27.4 discovers a missing feature (e.g., depth-annotated nodes), fix in 27.2 via small PR, not here
- `SigmaGraphCanvas.tsx` / `ReactFlowGraph.tsx` — Epic 30 and rendering concerns. 27.4 is about data fetching only
- Any Epic 30 files — merge order applies (see Dev Notes in Story 27.3)

### Architecture constraints

- **One fetch function.** Task 3 explicitly unifies the two branches. If the dev finds reasons to keep them separate, document them in the PR — but the default expectation is one function
- **Backend is already correct.** Story 27.2 built the entity-centered backend path. This story doesn't change it. If the backend returns wrong data, fix Story 27.2
- **Visual behavior preserved.** AC 7 is non-negotiable. If the migration would require changing node sizes or colors, that's a scope change — reject
- **Instrumentation stays in place.** Story 27.1's phase measurements continue to work. Don't remove them thinking "we don't need them anymore" — they're the verification mechanism for AC 5 and AC 11
- **i18n and keys rules** from project CLAUDE.md still apply. Any new strings use translation keys; any new list rendering uses stable IDs

### Previous story intelligence

- **Story 27.1** added phase instrumentation. Still needed for this story's verification
- **Story 27.2** built `kg:graph:visualize` with `mode: 'entityCentered'` support. The endpoint already accepts `centerEntityId`, `maxDepth`, and filters
- **Story 27.3** migrated `showAll` mode. Its `mapBackendGraphToRendererGraph` helper is reused here. Task 2.3 says to extract it if 27.3 kept it inline
- **Story 26.4** accelerates the backend when `InMemoryGraphIndex` is available — the frontend doesn't care; it just sees faster responses
- **Epic 30 merge-order risk** — the entity-centered branch of `KnowledgeGraphView.tsx` is another collision point with Sigma.js work. Same merge-order guidance as Story 27.3
- **`better-sqlite3` `is_current` bug** — backend concern only, filtered through `GraphRecipes`. Frontend doesn't touch it
- **`bmad` cspell false positive** — ignore

### Testing standards

- **Unit tests:** Update existing `KnowledgeGraphView` tests for entity-centered mode. Add two new tests (Tasks 5.3 and 5.4)
- **Manual verification is required for AC 12.** Automated visual regression testing is out of scope for this story
- **Performance verification via Story 27.1 instrumentation.** No new automated perf test — the phase measurements in the dev console are the acceptance artifact
- **No benchmark harness.** Same as Stories 27.1, 27.3

### Dependencies

- **Hard dependency on Story 27.2**: the `kg:graph:visualize` endpoint with `mode: 'entityCentered'` must exist
- **Hard dependency on Story 27.3**: the `showAll` branch must already be migrated. If 27.3 isn't merged, 27.4 can't converge onto a shared fetch function. Implement them in order
- **Soft dependency on Story 27.1**: the phase instrumentation is needed for AC 5 and AC 11 verification. If 27.1 isn't merged, the dev must decide whether to ship blind or wait
- **Epic 30 soft parallel dependency**: same merge-order guidance as Story 27.3

### Risks and gotchas

1. **Dual-path convergence may be harder than expected.** If `showAll` and `entityCentered` have diverged in subtle ways (different loading states, different error handling, different renderer props), forcing them into one function may create bugs. Mitigation: start by making the two functions call the same helper, then only unify at the outer level if it's clean
2. **`degrees` prop vs `maxDepth` request field.** Different names for the same thing. The mapping is straightforward but easy to get wrong if the dev isn't paying attention. Task 2.1 is explicit: `maxDepth: degrees`
3. **Center node detection.** If the backend response doesn't include a `_isCenter` flag, the renderer may silently treat every node as non-center and the central contact won't be visually distinguished. Task 4.3 addresses this — pass `centerEntityId` explicitly or mark the node in the mapping
4. **The `contactId`, `companyId`, `entityId` props** may have been used for type-specific behavior (e.g., different loading copy for contact vs company). If so, that logic must be preserved after the migration — don't assume they're pure aliases
5. **`filterByRelationType` is an array or a single string?** The existing code might handle both. Check the type and normalize into an array for the backend request (which expects `relationTypes: string[]`)
6. **`setCenterEntityId` timing.** If this state is set AFTER the fetch completes, the renderer may briefly show the graph without center styling. If the existing code set it BEFORE the fetch, preserve that order — otherwise users see a brief visual flicker
7. **Depth changes should trigger re-fetch.** If the user drags a "depth" slider from 2 to 3, the graph must re-fetch with the new `maxDepth`. Verify the `useEffect` dependency array includes `degrees`
8. **Epic 30 Sigma.js may handle entity-centered differently.** `SigmaGraphCanvas` might have its own seed/expand logic (Story 30.1's `useGraphSeed` hook mentions top-N nodes). If Epic 30 has merged, the Sigma code path may not use `fetchGraphData` at all — it uses `useGraphSeed` and `useNeighborCount` instead. In that case, Story 27.4's migration applies only to the React Flow path, and the PR description should note that Sigma's data fetching is handled by Epic 30's hooks which may or may not need similar migration in a future story
9. **Test fixture for entity-centered mode.** If the existing test for entity-centered mode uses a specific mock entity ID that doesn't exist in the new mock response, tests will break. Update the mock to include an entity matching the test's `contactId`/`entityId`
10. **Backend entity-centered path may not include the center entity in results.** `GraphRecipes.entityNetwork(db, entityId, options)` is expected to return the entity plus its network, but if the implementation drops the starting entity from the response (e.g., only returns depth ≥ 1), the frontend won't have the center node to style. Verify by reading Story 27.2's `visualizeEntityCentered` implementation or by running a quick test. If the center is missing, fix in 27.2 (small PR) — don't work around it in the frontend

### References

- Epic 27 specification: [`_bmad-output/planning-artifacts/epics/epic-27-smart-graph-visualization.md`](../planning-artifacts/epics/epic-27-smart-graph-visualization.md#epic-27-smart-graph-visualization), lines 4296–4311 (Story 27.4 ACs)
- Previous stories (hard dependencies):
  - [`27-1-frontend-performance-baseline.md`](./27-1-frontend-performance-baseline.md)
  - [`27-2-backend-graph-query-endpoint.md`](./27-2-backend-graph-query-endpoint.md)
  - [`27-3-knowledgegraphview-migration-to-backend-query.md`](./27-3-knowledgegraphview-migration-to-backend-query.md)
- Parallel work (Epic 30 coordination): same story files as 27.3 references
- Target file: [`src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx`](../../src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx) — component entry at line 285
- Backend endpoint: Story 27.2's `GraphVisualizationService.visualizeEntityCentered`
- Backend acceleration: [`src/services/kg/graph/InMemoryGraphIndex.ts`](../../src/services/kg/graph/InMemoryGraphIndex.ts) (from Stories 26.1–26.4)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.6 (1M context)

### Debug Log References

_(populated by dev agent during implementation)_

### Completion Notes List

_(populated by dev agent during implementation)_

### File List

_(populated by dev agent during implementation)_
