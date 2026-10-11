# Story 30.4: Real Sigma WebGL Canvas

**Epic:** 30 — Interactive Knowledge Graph (Sigma.js Migration)
**Story ID:** 30-4
**Story Key:** 30-4-real-sigma-webgl-canvas
**Status:** done
**Created:** 2026-03-21
**Author:** BMad Story Context Engine

---

## User Story

**As a** PersonalFLOW user with `experimental.sigmaGraph` enabled,
**I want** the Knowledge Graph to render using the real Sigma.js WebGL canvas,
**so that** I get a performant, Obsidian-like interactive graph with hover-to-highlight-neighbors, node dragging, and smooth camera zoom/pan — instead of the current ReactFlow HTML bridge.

---

## Business Context

Phase 1 (Stories 30.1–30.3) built a complete graphology-based data model with expand/collapse, undo, dimming, and all UX polish — but rendered everything through a ReactFlow HTML bridge. This was intentional to validate the data model before committing to the Sigma canvas.

Phase 2 replaces the ReactFlow bridge inside `SigmaCanvasInner` with the real Sigma.js WebGL renderer. This is the payoff: the full Obsidian-like graph experience that was the original goal of Epic 30.

**ReactFlow bridge is kept as fallback** in `SigmaErrorBoundary` — it is NOT removed from `SigmaGraphCanvas.tsx`.

---

## Acceptance Criteria

### AC1: Real Sigma WebGL rendering replaces ReactFlow bridge

- **Given** `experimental.sigmaGraph = true` and seed nodes are available
- **When** `SigmaCanvasInner` mounts
- **Then** a Sigma WebGL renderer is created using the existing graphology `graph` instance (from `useExpandCollapseGraph`) — NO ReactFlowGraph inside `SigmaCanvasInner`
- **And** nodes render as WebGL circles with their graphology `color`, `size`, `label` attributes
- **And** existing `ReactFlowGraph` fallback in `SigmaErrorBoundary` is preserved unchanged

### AC2: Hover highlights neighbors, dims rest (Obsidian-style)

- **Given** the sigma canvas is active
- **When** user hovers a node
- **Then** the hovered node and its direct neighbors remain at full opacity/color
- **And** all other nodes are dimmed (gray `#ccc`, label hidden)
- **And** edges not connected to the hovered node are hidden
- **When** mouse leaves the node
- **Then** all nodes/edges return to full color

### AC3: Node drag

- **Given** the sigma canvas is active
- **When** user presses down on a node and drags
- **Then** the node follows the mouse cursor
- **And** the force layout is paused while dragging (node is "pinned")
- **When** mouse is released
- **Then** the dragged node is unpinned and force layout resumes

### AC4: Click expand/collapse wired to Sigma events

- **Given** the sigma canvas is active
- **When** user clicks a node
- **Then** `expandCollapse.handleNodeClick(nodeId)` is called (existing logic)
- **And** the existing expand/collapse + BFS + mirror state logic works exactly as in Phase 1

### AC5: Double-click navigates (Sigma event)

- **Given** the sigma canvas is active
- **When** user double-clicks a node
- **Then** `navigateToEntity(nodeId, entityType)` is called (existing logic)

### AC6: Right-click opens context menu (Sigma event)

- **Given** the sigma canvas is active
- **When** user right-clicks a node
- **Then** `EntityContextMenu` opens at the correct screen coordinates (viewport coords, not graph coords)

### AC7: Stage click clears dimming (Sigma event)

- **Given** a node is selected/dimming is active
- **When** user clicks the empty canvas background
- **Then** `clearAllDimming()` is called and context menu is dismissed

### AC8: Camera controls wired to Sigma camera

- **Given** the sigma canvas is active
- **When** user clicks Zoom In / Zoom Out / Reset buttons in `GraphControls`
- **Then** `sigma.getCamera().animatedZoom()` / `sigma.getCamera().animatedUnzoom()` / `sigma.getCamera().animatedReset()` are called
- **Note**: Built-in Sigma mouse wheel zoom and drag-to-pan work automatically (no extra code needed)

