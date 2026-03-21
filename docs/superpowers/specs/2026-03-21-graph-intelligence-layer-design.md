# Graph Intelligence Layer — Design Spec
_Date: 2026-03-21 · Status: Approved_

## Context

The Sigma graph currently renders nodes and edges with uniform visual encoding: all edges are gray lines, node sizes are fixed by entity type (Contact=10, Company=14), and the force layout treats all nodes equally. This produces two pain points:

- **Hairball / overloaded**: when edges exist they tangle in the center with no visual hierarchy
- **Isolated blobs**: when connections are sparse, the graph opens as disconnected dots with no clear entry point

The goal is a graph that **explains itself** — where visual structure reveals social clusters, bridge contacts, and org hierarchy without the user having to filter or explore first.

---

## Design Goals

1. Spot **social clusters** (tight-knit groups of mutually-connected people)
2. Identify **bridge contacts** (people who connect otherwise separate groups)
3. Read **org structure** (who works where, company as gravity well)
4. Avoid hairballs and lines-of-dots — structure should emerge from the data

---

## Six Visual Layers

### 1. Mode-Aware Layout

Two distinct layout strategies, selected by the active view mode:

**All / Work mode** — hub-spoke with company gravity:
- Force layout runs with company nodes assigned a high `mass` multiplier (5×) so contacts orbit them
- Contacts employed at the same company naturally cluster around it
- Unconnected contacts pushed to the periphery

**Tags mode** — layered / stratified:
- Nodes positioned by Y-band: Tags at top (y ≈ 0.1), Contacts in middle (y ≈ 0.5), Companies at bottom (y ≈ 0.9)
- X positions distributed within each band by force repulsion
- Cross-layer edges (tag→contact, contact→company) become readable vertical lines
- Layout re-runs when mode switches

Implementation: extend `useExpandCollapseGraph` — detect active mode from `filterOptions` by checking `filterOptions?.filterByRelationType?.includes('tagged_with')` (do NOT add a new `mode` field to `GraphFilterOptions`; infer Tags mode from the existing filter).

**All/Work mode**: Pass company nodes a high `mass` multiplier (5) to `graphology-layout-force` settings so contacts orbit them. Standard force layout runs normally.

**Tags mode layered layout**: `graphology-layout-force` does not support axis-constrained repulsion natively. Use this two-step approach:
1. Assign Y coordinates directly to node attributes based on entity type before running layout: Tags → `y = 0.15`, Contacts → `y = 0.50`, Companies → `y = 0.85`. Scale to graph coordinate space (multiply by canvas height).
2. Run force layout with `isNodeFixed` set to `true` for all nodes, then apply only a horizontal repulsion pass: iterate nodes in the same Y-band and push them apart on X. A simple O(n²) pass over each band (max ~25 nodes per band) is sufficient.
3. After layout, store final positions in graphology. Sigma re-renders automatically.

### 2. Community Halos (Louvain)

Auto-detected communities rendered as soft translucent background ellipses:

- Run Louvain community detection (`graphology-communities-louvain`) on the current visible graph after each expand/collapse. Louvain requires an undirected graph — first project using `toUndirected(graph)` from `graphology-utils` before passing to the algorithm. Assign each community a color from a fixed palette (blue, purple, orange, teal, rose…) and store `communityId` on each node attribute.
- Render halos as an absolutely-positioned `<svg>` overlay that sits on top of the Sigma `<canvas>` in the same container div, with `pointerEvents: none` so it doesn't intercept mouse events.
- **Coordinate conversion**: node positions are in graph-space; convert to viewport/DOM coordinates using `sigma.graphToViewport(node)` before drawing. Subscribe to Sigma's `'afterRender'` event to reposition halos on every camera move (zoom/pan/reset). Tear down the subscription when the component unmounts.
- Halo geometry: bounding ellipse around all nodes in a community, with 20px padding. Filled with community color at 8% opacity, stroked at 20% opacity, dashed border (stroke-dasharray 5,3).
- Re-compute and re-render on every expand/collapse and `resetToSeedView` operation.
- Communities of size 1 (isolated nodes) get no halo.

### 3. Bridge Contact Highlighting

Contacts with high betweenness centrality rendered with an amber glow ring:

- Compute betweenness centrality (`graphology-metrics/centrality/betweenness`) after each layout
- Nodes exceeding a threshold (top 10% or betweenness > 0.15) are marked `isBridge: true` in graph attributes
- Visual: amber (`#f59e0b`) outer glow ring rendered via Sigma's custom node program or node reducer (add a larger faint circle behind the node)
- Tooltip / NodeDetailsPanel shows "Connects N communities" when `isBridge: true`
- Bridge edges rendered with amber dashed style when **at least one** endpoint is a bridge node (not both — a bridge's edges to non-bridge contacts should still be highlighted)

### 4. Node Sizing by Degree

Node radius scales continuously with visible connection count:

- After each layout, count each node's visible edges — specifically edges where the graphology `hidden` attribute is `false` (graph-level hidden, not filter-lens hidden which only affects the renderer). This is consistent with how `countVisibleNodes` works in the existing hook.
- Apply: `size = clamp(8 + degree * 1.5, 8, 22)` for Contact nodes
- Company nodes: `size = clamp(14 + degree * 0.8, 14, 28)` (retain type bonus)
- Tag nodes: fixed at 8px (they're structural, not informational hubs)
- Update `size` attribute in graphology graph; Sigma re-renders automatically

### 5. Color + Style Edge Encoding

Each relation type gets a distinct color **and** dash pattern (redundant encoding for clarity):

| Relation type | Color | Style | Width |
|---|---|---|---|
| `works_at` (current) | `#10b981` teal | solid | 2.5px |
| `works_at` (former) | `#10b981` teal | long-dash, 40% opacity | 1.5px |
| `tagged_with` | `#ec4899` pink | dashed (5,3) | 2px |
| `knows` / social | `#94a3b8` slate | dotted (2,3) | 1.5px |
| other / unknown | `#64748b` gray | solid | 1px |

Implementation: `isCurrent` must be propagated from `NetworkEdge` through **all three `mergeEdge` call sites** in `useExpandCollapseGraph.ts`:
- Line ~359: seed edge population (`edge.isCurrent ?? true`)
- Line ~623: `expandNode` filtered edges (`edge.isCurrent ?? true`)
- Line ~710: leaf auto-expand (`edge.isCurrent ?? true`)

The property path differs per call site — use the correct access pattern for each:
- Line ~359 (seed population): `NetworkEdge` → `isCurrent: edge.isCurrent ?? true`
- Line ~623 (expandNode): `GraphEdge` (produced by `networkEdgeToGraphEdge`) → `isCurrent: edge.data?.isCurrent ?? true`
- Line ~710 (leaf auto-expand): `NetworkEdge` → `isCurrent: le.isCurrent ?? true`

Store it as a graphology edge attribute: `mergeEdge(from, to, { relationType, label, hidden: false, isCurrent: <see above> })`.

Then update `edgeReducer` in `SigmaGraphCanvas.tsx` to read both `relationType` and `isCurrent` from edge attributes and return appropriate `color` and `size`. Sigma's built-in WebGL renderer does not support dashed lines natively — differentiate former employment visually using reduced opacity (0.35) and thinner width (1.5px) rather than dashes. Dashed lines apply only to the SVG halo overlay layer where SVG stroke-dasharray is available.

### 6. Updated Legend

`GraphLegend.tsx` updated to reflect all visual encodings:

**Node types** (existing):
- Contact (blue circle), Company (green circle, larger), Tag (pink circle)
- Bridge contact (amber glow ring indicator)

**Edge types** (new):
- Works at current (teal solid)
- Works at former (teal faded dashed)
- Tagged with (pink dashed)
- Knows / social (gray dotted)

**Graph analytics** (new):
- Community halo (dashed ring with color swatch)

Legend items are toggle-able: clicking a legend item calls an `onFilterChange` callback prop (new) that updates `filterOptions` in the parent `KnowledgeGraphView`. `GraphLegend` receives the current `filterOptions` as a read prop to show active state. This is consistent with how the existing filter panel works — `GraphLegend` does not own filter state, it calls up to the parent.

---

## Data Flow

```
useGraphSeed
  └─ fetch top 20 contacts + 5 companies
       └─ useExpandCollapseGraph
            ├─ [on seed load / expand] run Louvain → assign community IDs
            ├─ [on seed load / expand] run betweenness → mark bridges
            ├─ [on seed load / expand] compute degrees → update node sizes
            ├─ [on mode change] re-run layout with mode-specific params
            └─ syncMirror() → SigmaCanvasInner re-renders
                 ├─ nodeReducer: applies size, color, bridge glow
                 ├─ edgeReducer: applies color + style by relationType
                 └─ SVG halo overlay: draws community ellipses
```

---

## Libraries Required

| Library | Purpose | Already installed? |
|---|---|---|
| `graphology-communities-louvain` | Community detection | No — add |
| `graphology-metrics` | Betweenness centrality | No — add |
| `graphology-utils` | `toUndirected()` projection for Louvain — import as `import { toUndirected } from 'graphology-utils/undirected'` | No — add |
| `graphology-layout-force` | Force layout (existing) | Yes |

---

## Critical Files

| File | Change |
|---|---|
| `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` | Mode-aware layout; store `isCurrent` at all 3 `mergeEdge` sites; add Louvain, betweenness, degree sizing; re-run analytics on `resetToSeedView` |
| `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` | Update nodeReducer + edgeReducer for visual encoding; add SVG halo overlay with `sigma.graphToViewport()` + `afterRender` subscription |
| `src/renderer/src/components/RelationshipGraph/GraphLegend.tsx` | Add edge type + analytics legend items; add `onFilterChange` callback prop + `filterOptions` read prop |
| `package.json` | Add `graphology-communities-louvain`, `graphology-metrics`, `graphology-utils` |

---

## Out of Scope

- Tags mode does NOT use community halos (layered structure is the visual organiser)
- No new IPC channels — all analytics run client-side on the graphology graph
- No web worker for analytics (graph stays under 500 nodes in typical use)
- No user-configurable thresholds for bridge detection (use sensible defaults)

---

## Verification

1. Open graph mode — confirm company nodes act as gravity wells in All mode
2. Switch to Tags mode — confirm layered bands appear (Tags top, Contacts middle, Companies bottom)
3. Expand a node with known community ties — confirm halo appears around the cluster
4. Identify a known bridge contact — confirm amber glow ring renders
5. Hover a bridge node — tooltip shows "Connects N communities"
6. Inspect edges — confirm teal solid for works_at, pink dashed for tagged_with, gray dotted for social
7. Expand many nodes — confirm node sizes vary by degree
8. Open Legend — confirm all new edge types and analytics indicators appear
9. `npm run typecheck && npm run lint` — must pass
10. Run affected tests: `useExpandCollapseGraph.test.ts` — must include:
    - After expand: nodes have `communityId` assigned
    - Nodes above betweenness threshold have `isBridge: true`
    - Node `size` is within clamped range after degree sizing
    - Edges from `mergeEdge` carry `isCurrent` attribute
    - `resetToSeedView` re-triggers community/bridge recomputation
