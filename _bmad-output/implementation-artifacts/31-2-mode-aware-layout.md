# Story 31.2: Mode-Aware Layout (Hub-Spoke + Layered)

**Epic:** 31 — Graph Intelligence Layer
**Story ID:** 31-2
**Story Key:** 31-2-mode-aware-layout
**Status:** ready-for-dev

---

## User Story

**As a** PersonalFLOW user switching between All/Work and Tags graph views,
**I want** the graph layout to reorganize itself to best represent the active relationship mode,
**so that** org structure reads as company gravity wells and tag memberships read as clear layered bands.

---

## Business Context

The force layout currently treats all nodes equally. Company nodes should be gravity wells that contacts orbit (hub-spoke for All/Work mode). When viewing tags, a layered layout (Tags → Contacts → Companies) makes cross-layer connections instantly readable. Mode is inferred from the existing `filterOptions` — no new fields needed.

---

## Acceptance Criteria

### AC1: All/Work mode — company gravity

- **Given** `filterOptions` does NOT include `tagged_with` in `filterByRelationType`
- **When** the layout runs
- **Then** company nodes have `mass: 5` in force layout settings (contacts orbit them)
- **And** the visual result is contacts clustered around their employer companies

### AC2: Tags mode — layered bands

- **Given** `filterOptions.filterByRelationType` includes `'tagged_with'`
- **When** the layout runs
- **Then** nodes are pre-assigned Y coordinates by entity type:
  - Tag entities: `y = 0.15 × graphHeight`
  - Contact entities: `y = 0.50 × graphHeight`
  - Company entities: `y = 0.85 × graphHeight`
- **And** nodes within each band are spread horizontally via repulsion
- **And** no node leaves its Y band

### AC3: Layout re-runs on mode switch

- **Given** the user has an expanded graph
- **When** they switch filter mode (e.g. All → Tags)
- **Then** layout re-runs with the new mode parameters
- **And** existing expansion state is preserved (nodes not re-fetched)

---

## Implementation Notes

**Mode detection** (no new field on `GraphFilterOptions`):

```typescript
const isTagsMode =
  filterOptions?.filterByRelationType?.includes('tagged_with') ?? false;
```

**All/Work layout** — pass to `graphology-layout-force`:

```typescript
forceLayout(graph, {
  settings: { attraction: 0.0005, repulsion: 0.1, gravity: 0.0001 },
  getEdgeWeight: () => 1,
  // company nodes: set attribute mass=5 before running
});
// Pre-set: graph.forEachNode((id, attrs) => {
//   graph.setNodeAttribute(id, 'mass', attrs.entityType === 'Company' ? 5 : 1);
// });
```

**Tags layered layout** — two-step approach (graphology-layout-force does not support axis-constrained repulsion natively):

```typescript
// Step 1: assign Y bands
const Y_BANDS = { Tag: 0.15, Contact: 0.5, Company: 0.85 };
graph.forEachNode((id, attrs) => {
  const band = Y_BANDS[attrs.entityType as keyof typeof Y_BANDS] ?? 0.5;
  graph.setNodeAttribute(id, 'y', band * GRAPH_HEIGHT);
  graph.setNodeAttribute(id, 'isNodeFixed', true);
});

// Step 2: horizontal repulsion per band
const bandGroups: Record<string, string[]> = {
  Tag: [],
  Contact: [],
  Company: [],
};
graph.forEachNode((id, attrs) => {
  const band = attrs.entityType as string;
  if (bandGroups[band]) bandGroups[band].push(id);
});
for (const ids of Object.values(bandGroups)) {
  spreadHorizontally(graph, ids); // simple O(n²) push-apart on X
}
```

---

## Files to Modify

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts`

## Verification

1. Open graph in All mode → companies visually act as hubs with contacts orbiting
2. Switch to Tags filter → 3 clear horizontal bands appear (Tags top, Contacts middle, Companies bottom)
3. Expand a node in Tags mode → new nodes appear in correct band
4. `npm run typecheck && npm run lint` pass