### AC9: Keyboard undo still works

- **Given** the sigma canvas is active
- **When** user presses Cmd+Z / Ctrl+Z
- **Then** `expandCollapse.handleUndo()` is called (via existing `SigmaEventHandlers` — no change)

### AC10: graphologyToGraphData bridge is removed

- **Given** the Sigma canvas is now the renderer
- **Then** `graphologyToGraphData()` is no longer called in the hot render path
- **And** the `SigmaEventHandlers` component no longer needs to receive a `graph` prop for non-keyboard purposes

### AC11: Tests pass

- **Given** the implementation is complete
- **Then** `npm run typecheck` passes with 0 errors
- **And** `npm run lint` passes with 0 errors/warnings in changed files
- **And** existing tests in `KnowledgeGraphView.sigma.test.tsx` still pass (or are updated to match new behavior)

---

## Technical Requirements

### Key Constraint: `@react-sigma/core` vs Raw Sigma

**Use raw `sigma` directly** (not `@react-sigma/core` hooks like `useSigma()`) inside `SigmaCanvasInner`.

**Reason**: `@react-sigma/core`'s `<SigmaContainer>` sets up its own React context and creates a sigma instance internally — this conflicts with our pattern of having the graphology graph owned by `useExpandCollapseGraph`. We need to pass our existing graph to sigma directly:

```ts
import Sigma from 'sigma';
const renderer = new Sigma(graph, containerRef.current, { settings });
```

`@react-sigma/core` is still in `package.json` for type imports if needed.

### Sigma Instance Lifecycle

- Create sigma in `useEffect` on mount, with `graph` and `containerRef.current`
- Destroy with `renderer.kill()` in cleanup
- Re-create when `graph` identity changes (i.e., when seedNodes changes → graph is re-created by `useMemo` in `useExpandCollapseGraph`)
- Store sigma ref in `useRef<Sigma | null>`

```ts
const sigmaRef = useRef<Sigma | null>(null);

useEffect(() => {
  if (!containerRef.current) return;
  const renderer = new Sigma(graph, containerRef.current, {
    minCameraRatio: 0.1,
    maxCameraRatio: 10,
    renderEdgeLabels: false,
    labelThreshold: 6, // only show labels when zoomed in
  });
  sigmaRef.current = renderer;
  // ... wire events
  return () => {
    renderer.kill();
    sigmaRef.current = null;
  };
}, [graph]); // re-create when graph identity changes
```

### Hover Dimming via nodeReducer/edgeReducer

**Pattern from Sigma.js docs** — use reducers, not graph attribute mutations for hover:

```ts
interface HoverState {
  hoveredNode?: string;
  hoveredNeighbors?: Set<string>;
}
const hoverState: HoverState = {};

renderer.setSetting('nodeReducer', (node, data) => {
  if (
    hoverState.hoveredNode &&
    node !== hoverState.hoveredNode &&
    !hoverState.hoveredNeighbors?.has(node)
  ) {
    return { ...data, color: '#cccccc', label: '', zIndex: 0 };
  }
  return data;
});

renderer.setSetting('edgeReducer', (edge, data) => {
  if (hoverState.hoveredNode) {
    const [src, tgt] = renderer.getGraph().extremities(edge);
    if (src !== hoverState.hoveredNode && tgt !== hoverState.hoveredNode) {
      return { ...data, hidden: true };
    }
  }
  return data;
});

renderer.on('enterNode', ({ node }) => {
  hoverState.hoveredNode = node;
  hoverState.hoveredNeighbors = new Set(graph.neighbors(node));
  renderer.refresh({ skipIndexation: true });
});
renderer.on('leaveNode', () => {
  hoverState.hoveredNode = undefined;
  hoverState.hoveredNeighbors = undefined;
  renderer.refresh({ skipIndexation: true });
});
```

