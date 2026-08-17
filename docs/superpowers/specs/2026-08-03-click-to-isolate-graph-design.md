# Click-to-isolate (auto-hide non-neighborhood) — Design

**Status:** Approved design, pending spec review
**Date:** 2026-08-03
**Area:** Graph mode (Epic 61) — `src/renderer/src/components/RelationshipGraph/`, `src/renderer/src/hooks/domain/`
**Related:** Story 61.5 (declutter policy), Story 61.3/61.4 (focus + selection dimming)

## Motivation

In Work Relationships mode a real dataset (2,341 contacts + 979 companies) renders ~2,528 nodes even after declutter — a dense hairball. Declutter removes *unconnected* nodes but does not make a large connected network legible. Clicking a node today only *dims* its non-neighbors (they still render and clutter the view).

**Goal:** let a click collapse the graph to the clicked node's immediate neighborhood so a user can read one contact's or one company's connections without the surrounding noise, and restore the full view with one action.

## Scope (decided)

- **Trigger:** single-click a node → isolate. Replaces the current click-dim. Hover-dimming is unchanged.
- **Neighborhood:** selected node + its **direct (1-hop) neighbors**.
- **Camera:** **re-fit** to the neighborhood; keep frozen node positions (no re-layout).
- **Restore:** background (pane) click or `Esc`.

### Out of scope (YAGNI)

Multi-select isolate; N-hop depth control; a UI depth slider; persisting isolate across mode switches or refetches; re-laying-out the isolated subset; isolate in the focused-entity ego network (`isFocusedNetwork` graphs already show a curated set — isolate is a no-op there, see Edge cases).

## Architecture: one primitive — the `isolateState` node attribute

The load-bearing decision. The declutter policy (`graphDeclutterPolicy` / `applyMinConnectionsFilter`) **owns** the graphology `hidden` attribute. Isolate must not write `hidden`, or (a) restoring would have to reconstruct declutter state, and (b) it could not reveal a neighbor that declutter had hidden.

Instead, isolate writes a **separate tri-state attribute that overlays declutter**:

```
isolateState: 'in' | 'out' | null
```

- `isolateSelection(nodeId)`: the node and each 1-hop neighbor → `'in'`; every other node → `'out'`.
- `clearIsolation()`: every node → `null`.

**`nodeReducer` visibility precedence** (in `SigmaGraphCanvas`):

