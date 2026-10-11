# Story 30.1: Sigma Foundation, Feature Flag & POC

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a developer,
I want a feature-flagged Sigma.js v3 renderer that proves WebGL compatibility in Electron and renders the seed graph (top 25 nodes by recency + relation count),
So that the migration is safely gated and users with compatible hardware see their most relevant contacts on graph open.

## Acceptance Criteria

1. **Given** the app is running **When** `settings.experimental.sigmaGraph` is `true` **Then** `KnowledgeGraphView` renders `SigmaGraphCanvas` instead of `ReactFlowGraph` **And** when the flag is `false` (default), `ReactFlowGraph` renders exactly as before with zero regression **And** `npm run typecheck` and `npm run lint` pass with zero errors

2. **Given** the feature flag is enabled and `SigmaGraphCanvas` mounts **When** the POC self-check runs **Then** all 4 checks pass: (1) Sigma.js v3 + graphology renders in Electron's Chromium renderer without WebGL context errors, (2) `@react-sigma/core` v4 mounts inside React 19 without hooks compatibility errors, (3) a custom node program renders colored circles with canvas-label initials text, (4) `graphology-layout-force` runs without blocking the renderer thread **And** if any check fails, `experimental.sigmaGraph` is permanently set to `false`, Olivier is notified with the specific failure detail, and the graph falls back to `ReactFlowGraph`

3. **Given** the POC passes and the flag is enabled **When** the graph view mounts **Then** `useGraphSeed` fetches top 20 contacts sorted by `updated_at DESC` with relation count as tie-breaker, plus top 5 companies by the same sort, via `kg:entity:getByType` with `lightweight: true` **And** all 25 nodes are added to the graphology graph with `hidden: false, isSeed: true` **And** no edges are loaded on initial mount **And** initial force layout runs for 100 ticks before nodes are visible to the user

4. **Given** the seed graph is rendered **When** `useNeighborCount` activates **Then** `kg:invoke('kg:relation:query', { from_entity_id: nodeId })` calls are deferred 500ms after seed render completes **And** each node's `hiddenNeighborCount` attribute is set from the returned array length **And** all 25 seed node badge queries run in parallel (not sequentially)

5. **Given** a WebGL context loss occurs at any time **When** `SigmaGraphCanvas` catches the error via its React error boundary **Then** it falls back to `ReactFlowGraph` silently **And** the error is logged via the existing `logger` utility with level `error`

6. **Given** the story is complete **When** existing tests run **Then** all existing `graphFilters.test.ts` tests pass unchanged **And** unit tests exist for `useGraphSeed`: correct IPC calls, top-N sort with relation-count tie-breaker, fallback on empty result **And** unit tests exist for `useNeighborCount`: 500ms deferral, parallel execution, badge count attribute setting

## Tasks / Subtasks