**Important**: Do NOT use `graph.setNodeAttribute` for hover dimming — this would conflict with the existing `shouldDim` attribute used by click-selection dimming in `clearAllDimming`. Keep hover state in a local object outside the graph.

### Node Drag Implementation

```ts
let draggedNode: string | null = null;
let isDragging = false;

renderer.on('downNode', ({ node }) => {
  isDragging = true;
  draggedNode = node;
  graph.setNodeAttribute(node, 'highlighted', true);
  if (!renderer.getCustomBBox()) renderer.setCustomBBox(renderer.getBBox());
});

renderer.on('moveBody', ({ event }) => {
  if (!isDragging || !draggedNode) return;
  const pos = renderer.viewportToGraph(event);
  graph.setNodeAttribute(draggedNode, 'x', pos.x);
  graph.setNodeAttribute(draggedNode, 'y', pos.y);
  event.preventSigmaDefault();
  event.original.preventDefault();
  event.original.stopPropagation();
});

const handleMouseUp = () => {
  if (draggedNode) graph.removeNodeAttribute(draggedNode, 'highlighted');
  isDragging = false;
  draggedNode = null;
};
renderer.on('upNode', handleMouseUp);
renderer.on('upStage', handleMouseUp);
```

### Click / Double-click / Right-click Wiring

```ts
renderer.on('clickNode', ({ node }) => {
  handleNodeClick(node); // existing expand/collapse handler
});

renderer.on('doubleClickNode', ({ node, event }) => {
  event.preventSigmaDefault(); // prevent zoom-on-double-click
  handleNodeDoubleClick(node);
});

renderer.on('rightClickNode', ({ node, event }) => {
  handleNodeRightClick(node, {
    x: event.original.clientX,
    y: event.original.clientY,
  });
});

renderer.on('clickStage', () => {
  handlePaneClick();
});
```

### Camera Controls

Expose a `sigmaRef` or camera controller to `GraphControls` via a callback ref pattern (same as `resetToSeedRef`):

```ts
// In SigmaCanvasInner:
const cameraRef = useRef<{
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
} | null>(null);

// After sigma is created:
cameraRef.current = {
  zoomIn: () => renderer.getCamera().animatedZoom({ duration: 200 }),
  zoomOut: () => renderer.getCamera().animatedUnzoom({ duration: 200 }),
  reset: () => renderer.getCamera().animatedReset({ duration: 300 }),
};
```

Pass this ref up to `KnowledgeGraphView` (same pattern as `resetToSeedRef`) and wire into `GraphControls` `onZoomIn`/`onZoomOut`/`onReset` handlers.

**Alternative (simpler)**: Pass the sigma camera controls directly into the existing `handleZoomIn`/`handleZoomOut`/`handleReset` in `KnowledgeGraphView`. This avoids adding another ref.

### Graph Refresh After Expand/Collapse

Sigma does NOT automatically re-render when graphology attributes change. After any expand/collapse operation, call `renderer.refresh()`.

**Mechanism**: Mirror state changes in `useExpandCollapseGraph` are already detected in `SigmaCanvasInner` via the `onMirrorStateChange` callback. Use a separate `useEffect` watching `mirrorState` to call `sigmaRef.current?.refresh()`.

```ts
useEffect(() => {
  sigmaRef.current?.refresh();
}, [expandCollapse.mirrorState]);
```

### Remove graphologyToGraphData from Hot Path

The `graphologyToGraphData` function and all the `useMemo` wrapping it can be removed from `SigmaCanvasInner` since ReactFlowGraph is no longer used inside it.

The `graphologyToGraphData` function itself should be kept in the file (or moved) since `SigmaErrorBoundary`'s fallback `ReactFlowGraph` still needs data — but actually the fallback receives `fallbackData` prop directly from `KnowledgeGraphView`, not from graphology. So `graphologyToGraphData` can be removed entirely from `SigmaGraphCanvas.tsx`.

### Existing shouldDim Logic

