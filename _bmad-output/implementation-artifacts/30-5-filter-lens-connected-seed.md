# Story 30.5: Filter as Visual Lens + Connected Seed View

**Epic:** 30 — Interactive Knowledge Graph (Sigma.js Migration)
**Story ID:** 30-5
**Story Key:** 30-5-filter-lens-connected-seed
**Status:** done
**Created:** 2026-03-21
**Author:** BMad Story Context Engine

---

## User Story

**As a** PersonalFLOW user navigating the Sigma Knowledge Graph,
**I want** the sidebar filter (All / Work / Tag) to instantly show or hide edge types without reloading the graph, and the initial seed view to show real connections between my contacts,
**so that** I can navigate relationships fluidly — switching filter modes mid-exploration without losing my context, and immediately seeing which of my contacts know each other when I open graph mode.

---

## Business Context

Stories 30.1–30.4 built a fully functional Sigma.js WebGL graph with expand/collapse, hover effects, drag, and camera controls. However, two critical UX gaps remain:

1. **Sidebar filter causes full data reload**: Switching "All Relationships" → "Work Relationships" triggers a complete network re-fetch and graph reset. All expansion state is lost. This breaks the core navigation flow of: search contact → explore work history → pivot to tag filter → trace communities.

2. **Seed view shows disconnected dots**: The initial graph shows 20–25 nodes with no edges between them. There is no visual structure, no clustering, no reason to be in graph mode. Users cannot orient themselves.

This story fixes both gaps, making Epic 30's interactive graph genuinely useful for the described CRM navigation use case.

---

## Acceptance Criteria

### AC1: Filter changes are instant and non-destructive

- **Given** the Sigma graph is active and the user has expanded some nodes
- **When** the user switches sidebar filter from "All Relationships" to "Work Relationships"
- **Then** only `works_at` edges remain visible — all `tagged_with` and other edges are hidden
- **And** no loading spinner appears
- **And** no IPC call to `window.kg.relation.network` is triggered by the filter change
- **And** all previously expanded nodes remain in the graph (expansion state is preserved)
- **When** the user switches back to "All Relationships"
- **Then** all edges reappear instantly

### AC2: Orphan nodes hidden on filter

- **Given** "Work Relationships" filter is active
- **When** a non-seed node has no `works_at` edges (e.g. a Tag node or contact with only `tagged_with` connections)
- **Then** that node is visually hidden (not rendered)
- **And** seed nodes are never hidden by filter (they are always anchor points)

### AC3: Connected seed view

- **Given** `experimental.sigmaGraph = true` and seed nodes load
- **When** `SigmaCanvasInner` mounts and seed edge population completes
- **Then** the graph shows edges between seed nodes that have real relationships in the Knowledge Graph
- **And** no non-seed nodes are added during this phase (only seed-to-seed edges)

### AC4: Isolated seed nodes hidden in large graphs

- **Given** the seed node count is ≥ 15
- **When** seed edge population completes
- **Then** seed nodes with no edges to other seed nodes are hidden (visual noise reduction)
- **And** seed nodes with at least one edge remain visible

### AC5: Small graphs show all nodes

- **Given** the seed node count is < 15
- **When** seed edge population completes
- **Then** all seed nodes are visible regardless of whether they have edges (small graph — every contact matters)

### AC6: Reset to seed view re-applies isolation hiding

- **Given** a user expands nodes and then clicks "Reset to seed"
- **When** `resetToSeedView()` runs
- **Then** isolation hiding is re-applied: seed nodes with no edges are hidden again (if threshold met)
- **And** seed-to-seed edges remain visible

### AC7: Filter applies to seed edges

- **Given** seed edges have been loaded (AC3)
- **When** user switches to "Work Relationships" filter
- **Then** seed edges of type `tagged_with` are hidden; seed edges of type `works_at` remain visible

### AC8: Expand-time filter still applies

- **Given** the user is in "Work Relationships" mode
- **When** the user clicks to expand a node
- **Then** the expand operation only adds edges matching the current filter to the graphology graph (prevents accumulation of irrelevant edges)
- **Note:** edges added under a previous filter remain in the graph but are hidden by the visual filter

### AC9: Tests pass

- **Given** the implementation is complete
- **Then** `npm run typecheck` passes with 0 errors
- **And** `npm run lint` passes with 0 errors/warnings
- **And** new unit tests in `useExpandCollapseGraph.test.ts` cover seed edge population and isolation hiding
- **And** existing tests are not broken

---

## Technical Requirements

### Implementation plan

Full implementation plan: `docs/superpowers/plans/2026-03-21-sigma-kg-filter-and-seed-edges.md`

### Filter as Visual Lens — `SigmaGraphCanvas.tsx`

Add a `filterOptionsRef` inside `SigmaCanvasInner` that tracks the current `filterOptions` prop. Wire it into Sigma's `edgeReducer` and `nodeReducer` at Sigma instance creation time:

```typescript
// Ref always holds latest filterOptions — accessible inside sigma reducers
const filterOptionsRef = useRef(filterOptions);
useEffect(() => {
  filterOptionsRef.current = filterOptions;
  sigmaRef.current?.refresh(); // triggers reducers to re-run with new filter
}, [filterOptions]);
```

In `edgeReducer`: hide edges whose `type` is not in `filterOptionsRef.current.filterByRelationType` (when filter is active).

In `nodeReducer`: hide non-seed nodes that have no matching-type edges after filter. Seed nodes (`isSeed` attribute) are never hidden by filter.

### Connected Seed View — `useExpandCollapseGraph.ts`

Add a `useEffect` that fires once per graph instance (deps: `[graph, syncMirror]`):

1. Build `seedIdSet` from graphology node attributes (`isSeed: true`) — not from props
2. Fetch `window.kg.relation.network(id, 1)` for all seed nodes in parallel via `Promise.allSettled`
3. For each result, add edges only where **both** `from` and `to` are in `seedIdSet`
4. Apply isolation hiding via `applyIsolationHiding(graph, seedIdSet, ISOLATION_THRESHOLD=15)`
5. Call `syncMirror(undefined, true)` to set `seedEdgesLoaded: true`

Cancellation: use a `let cancelled = false` closure variable + `return () => { cancelled = true; }` to guard against stale async results.

### `GraphMirrorState` extension

```typescript
export interface GraphMirrorState {
  visibleNodeCount: number;
  selectedNodeId: string | null;
  expandedNodeIds: Set<string>;
  seedEdgesLoaded: boolean; // NEW — true after inter-seed edge population
}
```

### `applyIsolationHiding` helper

Extract isolation logic into a module-level helper to share between `populateSeedEdges` and `resetToSeedView`:

```typescript
function applyIsolationHiding(
  graph: MultiGraph,
  seedIdSet: Set<string>,
  threshold: number
): void {
  if (seedIdSet.size < threshold) return;
  const connectedSeeds = new Set<string>();
  graph.forEachEdge((_e, _a, src, tgt) => {
    if (seedIdSet.has(src)) connectedSeeds.add(src);
    if (seedIdSet.has(tgt)) connectedSeeds.add(tgt);
  });
  graph.forEachNode((id, attrs) => {
    if (attrs.isSeed && !connectedSeeds.has(id)) {
      graph.setNodeAttribute(id, 'hidden', true);
    }
  });
}
```

### Key invariants

- Seed nodes are always BFS roots — `resetToSeedView` never hides them permanently
- Filter is a two-layer system: (1) expand-time `applyGraphFilters` prevents irrelevant edges entering the graph; (2) Sigma `edgeReducer` hides edges already in the graph that don't match the current filter
- `hiddenNeighborCount` badges are not affected by this story (remain at 0, future work)

---

## Files to Change

| File                                                                     | Change                                                                                                                                   |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts`                | Add `seedEdgesLoaded` to `GraphMirrorState`; add `populateSeedEdges` effect; add `applyIsolationHiding` helper; update `resetToSeedView` |
| `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`     | Add `filterOptionsRef`; update `edgeReducer` and `nodeReducer` for visual filtering                                                      |
| `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` | New tests: seed edge population, isolation hiding, mirrorState.seedEdgesLoaded                                                           |
| `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx`                  | New tests: filter-no-refetch, filter-as-lens verification                                                                                |

---

## Definition of Done

- [ ] AC1–AC9 all pass
- [ ] `npm run typecheck` 0 errors
- [ ] `npm run lint` 0 warnings
- [ ] New tests in `useExpandCollapseGraph.test.ts` cover seed edge population + isolation
- [ ] Manual verification: enter graph mode → see connected seed view → switch filters → no reload → expand node → switch filter → expansion preserved

## Completion Audit (2026-07-06, Epic 30 completion pass)

All 9 ACs verified DONE in code (filter-as-lens via filterOptionsRef +
edgeReducer/nodeReducer with sigma.refresh() only — no refetch; seeds never
hidden by filters; inter-seed edge population via populateSeedEdges; >=15-seed
isolation hiding; reset re-applies isolation; filters apply to seed and
expansion edges; unit + sigma integration tests green).

Additional scope shipped on the branch beyond this story's ACs (documented in
the Epic 31 design spec `docs/superpowers/specs` graph-intelligence work):
inferred co-attendance edges (inferredSigmaEdges.ts, useSigmaInferredEdges),
community halos (drawCommunityHalos.ts), dashed former-employment edges
(drawDashedEdges.ts), bridge detection (markBridges).

## Reconciliation (2026-10-08)

Status flipped review → done to match `sprint-status.yaml` (Epic 30 closed 2026-10-07).

Verified in `origin/dev` (f41f55a07): `d53f2b813` + `30afdd27c` (#162/#167) via PR #78
(`ae964f140`). `filterOptionsRef` and `populateSeedEdges` present. The ≥15-seed
`applyIsolationHiding` helper (`e55d44092`) was replaced the same day by the
min-connections seed filter (`94116dd65`).
