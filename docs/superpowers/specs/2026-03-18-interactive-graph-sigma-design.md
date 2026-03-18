# Interactive Expandable Knowledge Graph — Design Spec

**Date:** 2026-03-18
**Status:** Approved
**Feature branch:** `feature/interactive-graph-sigma`

---

## Problem

With a large number of contacts and relations, the current graph view loads all data at once (up to 200 contacts) and renders everything simultaneously. This creates two compounding problems:

1. **Visual overload** — the full graph is unreadable; there is no way to focus on a subgraph or progressively explore connections
2. **Performance ceiling** — React Flow's DOM-based renderer degrades beyond ~500 nodes; the current hard-coded `MAX_GRAPH_CONTACTS = 200` cap is a band-aid, not a solution

---

## Solution

Replace the React Flow renderer (`ReactFlowGraph.tsx`) with a **Sigma.js v3 WebGL renderer** and add an **expand-on-demand interaction model** inspired by Obsidian's local graph paradigm:

- Graph starts with a small seed (top 20 entities by recency)
- Clicking a node fetches and reveals its direct neighbors from the backend
- Clicking an expanded node collapses it, hiding orphaned descendants
- Sigma's GPU-level frustum culling handles viewport virtualization natively

---

## Architecture

### Component Tree

```
KnowledgeGraphView (orchestrator — mostly unchanged)
  └── SigmaGraphCanvas (new renderer, replaces ReactFlowGraph)
        ├── useExpandCollapseGraph    (core expand/collapse state machine)
        ├── useGraphSeed              (fetches top-N seed nodes by recency)
        └── SigmaEventHandlers        (click/hover/context-menu wiring)
```

`SigmaEventHandlers` is a renderless React component that receives `{ graph, onNodeClick, onNodeDoubleClick, onNodeRightClick, onPaneClick }` props and wires Sigma's event emitter to those callbacks. It renders nothing and is mounted inside the `@react-sigma/core` context.

### New Files

| File | Purpose |
|------|---------|
| `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` | New renderer (replaces `ReactFlowGraph.tsx`); exports `SigmaGraphCanvas` component |
| `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` | Renderless component wiring Sigma events to callbacks |
| `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` | Core expand/collapse state machine |
| `src/renderer/src/hooks/domain/useGraphSeed.ts` | Seed node fetcher (top-N by recency) |
| `src/renderer/src/hooks/domain/useNeighborCount.ts` | Background badge fetcher (hidden neighbor count) |

### Modified Files

| File | Change |
|------|--------|
| `KnowledgeGraphView.tsx` | Swap `ReactFlowGraph` → `SigmaGraphCanvas` (component name matches file name); use `useGraphSeed` for initial state; remove `fetchShowAllGraphData` call path |
| `src/renderer/src/hooks/index.ts` | Export new hooks |

### Explicitly Untouched Files

All of: `GraphControls`, `GraphLegend`, `src/renderer/src/components/sidebar/GraphSidebar.tsx`, `NodeDetailsPanel`, `GraphStatsPanel`, `GraphLoadingState`, `GraphEmptyState`, `GraphExportButton`, `GraphLayoutSelector`, `GraphSizeWarning`, `EntityContextMenu`, `EntityDetailsModal`, `graphFilters.ts`, `knowledgeGraphHelpers.tsx`, `useGraphNavigation.ts`, all IPC handlers, services, repositories.

`ReactFlowGraph.tsx` is kept but no longer mounted; removed in a follow-up cleanup PR once migration is confirmed stable.

### New Dependencies

```json
"sigma": "^3.x",
"graphology": "^0.26.x",
"graphology-layout-force": "^0.x",
"graphology-layout-forceatlas2": "^0.x",
"@react-sigma/core": "^4.x"
```

---

## Expand/Collapse State Machine

The `graphology` Graph object is the single source of truth. Sigma reads from it reactively.

### Node Attributes

```typescript
interface SigmaNodeAttributes {
  label: string
  color: string            // from ENTITY_COLORS by entityType
  size: number             // seed nodes slightly larger
  hidden: boolean          // Sigma skips hidden nodes at GPU level
  expanded: boolean        // has this node been clicked to expand?
  depth: number            // hops from nearest seed node
  loadingNeighbors: boolean
  hiddenNeighborCount: number  // badge count (fetched in background)
  isSeed: boolean          // top-N initial nodes
  entityType: string
  entityId: string
  shouldDim: boolean
}
```

### Expand Flow

1. User clicks unexpanded node
2. Mark `loadingNeighbors: true` (spinner badge appears)
3. Call `window.kg.relation.network(nodeId, 1)` — fetch direct neighbors
4. For each neighbor returned:
   - If already in graphology graph → `graph.setNodeAttribute(id, 'hidden', false)`
   - If new → `graph.addNode(id, attrs)` with `hidden: false`
5. Edges returned by `kg:relation:network` are passed through the existing `applyGraphFilters()` function (from `graphFilters.ts`) before being added; only edges passing the active filter are added via `graph.mergeEdge(source, target, attrs)`
6. **Smart leaf auto-expand:** for each newly revealed node with `hiddenNeighborCount === 1`, immediately fetch its single neighbor (parallel, capped at 10 leaf auto-expands per click). This is **non-recursive** — leaf auto-expand runs only one additional level; nodes revealed by auto-expand are not themselves candidates for further auto-expand within the same click.
7. Mark node `expanded: true`, `loadingNeighbors: false`
8. Run partial force layout: 50 ticks, only new nodes repositioned, existing nodes pinned