| `isolateState` | Rendered |
|----------------|----------|
| `'in'`  | **always visible** — overrides declutter `hidden` (so a company's contacts all appear even if declutter culled one) |
| `'out'` | **hidden** |
| `null`  | **defer** to the existing declutter `hidden` flag (current behavior) |

Because `null` defers to `hidden`, `clearIsolation()` restores *exactly* the pre-isolate declutter state with no snapshotting, and the declutter policy and isolate never write the same attribute.

### Why not the alternatives

- **Write `hidden` directly + snapshot/restore:** couples isolate to declutter's attribute, needs a snapshot to restore, and can't cleanly reveal a declutter-hidden neighbor. Rejected.
- **Reuse `shouldDim` but render it hidden:** `shouldDim` is also set by hover; hover must stay a fade, not a hide. Rejected.

## Interaction flow

### Isolate (click a node)
1. `handleNodeClick(nodeId)` → `isolateSelection(nodeId)` (writes `isolateState`).
2. Edges auto-hide via the **existing** "hide an edge if either endpoint is hidden" rule in the reducer — leaving the star of selected↔neighbor edges. (1-hop only; edges *among* neighbors are not required by scope but will show if both endpoints are `'in'` — acceptable, not a goal.)
3. Camera fits the neighborhood: reuse `SigmaCameraControls.focusNode(nodeId)` (already "frame a node plus its visible direct neighbors"). Frozen positions, zoom/pan only.
4. The `NodeDetailsPanel` and inferred-connection overlay still open, exactly as today.

### Restore (background click / Esc)
1. `handlePaneClick()` → `clearIsolation()` (all `isolateState` → `null`) + `SigmaCameraControls.resetView()` ("frame the full visible extent").
2. In `useGraphModeKeyboard`, `Esc` calls `clearIsolation()` **before** closing the detail panel / search overlay, so the first Esc un-isolates.

### Discoverability
Reuse `GraphHiddenCountChip` while isolate is active: "N nodes hidden — click background to show all". Makes the state visible and reversible.

## Components (all extend existing units)

| File | Change |
|------|--------|
| `useExpandCollapseGraph.ts` | New `isolateSelection(nodeId)` / `clearIsolation()` writing `isolateState`; the click path calls these instead of the `shouldDim` path. Hover `shouldDim` untouched. Expose both on the hook's return + on `SigmaCameraControls` (mirrors `selectNode`/`clearAllDimming`). |
| `SigmaGraphCanvas.tsx` | `nodeReducer` precedence rule (`in`/`out`/`null`); `handleNodeClick` → isolate + `focusNode`; `handlePaneClick` → clear + `resetView`. |
| `useGraphModeKeyboard.ts` | `Esc` clears isolation first (before overlay/detail close). |
| `useExpandCollapseGraph.helpers.ts` (`countVisibleNodes` / mirror stats) | When isolate is active, "visible" = `isolateState === 'in'`; else defer to `hidden`. Keeps the stats panel and the hidden-count chip accurate. |

No new module; no change to `graphDeclutterPolicy` (it keeps owning `hidden`).

## Data flow

```
click node ──► handleNodeClick
                 ├─ isolateSelection(id): graphology isolateState = in/out
                 ├─ focusNode(id): camera fit to neighborhood
                 └─ openNodeDetail(id) (unchanged)
Sigma nodeReducer reads isolateState (in→show, out→hide, null→hidden)
Sigma edgeReducer hides edges touching a hidden node (unchanged)

background click / Esc ──► clearIsolation() (isolateState = null) + resetView()
```

## Edge cases

- **Neighbor hidden by declutter:** isolate sets it `'in'` → revealed (intended — you asked to see this node's neighborhood).
- **Isolated node has zero visible neighbors:** only the node shows; `focusNode` still frames it. Fine.
- **`isFocusedNetwork` graphs (ego network):** declutter is already bypassed there; isolate is disabled (click keeps today's behavior) to avoid two competing focus mechanisms.
- **Mode switch / refetch while isolated:** the graph identity changes → a fresh graphology graph with no `isolateState`, so isolate resets naturally. No cross-mode persistence (out of scope).
- **Selecting another node while isolated:** `isolateSelection` recomputes from scratch (clears prior `in`/`out`), so it re-isolates around the new node.

## Testing

Pure/unit (node project) where possible:

- `isolateSelection`: node + 1-hop neighbors → `'in'`; others → `'out'`; a declutter-`hidden` neighbor becomes `'in'`; parallel edges don't double-mark.
- `clearIsolation`: all nodes → `null` (declutter `hidden` visibility restored).
- Re-isolating around a second node clears the first selection's `in`/`out`.
- `nodeReducer` precedence: `'in'` renders when `hidden === true`; `'out'` hides; `null` follows `hidden`.
- `countVisibleNodes` counts `'in'` when isolate active, `hidden`-based otherwise.
- `useGraphModeKeyboard`: `Esc` calls `clearIsolation` before closing the detail panel.
- Camera: `focusNode` invoked on isolate, `resetView` on clear (assert via the mocked `SigmaCameraControls`, per the existing sigma test patterns).

## Acceptance criteria

1. Clicking a contact/company hides every node except it and its 1-hop neighbors; the star edges remain.
2. The camera fits the neighborhood without moving node positions.
3. A neighbor that declutter had hidden becomes visible while isolated.
4. Background click or `Esc` restores the exact pre-isolate declutter view.
5. Hover dimming and the node detail panel behave as before.
6. The hidden-count chip reflects the isolate ("N nodes hidden — click background to show all").