The `selectNode`/`clearAllDimming` mechanism sets `shouldDim` on graph nodes. With the Sigma renderer, these graph attribute changes need to be reflected. The `nodeReducer` should also check `data.shouldDim`:

```ts
renderer.setSetting('nodeReducer', (node, data) => {
  // Hover dimming (transient, not stored in graph)
  if (
    hoverState.hoveredNode &&
    node !== hoverState.hoveredNode &&
    !hoverState.hoveredNeighbors?.has(node)
  ) {
    return { ...data, color: '#cccccc', label: '', zIndex: 0 };
  }
  // Click-selection dimming (stored in graph as shouldDim)
  if (data.shouldDim) {
    return { ...data, color: '#cccccc', label: '', zIndex: 0 };
  }
  return data;
});
```

---

## Files to Modify

### `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`

**Primary change file.** Replace ReactFlowGraph usage inside `SigmaCanvasInner` with Sigma WebGL renderer.

**Key changes:**

1. Add `containerRef = useRef<HTMLDivElement>(null)` and `sigmaRef = useRef<Sigma | null>(null)`
2. Add `useEffect` that creates Sigma instance, wires all events, returns cleanup
3. Add `useEffect` watching `mirrorState` to call `sigmaRef.current?.refresh()`
4. Remove `graphologyToGraphData`, `graphologyToGraphData` call, `useMemo` for `graphData`
5. Remove `ReactFlowGraph` import and usage (keep only in `SigmaErrorBoundary` fallback via `SigmaGraphCanvas` outer component)
6. The render output of `SigmaCanvasInner` becomes just `<div ref={containerRef} className="w-full h-full" />`
7. Wire camera controls via ref or callback, expose to `KnowledgeGraphView`

**Imports to add:** `import Sigma from 'sigma';`
**Imports to remove:** `ReactFlowGraph` (from SigmaCanvasInner — keep in outer SigmaGraphCanvas fallback)

### `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx`

**Wire camera controls** from sigma to GraphControls:

- Add `cameraRef = useRef<{ zoomIn: () => void; zoomOut: () => void; reset: () => void } | null>(null)`
- Replace `handleZoomIn`/`handleZoomOut`/`handleReset` implementations: when `sigmaEnabled && cameraRef.current`, delegate to sigma camera
- Pass `cameraRef` to `SigmaGraphCanvas` (same pattern as `resetToSeedRef`)

### `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` (interface)

**Add to `SigmaGraphCanvasProps`:**

```ts
cameraRef?: React.MutableRefObject<{ zoomIn: () => void; zoomOut: () => void; reset: () => void } | null>;
```

### `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx`

- Update tests that assert on ReactFlow-specific behavior (e.g., node count from graphologyToGraphData) to assert on sigma-compatible behavior
- The test environment won't have a real WebGL context (jsdom) — mock `Sigma` class in tests
- The existing 7 tests cover data model behavior via `useExpandCollapseGraph` which doesn't change

---