### Collapse Flow

1. User clicks expanded node
2. Temporarily remove the collapsing node from consideration
3. Compute survivor set: run a reachability check from all seed nodes through visible (non-hidden) nodes. Any node reachable from a seed node stays visible. Any node NOT reachable from any seed node is an orphan. This is a post-collapse reachability check (uses the graph state after removing the collapsing node), not a greedy per-node check — this prevents false survivors when two orphaned nodes reference each other.
4. `graph.setNodeAttribute(id, 'hidden', true)` for all orphaned descendants
5. Mark node `expanded: false`
6. No layout re-run (positions preserved for potential re-expand)

### Seed Load (on mount)

```
1. Fetch top 20 contacts + top 5 companies by updated_at DESC
   (via existing kg:entity:getByType with lightweight: true)
2. Add all as graphology nodes (hidden: false, isSeed: true)
3. No edges on initial load — edges appear as nodes are expanded
4. Run initial force layout (100 ticks)
5. Background: call `kg:invoke('kg:relation:query', { from_entity_id: nodeId })` per seed node and use the returned array length as `hiddenNeighborCount` badge value. **Note:** a dedicated `kg:relation:count` IPC channel does not yet exist; `useNeighborCount` will use `kg:relation:query` with the node ID and count results. If query performance is a concern, a lightweight `kg:relation:count` handler should be added as a follow-up (out of scope for this feature).
```

---

## Node Visual Design

Sigma v3 custom node programs (WebGL + canvas label renderer):

| Layer | Detail |
|-------|--------|
| Filled circle | Color from `ENTITY_COLORS` by entityType (reuse existing map) |
| Initials text | Canvas label renderer, reuse `getNodeInitials()` logic |
| Selection ring | Animated pulse (shader uniform on selected node) |
| `+N` badge | Hidden neighbor count, top-right, shown on hover for unexpanded nodes |
| `−` badge | Collapse hint, shown on hover for expanded nodes |
| Loading spinner | While fetching neighbors |
| Seed glow | Slightly larger radius + subtle outer glow for the initial top-N nodes |

---

## Interaction Model

| Gesture | Action |
|---------|--------|
| Single click (unexpanded) | Expand — fetch & show neighbors |
| Single click (expanded) | Collapse — hide orphaned descendants |
| Single click (selected) | Deselect |
| Double click | Navigate to entity detail page |
| Right click | Context menu (View Details, Navigate — existing) |
| Hover | Tooltip (existing content reused) |
| Pane click | Deselect all, clear dimming |

**Dimming:** selecting a node dims all non-connected visible nodes (same logic as today, via `shouldDim` node attribute read by Sigma renderer).

---

## Performance Model

| Visible nodes | Expected behavior |
|---------------|------------------|
| 20–100 | Instant, smooth |
| 100–500 | Smooth; force layout ~200ms |
| 500–2,000 | Smooth rendering; layout runs in web worker |
| 2,000+ | Rendering still smooth; layout switches to static (no force) |

**Viewport virtualization:** Sigma's WebGL frustum culling is automatic. Nodes outside the visible viewport generate zero GPU draw calls. No `onlyRenderVisibleElements` flag needed.

**Force layout scope:** partial simulation on expand (only new nodes + their neighbors, 50 ticks, existing nodes pinned). Full simulation only on seed load (100 ticks). Beyond 2,000 visible nodes, layout switches to static (ForceAtlas2 with fixed iterations, run once).

---

## Data Flow

### What is Retired

- `fetchShowAllGraphData()` — no longer called; too heavy, replaced by lazy expand
- `calculateClusteredPositions()` / `calculateMultiHubPositions()` — replaced by force layout
- `MAX_GRAPH_CONTACTS = 200` cap — no longer needed

### What is Reused

- All IPC calls: `kg:relation:network`, `kg:entity:getByType`, `kg:invoke`
- `graphFilters.ts` — applied to edges as they are fetched on expand
- `transformRelationType()`, `formatRelationLabel()`
- `NodeDetailsPanel`, `GraphControls`, `GraphSidebar`, `GraphLegend`
- `ENTITY_COLORS`, `getNodeInitials()` — imported by Sigma renderer

---

## Testing Strategy

- **Unit tests** for `useExpandCollapseGraph`: orphan detection algorithm, smart leaf cap (max 10), expand/collapse toggle, seed load shape
- **Unit tests** for `useGraphSeed`: correct IPC calls, top-N by recency sort, fallback on empty result
- **Unit tests** for `useNeighborCount`: background fetch, badge count attribute setting
- **Integration test** for `KnowledgeGraphView`: mounts with seed, expand fires IPC, collapse hides nodes
- All existing `graphFilters.test.ts` tests pass unchanged

---

## Out of Scope

- 3D graph view (Reagraph) — future consideration
- Saved "home view" / configurable default seed — future enhancement
- Force layout web worker implementation — implement when 500+ node threshold is hit in practice
- Removing `ReactFlowGraph.tsx` — separate cleanup PR post-migration
