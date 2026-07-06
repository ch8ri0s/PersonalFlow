# Story 31.4: Bridge Highlighting + Node Degree Sizing

**Epic:** 31 — Graph Intelligence Layer
**Story ID:** 31-4
**Story Key:** 31-4-bridge-highlighting-degree-sizing
**Status:** ready-for-dev

---

## User Story

**As a** PersonalFLOW user reading the graph,
**I want** bridge contacts (connectors between communities) to stand out visually, and well-connected contacts to appear larger,
**so that** I can immediately identify the most strategically important people in my network.

---

## Business Context

Bridge contacts are the people who connect otherwise separate social clusters. Betweenness centrality measures this mathematically. Node degree sizing gives a quick visual signal of "importance" without requiring interaction. Together these two signals make the graph's structure legible at a glance.

---

## Acceptance Criteria

### AC1: Bridge nodes detected

- **Given** the graph has visible nodes and community IDs assigned (story 31.3)
- **When** betweenness centrality is computed after each layout
- **Then** nodes in the top 10% by betweenness score (or score > 0.15) have `isBridge: true` in graphology attributes
- **And** all other nodes have `isBridge: false`

### AC2: Bridge visual encoding

- **Given** a node has `isBridge: true`
- **When** `nodeReducer` processes it
- **Then** an amber glow ring is rendered behind the node:
  - Outer circle at 1.8× node size, fill `#f59e0b` at 25% opacity
- **And** any edge where at least one endpoint `isBridge: true` renders in amber (`#f59e0b`)

### AC3: Bridge tooltip

- **Given** a bridge node is selected (NodeDetailsPanel opens)
- **Then** a "Connects N communities" label appears in the panel
- **Where** N = number of distinct `communityId` values among the node's direct neighbors

### AC4: Node degree sizing

- **Given** any visible node (graphology `hidden: false` edges counted)
- **When** degree sizing runs after layout
- **Then** node sizes follow:
  - Contact: `size = clamp(8 + degree × 1.5, 8, 22)`
  - Company: `size = clamp(14 + degree × 0.8, 14, 28)`
  - Tag: fixed `8` (unchanged)

---

## Implementation Notes

**Betweenness centrality** (in `useExpandCollapseGraph.ts`):

```typescript
import betweennessCentrality from 'graphology-metrics/centrality/betweenness';

function markBridges(graph: MultiGraph) {
  const scores = betweennessCentrality(graph);
  const values = Object.values(scores);
  const threshold = Math.max(
    0.15,
    values.sort((a, b) => b - a)[Math.floor(values.length * 0.1)] ?? 0
  );
  graph.forEachNode((id) => {
    graph.setNodeAttribute(id, 'isBridge', (scores[id] ?? 0) >= threshold);
  });
}
```

**Degree sizing** (in `useExpandCollapseGraph.ts`):

```typescript
function applyDegreeSizing(graph: MultiGraph) {
  graph.forEachNode((id, attrs) => {
    if (attrs.entityType === 'Tag') return;
    const degree = graph
      .edges(id)
      .filter((e) => !graph.getEdgeAttribute(e, 'hidden')).length;
    const base = attrs.entityType === 'Company' ? 14 : 8;
    const multiplier = attrs.entityType === 'Company' ? 0.8 : 1.5;
    const max = attrs.entityType === 'Company' ? 28 : 22;
    graph.setNodeAttribute(
      id,
      'size',
      Math.min(Math.max(base + degree * multiplier, base), max)
    );
  });
}
```

**Bridge glow in nodeReducer** (`SigmaGraphCanvas.tsx`):

```typescript
if (nodeData.isBridge) {
  res.size = (nodeData.size as number) * 1.8; // outer glow circle
  res.color = '#f59e0b26'; // amber 15% — background halo
  // actual node rendered on top via zIndex
}
```

> Note: Sigma renders one shape per node. For the glow effect, use `res.borderColor` / `res.borderSize` if the node program supports it, or add a second SVG circle in the halo overlay (same mechanism as community halos).

**Bridge edges in edgeReducer** — check `graph.getNodeAttribute(source, 'isBridge') || graph.getNodeAttribute(target, 'isBridge')`.

---

## Files to Modify

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts`
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`
- `src/renderer/src/components/RelationshipGraph/NodeDetailsPanel.tsx` (or equivalent)

## Verification

1. Open graph with a known bridge contact → amber glow visible
2. Select bridge node → "Connects N communities" shown in details panel
3. Expand multiple nodes → highly-connected contacts appear visibly larger
4. Company hubs appear larger than leaf contacts
5. `npm run typecheck && npm run lint` pass