## Files NOT to Touch

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` — no changes needed
- `src/renderer/src/hooks/domain/useGraphSeed.ts` — no changes needed
- `src/renderer/src/hooks/domain/useNeighborCount.ts` — no changes needed
- `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` — keyboard undo unchanged
- `src/renderer/src/components/RelationshipGraph/GraphControls.tsx` — interface unchanged, props wiring only
- `src/renderer/src/components/RelationshipGraph/ReactFlowGraph.tsx` — keep intact as fallback
- `src/renderer/src/components/RelationshipGraph/EntityContextMenu.tsx` — no changes
- All backend files, services, repositories — no changes

---

## Architecture Compliance

- **`sigmaEnabled` feature flag**: unchanged gating mechanism — only activated when flag is `true`
- **Error boundary**: `SigmaErrorBoundary` fallback renders `ReactFlowGraph` with `fallbackData` — this path is UNCHANGED
- **Graphology as single source of truth**: Sigma renders FROM the graphology graph — no data duplication
- **Mirror state**: still used to trigger React re-renders in parent components (stats panel, controls) — Sigma itself is not React
- **i18n**: no new user-facing strings in this story
- **EUPL-2.0 header**: preserve on all modified files

---

## Testing Strategy

### Unit Test Approach

Since jsdom doesn't support WebGL, the Sigma constructor must be mocked in tests:

```ts
// In test file:
vi.mock('sigma', () => ({
  default: class MockSigma {
    constructor() {}
    on = vi.fn();
    setSetting = vi.fn();
    kill = vi.fn();
    refresh = vi.fn();
    getCamera = vi.fn(() => ({
      animatedZoom: vi.fn(),
      animatedUnzoom: vi.fn(),
      animatedReset: vi.fn(),
    }));
    getGraph = vi.fn(() => ({ neighbors: vi.fn(() => []) }));
    getCustomBBox = vi.fn(() => null);
    getBBox = vi.fn(() => ({}));
    setCustomBBox = vi.fn();
    viewportToGraph = vi.fn(() => ({ x: 0, y: 0 }));
  },
}));
```

**Tests to write/update:**

1. **Sigma instance created on mount** — verify `new Sigma(graph, container, ...)` called with correct graph
2. **Sigma instance killed on unmount** — verify `renderer.kill()` called in cleanup
3. **enterNode/leaveNode handlers registered** — verify `renderer.on('enterNode', ...)` called
4. **clickNode triggers handleNodeClick** — mock sigma, trigger `clickNode` event, verify expand called
5. **Refresh called on mirrorState change** — verify `renderer.refresh()` called when mirrorState changes
6. **Camera controls wired** — verify `cameraRef.current.zoomIn()` calls `camera.animatedZoom()`

---

## Implementation Learnings from Phase 1 (Stories 30.1–30.3)

1. **graphology graph is mutable in-place** — this is why `mirrorState` exists as a React proxy. The same pattern is needed for sigma: `mirrorState` changes should trigger `renderer.refresh()`.

2. **Race condition guard** — `if (graph.hasNode(nodeId)) continue;` before `graph.addNode()` in parallel expand — keep this, sigma refresh will pick it up.

3. **`shouldDim` attribute is on graph nodes** — `nodeReducer` must check `data.shouldDim` in addition to hover state.

4. **`SigmaEventHandlers` for keyboard** — renderless component that listens to `document.keydown` for Cmd+Z — this remains unchanged and does NOT need to know about the sigma instance.

5. **`isMac` detection**: uses `navigator.platform` (NOT `navigator.userAgentData` — TypeScript lib doesn't include it).

6. **Company node color**: canonical color is `ENTITY_COLORS.Company = '#10b981'` (emerald), NOT amber. `sigmaNodeColor()` from `useGraphSeed` is the correct source of truth.

7. **Filter options**: `filterByRelationType` etc. are applied during expansion only, not to the seed view. This is correct behavior for Phase 2 as well.

8. **`stableSeedNodes` pattern**: `useMemo(() => seedNodes ?? [], [seedNodes])` prevents new array identity on every render causing graph recreation. Keep this.

9. **eslint-disable for mirrorState dep**: `// eslint-disable-next-line react-hooks/exhaustive-deps` on the useMemo deps line for `graphData` is no longer needed (graphologyToGraphData is removed). Don't carry it forward.

---

## Git Context

**Branch:** `feature/epic30-interactive-graph`
**Base:** `dev`
**PR:** #78 (already open — push to same branch to update PR)

**Recent commits on this branch:**

- `a8571800` fix(graph): use sigma mirrorState for node count stats when sigma is active
- `ca47414b` refactor(graph): simplify Epic 30 sigma code for reuse, quality, efficiency
- `aa7d9002` perf(graph): stabilize filterOptions and handleNodeClick references
- `bd77e5d9` fix(graph): address code review findings in Epic 30 Sigma implementation
- `b18ffd0d` feat(graph): implement Epic 30 interactive Sigma.js knowledge graph

---

## Definition of Done

