# Story 31.3: Community Halos (Louvain)

**Epic:** 31 — Graph Intelligence Layer
**Story ID:** 31-3
**Story Key:** 31-3-community-halos
**Status:** ready-for-dev

---

## User Story

**As a** PersonalFLOW user exploring the graph,
**I want** tight-knit groups of contacts to be visually enclosed in a soft halo,
**so that** I can immediately see which people form a community (e.g. ex-colleagues, investor network) without manually exploring each node.

---

## Business Context

Social clusters are one of the three primary patterns the graph should reveal. The Louvain community detection algorithm finds densely connected subgroups automatically. Halos are rendered as an SVG overlay (not WebGL) so they support transparency and styled borders without a custom Sigma program.

---

## Acceptance Criteria

### AC1: Communities detected after expand

- **Given** the graph has 3+ visible nodes with edges
- **When** an expand/collapse or `resetToSeedView` completes
- **Then** Louvain is run on an undirected projection of the visible graph
- **And** each node has `communityId: number` set in its graphology attributes
- **And** nodes in communities of size 1 have no halo rendered

### AC2: Halos rendered correctly

- **Given** communities are detected
- **When** the SVG overlay renders
- **Then** each community of size ≥ 2 has a bounding ellipse with 20px padding
- **And** the ellipse uses a consistent color from the palette per community ID
- **And** fill opacity is 8%, stroke opacity is 20%, stroke-dasharray is "5,3"
- **And** the SVG is absolutely positioned over the Sigma canvas with `pointerEvents: none`

### AC3: Halos stay in sync with camera

- **Given** halos are rendered
- **When** the user zooms or pans the graph
- **Then** halos reposition correctly using `sigma.graphToViewport()` coordinates
- **And** the subscription is torn down on component unmount (no memory leak)

### AC4: Tags mode — no halos

- **Given** Tags mode is active (layered layout)
- **Then** community halos are NOT rendered (the layered bands provide the visual grouping)

---

## Implementation Notes

**Install**: `npm install graphology-communities-louvain`

**Community detection** (in `useExpandCollapseGraph.ts`, called after each layout):

```typescript
import louvain from 'graphology-communities-louvain';
import { toUndirected } from 'graphology-utils/undirected';

function detectCommunities(graph: MultiGraph) {
  const undirected = toUndirected(graph);
  const communities = louvain(undirected); // { nodeId: communityId }
  graph.forEachNode((id) => {
    graph.setNodeAttribute(id, 'communityId', communities[id] ?? -1);
  });
}
```

**SVG halo overlay** (in `SigmaCanvasInner`):

- Add `<svg>` element as sibling to the Sigma canvas `<div>`, absolutely positioned, `pointerEvents: none`
- `redrawHalos()` function: group nodes by `communityId`, for each group call `sigma.graphToViewport({x, y})` per node, compute bounding box + 20px padding, draw `<ellipse>`
- Subscribe: `sigmaRef.current.on('afterRender', redrawHalos)` inside Sigma setup effect
- Teardown: `sigmaRef.current.off('afterRender', redrawHalos)` in cleanup

**Community color palette** (10 colors, cycle by communityId % 10):

```typescript
const COMMUNITY_COLORS = [
  '#3b82f6',
  '#8b5cf6',
  '#f59e0b',
  '#10b981',
  '#ec4899',
  '#06b6d4',
  '#f97316',
  '#84cc16',
  '#a855f7',
  '#14b8a6',
];
```

---

## Files to Modify

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` (detectCommunities, call after layout)
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` (SVG overlay, afterRender subscription)
- `package.json` (add `graphology-communities-louvain`)

## Verification

1. Open graph with 10+ contacts → soft colored halos appear around clusters
2. Zoom in/out → halos track correctly
3. Switch to Tags mode → halos disappear
4. Expand a node → halos update to reflect new communities
5. `npm run typecheck && npm run lint` pass
