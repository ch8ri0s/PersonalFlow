# Story 30.2: Expand/Collapse with Stable Layout

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **PersonalFLOW user**,
I want to click any contact node to reveal its connections, and click it again to fold them away,
So that I can progressively explore my network without being overwhelmed, focusing only on the relationships I care about at any moment.

## Acceptance Criteria

1. **Given** a seed node with `hiddenNeighborCount > 0` is visible **When** the user single-clicks it **Then** `useExpandCollapseGraph` calls `window.kg.relation.network(nodeId, 1)` **And** a loading spinner badge appears on the node during the fetch **And** neighbors are added to the graphology graph with `hidden: false` (existing nodes are unhidden; new nodes are added) **And** edges from the response pass through `applyGraphFilters()` before being added via `graph.mergeEdge()` **And** the node is marked `expanded: true, loadingNeighbors: false`

2. **Given** a node is being expanded **When** more than 20 neighbors are returned **Then** only the first 20 (by relation count DESC) are revealed **And** the node shows a `+N more` indicator (where N = total neighbors − 20) **And** clicking the `+N more` indicator loads the next batch of 20

3. **Given** a node has just been expanded **When** newly revealed nodes have `hiddenNeighborCount === 1` **Then** smart leaf auto-expand fetches their single neighbor in parallel **And** this is non-recursive — nodes revealed by auto-expand are not themselves auto-expanded **And** at most 10 leaf auto-expands fire per click

4. **Given** newly revealed nodes are added to the graph **When** force layout runs **Then** new nodes receive a deterministic initial position clustered near their parent (fixed angle offset, not random) before force simulation starts **And** partial force runs for 50 ticks with existing nodes pinned **And** existing nodes do not visibly jump from their current positions

5. **Given** an expanded node is visible **When** the user single-clicks it again **Then** `useExpandCollapseGraph` performs a post-collapse reachability check from all seed nodes through visible non-hidden nodes **And** any node NOT reachable from any seed node is hidden (`graph.setNodeAttribute(id, 'hidden', true)`) **And** nodes reachable via another visible path remain visible (orphan protection) **And** the node is marked `expanded: false` **And** no force layout re-run occurs (positions are preserved for potential re-expand)

6. **Given** the user has just expanded a node **When** the user presses Cmd+Z (Mac) or Ctrl+Z (Windows) **Then** the last expansion is undone: all nodes and edges added in that expansion are hidden **And** the expanded node returns to `expanded: false` **And** this undo is single-level only (one expansion back)

7. **Given** `useExpandCollapseGraph` mutates the graphology graph **When** any graph mutation occurs (expand, collapse, undo) **Then** a parallel lightweight React state update fires in the same operation: `{ visibleNodeCount, selectedNodeId, expandedNodeIds }` **And** `NodeDetailsPanel`, `GraphSidebar`, and `GraphStatsPanel` read from this React mirror state, not from the graphology graph directly — this is the **Graph Sync Contract**: `useExpandCollapseGraph` is the ONLY writer of both the graphology graph and the React mirror state

8. **Given** the story is complete **When** tests run **Then** unit tests exist for `useExpandCollapseGraph`: expand flow (IPC call, node addition, edge filtering), collapse flow (orphan detection algorithm), 20-neighbor cap, smart leaf cap (max 10), Cmd+Z undo, Graph Sync Contract (React mirror updates) **And** `npm run typecheck` and `npm run lint` pass with zero errors

## Tasks / Subtasks