- [x] `SigmaCanvasInner` renders via real Sigma WebGL canvas (no ReactFlowGraph inside)
- [x] Hover dims non-neighbors (Obsidian-style) via `nodeReducer`/`edgeReducer`
- [x] Node drag works (downNode → moveBody → upNode)
- [x] Click expand/collapse still works
- [x] Double-click navigate still works
- [x] Right-click context menu still works with correct screen coords
- [x] Stage click clears dimming
- [x] Cmd+Z undo still works
- [x] Camera buttons (zoom in/out/reset) delegate to Sigma camera
- [x] `graphologyToGraphData` no longer called in hot path (removed entirely)
- [x] `npm run typecheck` passes
- [x] `npm run lint` passes (0 errors, 0 new warnings in changed files)
- [x] Tests pass — sigma mocked for jsdom, 10 tests pass (3 new Phase 2 tests + 7 existing)

## Dev Agent Record

### Implementation Summary

Replaced the ReactFlow HTML bridge inside `SigmaCanvasInner` with the real Sigma.js WebGL renderer. The graphology graph (owned by `useExpandCollapseGraph`) is passed directly to `new Sigma(graph, containerRef.current, {...})`.

### Key Design Decisions

1. **Raw `sigma` import** (not `@react-sigma/core`) — avoids the `<SigmaContainer>` React context conflict with our externally-owned graphology graph
2. **`nodeReducer`/`edgeReducer`** — Sigma-native mechanism for hover dimming and `shouldDim` click-selection dimming; no graph attribute mutations for hover (keeps transient state separate)
3. **Stable handler refs** (`handleNodeClickRef` etc.) — sigma event callbacks registered once on mount, always call the latest handler via ref; avoids re-creating the sigma instance on every render
4. **`mirrorState` effect triggers refresh** — `sigmaRef.current?.refresh()` on every `mirrorState` change propagates graphology attribute changes (expand/collapse/dim) to the WebGL render
5. **Camera controls via `cameraRef`** — `SigmaCameraControls` interface exposed to `KnowledgeGraphView` via ref; zoom/reset handlers delegate to sigma camera when sigma is active
6. **`graphologyToGraphData` removed** — no longer needed; sigma renders directly from the graphology graph
7. **POC canvas WebGL check mocked in tests** — `HTMLCanvasElement.prototype.getContext` patched to return non-null for `webgl` context, preventing the POC check from disabling sigma in happy-dom

### Files Modified

- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` — replace ReactFlowGraph bridge with Sigma WebGL renderer; add hover dimming, drag, camera controls
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` — add `cameraRef`, wire zoom/reset to sigma camera
- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — add sigma mock, canvas WebGL mock, 3 new Phase 2 tests

### Status: done

## Review Fixes (2026-07-06, Epic 30 completion pass)

Reviewed against the design spec; defects fixed on `feature/epic30-completion`:

- Error-boundary fallback text moved to i18n (`graphMode.error.loadFailed`, en+fr).
- Removed the dead `experimental.sigmaGraph: false` settings write and the unused
  `onFlagDisabled` prop (flag-era residue; nothing reads the flag since ReactFlow
  removal in `98a2dc3e`). The WebGL probe now logs pass/fail only.
- Removed vestigial `fallbackData`/`fallbackOptions` props (ignored since the
  ReactFlow fallback was retired).
- Deleted the orphaned `useNeighborCount` hook + tests (superseded by
  `updateHiddenNeighborCounts` in `useExpandCollapseGraph`).

All 11 ACs verified DONE (AC1's "ReactFlow fallback preserved" is superseded:
the error boundary now renders an i18n'd error panel). Gates: typecheck, lint
(zero warnings), 213 graph unit tests, electron-vite production build.

## Reconciliation (2026-10-08)

Status flipped review → done to match `sprint-status.yaml` (Epic 30 closed 2026-10-07).

Verified in `origin/dev` (f41f55a07): `f7a463dfb` via PR #78 (`ae964f140`).
`new Sigma(` and `SigmaCameraControls` present.
