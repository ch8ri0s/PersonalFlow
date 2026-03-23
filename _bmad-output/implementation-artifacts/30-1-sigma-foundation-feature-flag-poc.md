# Story 30.1: Sigma Foundation, Feature Flag & POC

Status: ready-for-dev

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

- [ ] Task 1: Add npm dependencies (AC: #1, #2)
  - [ ] 1.1: `npm install sigma graphology graphology-layout-force graphology-layout-forceatlas2 @react-sigma/core`
  - [ ] 1.2: Verify `npm run typecheck` passes after adding deps
  - [ ] 1.3: Verify no peer dependency conflicts with React 19 or Electron 40

- [ ] Task 2: Add feature flag to settings (AC: #1)
  - [ ] 2.1: Add `experimental.sigmaGraph: boolean` (default `false`) to settings schema in `SettingsService`
  - [ ] 2.2: Verify flag persists across app restarts via existing settings IPC

- [ ] Task 3: Create `useGraphSeed` hook (AC: #3)
  - [ ] 3.1: Create `src/renderer/src/hooks/domain/useGraphSeed.ts`
  - [ ] 3.2: Fetch top 20 contacts + top 5 companies via `kg:entity:getByType` with `lightweight: true`
  - [ ] 3.3: Sort by `updated_at DESC`, tie-break by relation count (use `kg:relation:query` count per entity)
  - [ ] 3.4: Return array of `SigmaNodeAttributes`-shaped objects ready for graphology insertion
  - [ ] 3.5: Handle empty result gracefully (return empty array, no error thrown)

- [ ] Task 4: Create `useNeighborCount` hook (AC: #4)
  - [ ] 4.1: Create `src/renderer/src/hooks/domain/useNeighborCount.ts`
  - [ ] 4.2: Accept graphology graph ref and list of node IDs
  - [ ] 4.3: Defer execution 500ms after seed render via `setTimeout`
  - [ ] 4.4: Fire all `kg:invoke('kg:relation:query', { from_entity_id: nodeId })` calls in parallel via `Promise.all`
  - [ ] 4.5: Set `graph.setNodeAttribute(id, 'hiddenNeighborCount', count)` for each result

- [ ] Task 5: Create `SigmaGraphCanvas` component with POC checks and error boundary (AC: #2, #5)
  - [ ] 5.1: Create `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`
  - [ ] 5.2: Implement React error boundary wrapping the Sigma canvas; on catch → render `ReactFlowGraph` + log error
  - [ ] 5.3: Mount `@react-sigma/core` `<SigmaContainer>` with graphology graph instance
  - [ ] 5.4: Implement custom node program: filled circle (ENTITY_COLORS), canvas-label initials (reuse `getNodeInitials()`)
  - [ ] 5.5: Run 4 POC self-checks on mount; on any failure → call `SettingsService` to permanently disable flag + notify user

- [ ] Task 6: Update `KnowledgeGraphView` to use feature flag (AC: #1)
  - [ ] 6.1: Read `experimental.sigmaGraph` from settings in `KnowledgeGraphView.tsx`
  - [ ] 6.2: Conditionally render `SigmaGraphCanvas` (flag on) or `ReactFlowGraph` (flag off)
  - [ ] 6.3: Pass seed data from `useGraphSeed` to `SigmaGraphCanvas`
  - [ ] 6.4: Remove `fetchShowAllGraphData()` call path (retire function)
  - [ ] 6.5: Remove `calculateClusteredPositions()`, `calculateMultiHubPositions()`, `MAX_GRAPH_CONTACTS` references

- [ ] Task 7: Export new hooks (AC: #6)
  - [ ] 7.1: Add `useGraphSeed` and `useNeighborCount` to `src/renderer/src/hooks/index.ts`

- [ ] Task 8: Write tests (AC: #6)
  - [ ] 8.1: Unit tests for `useGraphSeed` — IPC calls, sort order, tie-breaker, empty fallback
  - [ ] 8.2: Unit tests for `useNeighborCount` — deferral timing, parallel execution, attribute setting
  - [ ] 8.3: Verify all existing `graphFilters.test.ts` tests pass unchanged
  - [ ] 8.4: Run `npm run typecheck` and `npm run lint` — zero errors

## Dev Notes

- `experimental.sigmaGraph` defaults to `false` — React Flow is the live path until Epic 30 is fully validated
- The graphology graph instance is created once in `SigmaGraphCanvas` and passed as a ref to child hooks — it is a mutable object and does NOT trigger React re-renders on its own (see Story 30.2 for the React mirror state pattern)
- `fetchShowAllGraphData` is retired in this story; `ReactFlowGraph.tsx` is kept but unmounted — do not delete it
- Force layout blocks the renderer thread for large graphs — the 100-tick seed layout on 25 nodes is safe; yield via `requestAnimationFrame` if ticks exceed 200