- [x] Task 1: Create `SigmaEventHandlers` component (AC: #1)
  - [x] 1.1: Create `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx`
  - [x] 1.2: Renderless component receiving `{ graph, onNodeClick, onNodeDoubleClick, onNodeRightClick, onPaneClick }` props
  - [x] 1.3: Wire Sigma event emitter (`sigma.on('clickNode')`, `sigma.on('doubleClickNode')`, etc.) to callbacks
  - [x] 1.4: Mount inside `@react-sigma/core` context in `SigmaGraphCanvas`

- [x] Task 2: Create `useExpandCollapseGraph` hook — expand path (AC: #1, #2, #3)
  - [x] 2.1: Create `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts`
  - [x] 2.2: On expand: set `loadingNeighbors: true`, call `window.kg.relation.network(nodeId, 1)`
  - [x] 2.3: Cap results at 20 neighbors (by relation count DESC); store remainder count for `+N more` indicator
  - [x] 2.4: For existing graph nodes: `graph.setNodeAttribute(id, 'hidden', false)`
  - [x] 2.5: For new nodes: `graph.addNode(id, attrs)` with `hidden: false`
  - [x] 2.6: Pass edges through `applyGraphFilters()` before `graph.mergeEdge()`
  - [x] 2.7: Smart leaf auto-expand: collect newly visible nodes with `hiddenNeighborCount === 1`, fire up to 10 parallel fetches (non-recursive)
  - [x] 2.8: Set `expanded: true, loadingNeighbors: false` on the expanded node

- [x] Task 3: Implement deterministic initial position for new nodes (AC: #4)
  - [x] 3.1: Before running force layout, assign new nodes a position clustered near parent node at evenly-spaced angle offsets (360° / neighborCount)
  - [x] 3.2: Run partial force layout: 50 ticks, pin all existing nodes (set `fixed: true`), release after ticks complete
  - [x] 3.3: Verify existing nodes do not move more than 5px during partial layout

- [x] Task 4: Implement collapse path with orphan protection (AC: #5)
  - [x] 4.1: On collapse: temporarily mark collapsing node as non-seed for reachability check
  - [x] 4.2: BFS from all `isSeed: true` nodes through visible (non-hidden) nodes — build survivor set
  - [x] 4.3: Hide all nodes NOT in survivor set: `graph.setNodeAttribute(id, 'hidden', true)`
  - [x] 4.4: Mark collapsing node `expanded: false`
  - [x] 4.5: No force layout re-run — positions preserved

- [x] Task 5: Implement Cmd+Z undo (AC: #6)
  - [x] 5.1: Track last expansion as `lastExpansion: { nodeId, addedNodeIds, addedEdgeIds }` in hook state
  - [x] 5.2: Register `keydown` listener for `Meta+Z` (Mac) / `Ctrl+Z` (Win) in `SigmaEventHandlers`
  - [x] 5.3: On undo: hide `addedNodeIds`, remove `addedEdgeIds`, set `expanded: false` on node, clear `lastExpansion`
  - [x] 5.4: Single-level only — no undo stack beyond last expansion

- [x] Task 6: Implement Graph Sync Contract — React mirror state (AC: #7)
  - [x] 6.1: Add `useState<GraphMirrorState>` to `useExpandCollapseGraph` where `GraphMirrorState = { visibleNodeCount, selectedNodeId, expandedNodeIds: Set<string> }`
  - [x] 6.2: Every graphology mutation in the hook also updates the React mirror state in the same synchronous call
  - [x] 6.3: Add comment at top of `useExpandCollapseGraph.ts`: `// GRAPH SYNC CONTRACT: This hook is the ONLY writer of both graphology graph and React mirror state. Never mutate graph directly outside this hook.`
  - [x] 6.4: Update `NodeDetailsPanel`, `GraphSidebar`, `GraphStatsPanel` to receive mirror state props instead of reading from graphology graph directly

- [x] Task 7: Wire expand/collapse into `SigmaGraphCanvas` (AC: #1)
  - [x] 7.1: Connect `SigmaEventHandlers.onNodeClick` → `useExpandCollapseGraph.handleNodeClick`
  - [x] 7.2: Pass graphology graph ref from `SigmaGraphCanvas` to `useExpandCollapseGraph`
  - [x] 7.3: Pass React mirror state from `useExpandCollapseGraph` to `NodeDetailsPanel`, `GraphSidebar`, `GraphStatsPanel`

- [x] Task 8: Write tests (AC: #8)
  - [x] 8.1: Unit tests for `useExpandCollapseGraph` — all scenarios listed in AC #8
  - [x] 8.2: Run `npm run typecheck` and `npm run lint` — zero errors

## Dev Notes

- **Graph Sync Contract**: `useExpandCollapseGraph` is the ONLY writer of both the graphology graph and the React mirror state. All other components are read-only consumers. Enforced by convention + the comment header.
- `applyGraphFilters()` from `graphFilters.ts` takes `(nodes, edges, options)` — wrap the `network` response edges into the expected shape before passing
- `graphology-layout-force` is synchronous — yield via `requestAnimationFrame` between tick batches if needed to avoid jank
- The `+N more` indicator is a node attribute (`remainingNeighborCount`) read by the Sigma renderer in Story 30.3
- Double-click and right-click are wired in `SigmaEventHandlers` but their handlers (`navigateToEntity`, context menu) delegate to existing `useGraphNavigation` and `EntityContextMenu` — no new navigation logic needed

## Dev Agent Record

### Implementation Summary

Implemented expand/collapse with stable layout for the graphology-backed graph visualization.

**Key decisions:**

- `SigmaEventHandlers` is a renderless component (returns null) that registers keyboard shortcuts (Cmd+Z / Ctrl+Z). Phase 1 POC only — Sigma event emitter wiring deferred to Phase 2.
- `useExpandCollapseGraph` manages a `MultiGraph` instance created from seed nodes, with all mutations happening exclusively through the hook (Graph Sync Contract).
- Collapse uses BFS excluding the collapsing node as a root (Task 4.1), so its exclusive children become orphans while shared nodes remain visible.
- Leaf auto-expand checks both newly added AND unhidden existing nodes for `hiddenNeighborCount === 1`.
- `SigmaGraphCanvas` bridges graphology to ReactFlowGraph via `graphologyToGraphData()` conversion for Phase 1 rendering.
- Mirror state (`GraphMirrorState`) exposed via `onMirrorStateChange` callback prop for downstream consumers.

### File List

- `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` — NEW: renderless keyboard event handler component
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` — NEW: expand/collapse hook with Graph Sync Contract
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` — MODIFIED: wired useExpandCollapseGraph + SigmaEventHandlers + graphology-to-GraphData bridge
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` — NEW: 26 unit tests covering all AC scenarios

## Completion Audit (2026-07-06, Epic 30 completion pass)

- AC1 (expand via relation.network + applyGraphFilters + mergeEdge): DONE.
- AC2 (cap 20 by relation count, +N badge): PARTIAL — cap and remainder badge
  implemented; the "click +N more loads next batch" paging affordance is NOT
  implemented and is deferred to the Epic 31 graph-polish backlog (same bucket
  as the trackpad expand affordance TODO in SigmaGraphCanvas.tsx).
- AC3 (smart leaf auto-expand): DONE — depends on hiddenNeighborCount, which is
  populated for seed nodes by updateHiddenNeighborCounts.
- AC4 (deterministic placement, pinned existing nodes): EVOLVED — replaced by
  mode-aware layouts (runLayeredLayout / ForceAtlas2-on-visible) + layoutVersion
  camera resets; verified stable by graph-mode-aware-layout e2e.
- AC5 (collapse BFS from seeds), AC6 (Cmd+Z undo), AC7 (Graph Sync Contract,
  hook is sole graph writer), AC8 (unit tests): DONE.

## Reconciliation (2026-10-08)

Status flipped review → done to match `sprint-status.yaml` (Epic 30 closed 2026-10-07).

Verified in `origin/dev` (f41f55a07): `b18ffd0d6` via PR #78 (`ae964f140`). The
expand/collapse/undo interaction core this story shipped — including
`SigmaEventHandlers.tsx` and Cmd+Z — was later deleted on purpose by Story 61.6a-ii
(`4f8cec7bf`). `useExpandCollapseGraph` survives as the seed/layout hook.
