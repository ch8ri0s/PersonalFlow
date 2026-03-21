# Story 31.1: Edge Visual Encoding + isCurrent Propagation

**Epic:** 31 — Graph Intelligence Layer
**Story ID:** 31-1
**Story Key:** 31-1-edge-visual-encoding
**Status:** ready-for-dev

---

## User Story

**As a** PersonalFLOW user reading the Sigma graph,
**I want** edges to visually communicate their relationship type at a glance,
**so that** I can immediately distinguish employment from tag membership from social connections without hovering or filtering.

---

## Business Context

Currently all edges render as identical gray lines (`#94a3b8`, 1px). A `works_at` edge looks the same as a `tagged_with` edge. Users cannot read the graph's meaning without active filtering. This story adds redundant visual encoding (color + weight) to every edge, and propagates the `isCurrent` flag needed for former-employment differentiation.

---

## Acceptance Criteria

### AC1: isCurrent stored on graphology edges

- **Given** seed edge population, expandNode, or leaf auto-expand runs
- **When** `mergeEdge` is called for a `works_at` edge
- **Then** the graphology edge attribute `isCurrent` is set correctly:
  - Seed population (NetworkEdge): `edge.isCurrent ?? true`
  - expandNode (GraphEdge from `networkEdgeToGraphEdge`): `edge.data?.isCurrent ?? true`
  - Leaf auto-expand (NetworkEdge): `le.isCurrent ?? true`

### AC2: Edge color and weight by relation type

- **Given** the graph is rendered
- **When** `edgeReducer` processes an edge
- **Then** it returns the following visual properties:

  | relationType     | isCurrent | color     | size | opacity |
  | ---------------- | --------- | --------- | ---- | ------- |
  | `works_at`       | true      | `#10b981` | 2.5  | 1.0     |
  | `works_at`       | false     | `#10b981` | 1.5  | 0.35    |
  | `tagged_with`    | —         | `#ec4899` | 2.0  | 1.0     |
  | `knows` / social | —         | `#94a3b8` | 1.5  | 0.7     |
  | unknown          | —         | `#64748b` | 1.0  | 0.6     |

### AC3: Dependencies installed

- `graphology-metrics` and `graphology-utils` added to `package.json` (used by stories 31.3 and 31.4)
- `npm run typecheck` passes

---

## Implementation Notes

**`useExpandCollapseGraph.ts` — 3 mergeEdge call sites:**

```typescript
// ~line 359 seed population (NetworkEdge)
graph.mergeEdge(edge.from, edge.to, {
  relationType: edge.relationType,
  label: edge.relationType.replace(/_/g, ' '),
  hidden: false,
  isCurrent: edge.isCurrent ?? true, // ADD
});

// ~line 623 expandNode (GraphEdge — note .data.isCurrent)
graph.mergeEdge(fe.from, fe.to, {
  relationType: fe.relationType,
  label: fe.relationType.replace(/_/g, ' '),
  hidden: false,
  isCurrent: fe.data?.isCurrent ?? true, // ADD
});

// ~line 710 leaf auto-expand (NetworkEdge)
graph.mergeEdge(le.from, le.to, {
  relationType: le.relationType,
  label: le.relationType.replace(/_/g, ' '),
  hidden: false,
  isCurrent: le.isCurrent ?? true, // ADD
});
```

**`SigmaGraphCanvas.tsx` — edgeReducer:**

```typescript
edgeReducer: (edge, edgeData) => {
  const res: Partial<EdgeDisplayData> = { ...edgeData };
  const relationType = edgeData.relationType as string | undefined;
  const isCurrent = (edgeData.isCurrent as boolean) ?? true;

  if (relationType === 'works_at') {
    res.color = '#10b981';
    res.size = isCurrent ? 2.5 : 1.5;
    res.hidden = edgeData.hidden as boolean;
    if (!isCurrent) res.color = '#10b98166'; // teal at 40% via hex alpha
  } else if (relationType === 'tagged_with') {
    res.color = '#ec4899';
    res.size = 2.0;
  } else if (relationType === 'knows') {
    res.color = '#94a3b8';
    res.size = 1.5;
  } else {
    res.color = '#64748b';
    res.size = 1.0;
  }
  // existing filter-as-lens hidden logic remains unchanged
  return res;
},
```

---

## Files to Modify

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts`
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`
- `package.json`

## Verification

1. Open graph mode, expand a contact with `works_at` → teal thick edge
2. Expand a contact with former employment → faded teal thin edge
3. Tag node connected via `tagged_with` → pink edge
4. `npm run typecheck && npm run lint` pass
