# Story 31.5: Updated Legend + Test Coverage

**Epic:** 31 — Graph Intelligence Layer
**Story ID:** 31-5
**Story Key:** 31-5-legend-and-tests
**Status:** ready-for-dev

---

## User Story

**As a** PersonalFLOW user reading the graph,
**I want** the legend to explain all visual encodings (edge types, bridge contacts, community halos),
**so that** I can decode what I'm seeing without prior knowledge of the system.

**As a** developer,
**I want** test coverage for all new analytics logic,
**so that** regressions in community detection, bridge marking, and degree sizing are caught automatically.

---

## Business Context

Stories 31.1–31.4 add significant visual complexity to the graph. Without a clear legend and test coverage, the new features are both unverifiable and unmaintainable. This story completes Epic 31.

---

## Acceptance Criteria

### AC1: Legend shows edge types

- **Given** the legend panel is open
- **Then** it shows:
  - Works at (current) — teal solid line
  - Works at (former) — teal faded line
  - Tagged with — pink dashed line
  - Knows / social — gray dotted line

### AC2: Legend shows analytics indicators

- **Then** it also shows:
  - Bridge contact — amber glow ring icon
  - Community halo — dashed circle icon with color swatch

### AC3: Legend toggle wiring

- **Given** the user clicks a legend item
- **When** `onFilterChange` is called on `GraphLegend`
- **Then** `filterOptions` in `KnowledgeGraphView` updates accordingly
- **And** the graph filter-as-lens updates instantly (existing mechanism)
- **And** the clicked legend item shows active state

### AC4: Test coverage

All new logic in `useExpandCollapseGraph.ts` is covered:

- After expand: nodes have `communityId` attribute set (not undefined)
- Nodes above betweenness threshold have `isBridge: true`; others have `isBridge: false`
- Node `size` is within clamped range: Contact [8,22], Company [14,28], Tag = 8
- All 3 `mergeEdge` call sites produce edges with `isCurrent` attribute
- `resetToSeedView` re-triggers community detection and bridge marking

---

## Implementation Notes

**`GraphLegend.tsx` new props:**

```typescript
interface GraphLegendProps {
  filterOptions?: GraphFilterOptions; // read — show active state
  onFilterChange?: (opts: GraphFilterOptions) => void; // write — calls up to parent
}
```

**Edge type legend items** — use inline SVG lines to show color + weight visually:

```html
<svg width="24" height="4">
  <line x1="0" y1="2" x2="24" y2="2" stroke="#10b981" stroke-width="2.5" />
</svg>
Works at (current)
<svg width="24" height="4">
  <line
    x1="0"
    y1="2"
    x2="24"
    y2="2"
    stroke="#10b981"
    stroke-width="1.5"
    opacity="0.35"
  />
</svg>
Works at (former)
<svg width="24" height="4">
  <line
    x1="0"
    y1="2"
    x2="24"
    y2="2"
    stroke="#ec4899"
    stroke-width="2"
    stroke-dasharray="5,3"
  />
</svg>
Tagged with
<svg width="24" height="4">
  <line
    x1="0"
    y1="2"
    x2="24"
    y2="2"
    stroke="#94a3b8"
    stroke-width="1.5"
    stroke-dasharray="2,3"
  />
</svg>
Knows
```

**`KnowledgeGraphView.tsx`** — pass `filterOptions` and handler to legend:

```typescript
<GraphLegend
  filterOptions={filterOptions}
  onFilterChange={setFilterOptions}
/>
```

**Test stubs** (`useExpandCollapseGraph.test.ts`):

```typescript
it('assigns communityId to nodes after expand', ...)
it('marks top-10% betweenness nodes as isBridge', ...)
it('sizes Contact nodes within [8, 22] range', ...)
it('sizes Company nodes within [14, 28] range', ...)
it('preserves Tag node size at 8', ...)
it('stores isCurrent on seed edges', ...)
it('stores isCurrent on expandNode edges', ...)
it('stores isCurrent on leaf auto-expand edges', ...)
it('re-runs community detection on resetToSeedView', ...)
```

---

## Files to Modify

- `src/renderer/src/components/RelationshipGraph/GraphLegend.tsx`
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx`
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts`

## Verification

1. Open graph → legend shows all edge types with correct visual indicators
2. Click "Works at" in legend → only teal edges highlighted
3. Click bridge indicator → bridge nodes highlighted
4. `npm test -- useExpandCollapseGraph` passes with all new assertions
5. `npm run typecheck && npm run lint` pass