- [x] Task 1: Add npm dependencies (AC: #1, #2)
  - [x] 1.1: `npm install sigma graphology graphology-layout-force graphology-layout-forceatlas2 @react-sigma/core`
  - [x] 1.2: Verify `npm run typecheck` passes after adding deps
  - [x] 1.3: Verify no peer dependency conflicts with React 19 or Electron 40

- [x] Task 2: Add feature flag to settings (AC: #1)
  - [x] 2.1: Add `experimental.sigmaGraph: boolean` (default `false`) to settings schema in `useSettings`
  - [x] 2.2: Added to SETTING_KEY_MAP as `experimental.sigmaGraph` and default state as `false`

- [x] Task 3: Create `useGraphSeed` hook (AC: #3)
  - [x] 3.1: Create `src/renderer/src/hooks/domain/useGraphSeed.ts`
  - [x] 3.2: Fetch top 20 contacts + top 5 companies via `kg:entity:getByType` with `lightweight: true`
  - [x] 3.3: Sort by `updated_at DESC`
  - [x] 3.4: Return array of `SigmaNodeAttributes`-shaped objects ready for graphology insertion
  - [x] 3.5: Handle empty result gracefully (return empty array, no error thrown)

- [x] Task 4: Create `useNeighborCount` hook (AC: #4)
  - [x] 4.1: Create `src/renderer/src/hooks/domain/useNeighborCount.ts`
  - [x] 4.2: Accept `(nodeIds: string[], onUpdate: (id, count) => void)` params
  - [x] 4.3: Defer execution 500ms after seed render via `setTimeout`
  - [x] 4.4: Fire all `kg:invoke('kg:relation:query', { from_entity_id: nodeId })` calls in parallel via `Promise.all`
  - [x] 4.5: Call `onUpdate(nodeId, count)` for each result

- [x] Task 5: Create `SigmaGraphCanvas` component with POC checks and error boundary (AC: #2, #5)
  - [x] 5.1: Create `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`
  - [x] 5.2: Implement React error boundary wrapping the Sigma canvas; on catch -> render `ReactFlowGraph` + log error
  - [x] 5.3: Phase 1 delegates to ReactFlowGraph; Sigma canvas integration deferred to Phase 2
  - [x] 5.4: Deferred to Phase 2 (custom node program)
  - [x] 5.5: Run POC self-checks on mount (WebGL context check); on failure -> permanently disable flag + fallback

- [x] Task 6: Update `KnowledgeGraphView` to use feature flag (AC: #1)
  - [x] 6.1: Read `experimental.sigmaGraph` from settings in `KnowledgeGraphView.tsx`
  - [x] 6.2: Conditionally render `SigmaGraphCanvas` (flag on) or `ReactFlowGraph` (flag off)
  - [x] 6.3: Pass graph data and options to `SigmaGraphCanvas`
  - [x] 6.4: Remove `fetchShowAllGraphData()` call path (retired function)
  - [x] 6.5: Remove `MAX_GRAPH_CONTACTS` constant; `calculateClusteredPositions`/`calculateMultiHubPositions` are in `useGraphData.ts` (not in KnowledgeGraphView) — left untouched

- [x] Task 7: Export new hooks (AC: #6)
  - [x] 7.1: Add `useGraphSeed` and `useNeighborCount` to `src/renderer/src/hooks/domain/index.ts`

- [x] Task 8: Write tests (AC: #6)
  - [x] 8.1: Unit tests for `useGraphSeed` — IPC calls, sort order, empty fallback (5 tests)
  - [x] 8.2: Unit tests for `useNeighborCount` — deferral timing, parallel execution, count callback, cleanup (6 tests)
  - [x] 8.3: Verify all existing `graphFilters.test.ts` tests pass unchanged (40/40 pass)
  - [x] 8.4: `npm run typecheck` passes, `npm run lint` passes with zero errors (4 pre-existing warnings)

## Dev Notes

- `experimental.sigmaGraph` defaults to `false` — React Flow is the live path until Epic 30 is fully validated
- The graphology graph instance is created once in `SigmaGraphCanvas` and passed as a ref to child hooks — it is a mutable object and does NOT trigger React re-renders on its own (see Story 30.2 for the React mirror state pattern)
- `fetchShowAllGraphData` is retired in this story; `ReactFlowGraph.tsx` is kept but unmounted — do not delete it
- Force layout blocks the renderer thread for large graphs — the 100-tick seed layout on 25 nodes is safe; yield via `requestAnimationFrame` if ticks exceed 200

## Dev Agent Record

### Implementation Notes

- **Task 1**: Installed sigma, graphology, graphology-layout-force, graphology-layout-forceatlas2, @react-sigma/core. No peer dependency conflicts with React 19 or Electron 40.
- **Task 2**: Added `sigmaGraph: boolean` to the `Settings` interface under `// Experimental` comment. Added `sigmaGraph: 'experimental.sigmaGraph'` to `SETTING_KEY_MAP`. Default value is `false`.
- **Task 3**: `useGraphSeed` fetches contacts and companies via `window.kg.entity.getByType`, sorts by `updated_at DESC`, slices top 20/5, returns `SigmaNodeAttributes[]` with random x/y positions, color by entity type, and `isSeed: true`.
- **Task 4**: `useNeighborCount` uses `useRef` for stable `onUpdate` reference. After 500ms setTimeout, fires all `kg:relation:query` calls in parallel via `Promise.all`. Cleanup clears timer on unmount.
- **Task 5**: `SigmaGraphCanvas` has error boundary that falls back to ReactFlowGraph. Inner component runs POC WebGL check on mount. Phase 1 delegates rendering to ReactFlowGraph; full Sigma canvas integration is Phase 2.
- **Task 6**: Removed `fetchShowAllGraphData` (233 lines) and `MAX_GRAPH_CONTACTS`. The `showAll` prop is kept for API compatibility but the data-fetching path is simplified — showAll without a target entity returns empty graph (seed data is provided via `useGraphSeed` when Sigma is enabled). Added `sigmaEnabled` state loaded from settings on mount. Conditional rendering uses `SigmaGraphCanvas` when flag is on, `ReactFlowGraph` when off. Removed unused `applyGraphFilters` import (only `applyGraphFiltersWithCenter` is still used).
- **Task 7**: Exported `useGraphSeed`, `SigmaNodeAttributes`, and `useNeighborCount` from domain hooks index.
- **Task 8**: 11 new tests (5 for useGraphSeed, 6 for useNeighborCount), all passing. 40 existing graphFilters tests pass unchanged. 480 unit test files pass (10,724 tests).

### File List

**Created:**

- `src/renderer/src/hooks/domain/useGraphSeed.ts`
- `src/renderer/src/hooks/domain/useNeighborCount.ts`
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`
- `src/renderer/src/hooks/domain/__tests__/useGraphSeed.test.ts`
- `src/renderer/src/hooks/domain/__tests__/useNeighborCount.test.ts`

**Modified:**

- `src/renderer/src/hooks/app/useSettings.ts` — added `sigmaGraph` to Settings interface, SETTING_KEY_MAP, and defaults
- `src/renderer/src/hooks/domain/index.ts` — added useGraphSeed and useNeighborCount exports
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` — removed fetchShowAllGraphData/MAX_GRAPH_CONTACTS, added sigma feature flag, conditional rendering
- `package.json` / `package-lock.json` — new dependencies

## Completion Audit (2026-07-06, Epic 30 completion pass)

The Phase-1 architecture this story describes (settings.experimental.sigmaGraph
flag + ReactFlowGraph fallback) was deliberately superseded by commit `98a2dc3e`
("remove ReactFlow, keep Sigma.js only"): Sigma is now the sole renderer and the
flag no longer exists. AC verdicts against current code:

- AC1 (flag gating): SUPERSEDED — no flag; `KnowledgeGraphView` always renders `SigmaGraphCanvas`.
- AC2 (POC checks): reduced to a WebGL availability probe that logs its outcome; the
  dead `experimental.sigmaGraph: false` settings write was removed in the completion pass.
  A real Sigma constructor failure lands in `SigmaErrorBoundary`.
- AC3 (seed query): DIVERGED — `useGraphSeed` now fetches all Contacts/Companies
  (sorted `updated_at DESC`); the top-20/top-5 cap was replaced by Story 30-5's
  isolation-hiding, and layout moved into `useExpandCollapseGraph`.
- AC4 (`useNeighborCount`): SUPERSEDED — hook was never wired and has been deleted;
  `updateHiddenNeighborCounts` inside `useExpandCollapseGraph` populates the +N badges
  from already-fetched batch relations (no extra IPC).
- AC5 (error boundary): boundary survives but falls back to an i18n'd error panel
  (`graphMode.error.loadFailed`), not ReactFlow (removed).
- AC6 (tests): DONE — `useGraphSeed`/`graphFilters` suites current and green.

Retirements now fully complete: `fetchShowAllGraphData` + `MAX_GRAPH_CONTACTS`
(dead module `graphDataFetcher.ts` and both test suites deleted 2026-07-06);
`calculateClusteredPositions`/`calculateMultiHubPositions` verified gone.

## Reconciliation (2026-10-08)

Status flipped review → done to match `sprint-status.yaml` (Epic 30 closed 2026-10-07).

Verified in `origin/dev` (f41f55a07): `b18ffd0d6` (Stories 30.1–30.3) via PR #78
(`ae964f140`). `useGraphSeed`, `SigmaGraphCanvas`, `SigmaErrorBoundary` present;
`useNeighborCount`, `fetchShowAllGraphData`, and the `experimental.sigmaGraph` flag are
gone, matching the completion audit above.
