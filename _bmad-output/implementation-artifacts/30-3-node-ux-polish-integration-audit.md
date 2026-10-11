# Story 30.3: Node UX Polish & Integration Audit

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **PersonalFLOW user**,
I want the graph nodes to clearly communicate their state and available actions, and the full graph UI (controls, sidebar, details panel) to work seamlessly with the new renderer,
So that exploring the knowledge graph feels intuitive, responsive, and consistent with the rest of the app.

## Acceptance Criteria

1. **Given** a node with `hiddenNeighborCount > 0` and `expanded: false` is visible **When** the user hovers over it **Then** a `+N` badge is shown top-right of the node (where N = `hiddenNeighborCount`) **And** when `expanded: true`, a `−` badge is shown instead **And** while `loadingNeighbors: true`, a loading spinner replaces the badge **And** seed nodes (`isSeed: true`) have a visibly larger radius and subtle outer glow to distinguish them as anchors

2. **Given** a node is selected **When** `shouldDim: true` is set on non-connected nodes **Then** non-connected visible nodes render at 30% opacity **And** selecting a different node updates dimming immediately **And** clicking the pane clears dimming on all nodes

3. **Given** the user double-clicks a node **When** the navigation handler fires **Then** the app navigates to the entity detail page (existing `useGraphNavigation` behavior, unchanged) **And** right-click opens `EntityContextMenu` with "View Details" and "Navigate" options (existing behavior, unchanged)

4. **Given** the graph has loaded **When** the user first opens the graph view with `experimental.sigmaGraph: true` **Then** a dismissible one-line hint appears on the first seed node: _"Click any contact to explore their connections"_ **And** once dismissed, the hint is stored in settings and never shown again

5. **Given** the user expands multiple nodes **When** the visible node count exceeds 150 **Then** `GraphStatsPanel` shows a subtle warning badge: _"Large graph — performance may vary"_ **And** a **"Reset to seed view"** button is available in `GraphControls` **And** clicking it hides all non-seed nodes, reruns seed force layout (100 ticks), and clears all `expanded` flags

6. **Given** the integration audit is complete **When** `GraphControls`, `NodeDetailsPanel`, `GraphSidebar`, `GraphLegend`, `EntityContextMenu`, and `EntityDetailsModal` are tested with the Sigma path enabled **Then** all components render correctly and receive the data they need from the React mirror state (Story 30.2's Graph Sync Contract) **And** no component reads directly from the graphology graph object **And** `GraphLegend` continues to render `ENTITY_COLORS` correctly **And** `GraphControls` zoom/pan/reset/label-toggle actions work in Sigma (wired via `useSigma()` hook)

7. **Given** the touchpad affordance backlog item **When** this story is complete **Then** a comment is added to `SigmaGraphCanvas.tsx`: `// TODO: Always-visible expand affordance for trackpad users (no hover) — Epic 31 backlog`

8. **Given** the story is complete **When** tests run **Then** an integration test exists for `KnowledgeGraphView` with flag enabled: mounts with seed, expand fires IPC, collapse hides nodes **And** all existing tests pass unchanged **And** `npm run typecheck` and `npm run lint` pass with zero errors

## Tasks / Subtasks

- [x] Task 1: Implement node visual badges in Sigma renderer (AC: #1)
  - [x] 1.1: Extend graphologyToGraphData to read `hiddenNeighborCount`, `expanded`, `loadingNeighbors`, `isSeed` attributes
  - [x] 1.2: Render `+N` badge text in label for unexpanded nodes with hidden neighbors (POC phase)
  - [x] 1.3: Render `(−)` badge text in label for expanded nodes (POC phase)
  - [x] 1.4: Render `(...)` text while `loadingNeighbors: true` (POC phase)
  - [x] 1.5: Seed nodes get larger radius (+4px size) to distinguish as anchors
  - Note: Full canvas program badge rendering deferred to Phase 2 (real Sigma WebGL)

- [x] Task 2: Implement node dimming (AC: #2)
  - [x] 2.1: On node select: set `shouldDim: true` on all non-connected visible nodes via `useExpandCollapseGraph.selectNode`
  - [x] 2.2: `shouldDim` attribute passed through graphologyToGraphData as node data metadata
  - [x] 2.3: On pane click: `clearAllDimming()` clears `shouldDim` on all nodes
  - [x] 2.4: Added `clearAllDimming` and `resetToSeedView` to `UseExpandCollapseGraphReturn`

- [x] Task 3: Wire double-click and right-click (AC: #3)
  - [x] 3.1: `handleNodeDoubleClick` in SigmaGraphCanvas calls `navigateToEntity(entityId, entityType)`
  - [x] 3.2: `handleNodeRightClick` in SigmaGraphCanvas shows `EntityContextMenu` at click position
  - [x] 3.3: EntityContextMenu "View Details" calls `selectNode` on the expand/collapse hook
  - [x] 3.4: EntityContextMenu "Navigate" calls `navigateToEntity` to route to entity detail page

- [x] Task 4: First-time hint tooltip (AC: #4)
  - [x] 4.1: On mount, checks `kg:settings:get` for `experimental.sigmaGraphHintDismissed`
  - [x] 4.2: If not dismissed, renders `GraphHintBar` component at bottom of canvas with i18n text
  - [x] 4.3: Dismiss button calls `kg:settings:update` to set `experimental.sigmaGraphHintDismissed: true`

- [x] Task 5: "Reset to seed view" button + node count warning (AC: #5)
  - [x] 5.1: Added `onResetToSeed` and `visibleNodeCount` props to `GraphControls`; button shown when `visibleNodeCount > 25`
  - [x] 5.2: `resetToSeedView` hides non-seed nodes, clears expanded/dim flags, reruns force layout (100 ticks)
  - [x] 5.3: `GraphStatsPanel` shows warning when `visibleNodeCount > 150` via new `visibleNodeCount` prop

- [x] Task 6: Integration audit — wire existing UI components (AC: #6)
  - [x] 6.1: `GraphControls` receives `onResetToSeed` and `visibleNodeCount` from mirror state via KnowledgeGraphView
  - [x] 6.2: `NodeDetailsPanel` receives `node` as a prop (GraphNode) — reads from data, not graphology directly
  - [x] 6.3: No `GraphSidebar` component exists; sidebar reads from `uiStore.graphStats` which is set by KnowledgeGraphView
  - [x] 6.4: `GraphStatsPanel` receives `nodeCount`, `edgeCount` as props; added `visibleNodeCount` for Sigma path
  - [x] 6.5: `GraphLegend` uses `ENTITY_COLORS` import unchanged — no graphology dependency
  - [x] 6.6: `EntityContextMenu` receives `EntityNodeData` from click event data built in `handleNodeRightClick`

- [x] Task 7: Add trackpad TODO comment (AC: #7)
  - [x] 7.1: Added to top of `SigmaGraphCanvas.tsx`: `// TODO: Always-visible expand affordance for trackpad users (no hover) — Epic 31 backlog`

- [x] Task 8: i18n — add any new user-facing strings (AC: #4, #5)
  - [x] 8.1: Added `graphMode.hint.expandInstruction`, `graphMode.controls.resetToSeed`, `graphMode.warning.largeGraph` to `en.json` and `fr.json`
  - [x] 8.2: Added keys to `tests/setup/i18n-setup.ts` translation resources

- [x] Task 9: Write tests (AC: #8)
  - [x] 9.1: Integration test `KnowledgeGraphView.sigma.test.tsx`: 7 tests covering mount, expand fires IPC, collapse hides nodes, dimming, clearAllDimming, resetToSeedView
  - [x] 9.2: All 10,731 existing unit tests pass unchanged (0 failures)
  - [x] 9.3: `npm run typecheck` and `npm run lint` pass with zero errors

## Dev Agent Record

### Implementation Summary

**POC Phase Approach**: Since the Sigma WebGL canvas is not yet active (Phase 1 uses ReactFlowGraph as renderer), badge rendering is represented as label text modifications (`+N`, `(−)`, `(...)`) and node data attributes rather than WebGL canvas programs. Full badge rendering is deferred to Phase 2.

### Key Design Decisions

1. **Dimming via graphology attributes**: `selectNode` builds a connected-set and sets `shouldDim: true` on all non-connected visible nodes. `clearAllDimming` resets all.
2. **resetToSeedView**: Hides all non-seed nodes, clears expanded/dim flags, reruns 100-tick force layout, clears undo history.
3. **Context menu**: Built using existing `EntityContextMenu` component, positioned at right-click coordinates from SigmaGraphCanvas.
4. **Mirror state threading**: `KnowledgeGraphView` receives `GraphMirrorState` via `onMirrorStateChange` callback and passes `visibleNodeCount` down to `GraphControls` and `GraphStatsPanel`.
5. **resetToSeedView ref**: Exposed via `resetToSeedRef` (React MutableRefObject) from SigmaGraphCanvas to KnowledgeGraphView since the function lives inside the hook.

### File List

**Modified:**

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` — Added `clearAllDimming`, `resetToSeedView`, dimming logic in `selectNode`
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` — Badge rendering, hint tooltip, context menu, double-click navigation, pane click dimming, resetToSeedRef
- `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` — Updated props interface for right-click position, wired onPaneClick
- `src/renderer/src/components/RelationshipGraph/GraphControls.tsx` — Added `onResetToSeed`, `visibleNodeCount` props
- `src/renderer/src/components/RelationshipGraph/GraphStatsPanel.tsx` — Added `visibleNodeCount` prop with large-graph warning
- `src/renderer/src/components/RelationshipGraph/ReactFlowGraph.tsx` — Added `onPaneClick` prop
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` — Wired seedNodes, mirror state, resetToSeed
- `src/renderer/src/i18n/locales/en.json` — Added graphMode.hint, controls, warning keys
- `src/renderer/src/i18n/locales/fr.json` — Added French translations
- `tests/setup/i18n-setup.ts` — Added test translation keys

**Created:**

- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — 7 integration tests

## Dev Notes

- `useSigma()` hook from `@react-sigma/core` gives access to the Sigma instance for camera control (zoom, fit, pan) — use this in `GraphControls` wiring
- The React mirror state from Story 30.2 (`visibleNodeCount`, `selectedNodeId`, `expandedNodeIds`) must be threaded down to all audited components — prefer props over context for clarity
- i18n keys follow existing patterns: `graphMode.hint.expandInstruction`, `graphMode.controls.resetToSeed`, `graphMode.warning.largeGraph`
- `GraphControls` currently calls `setGraphOptions` — in the Sigma path, replace with Sigma camera API calls; the component interface may need a `onResetToSeed` prop added
- After this story, `experimental.sigmaGraph: true` should be fully usable end-to-end — Olivier verifies manually before the flag is promoted to stable

## Completion Audit (2026-07-06, Epic 30 completion pass)

- AC1 (badges + seed emphasis): DONE as label suffixes `(+N)` / `(−)` / `(...)`
  in the nodeReducer rather than canvas-drawn badges; seeds get larger sigmaNodeSize
  (no glow). Accepted visual deviation.
- AC2 (selection dimming): DONE via gray `#cccccc` + label suppression instead of
  literal 30% opacity. Accepted visual deviation.
- AC3 (double-click navigate, right-click context menu): DONE.
- AC4 (first-time hint): DONE as dismissible bottom bar persisted in
  `experimental.sigmaGraphHintDismissed`.
- AC5 (>150 warning + reset-to-seed): DONE (LARGE_GRAPH_THRESHOLD=150,
  resetToSeedView re-applies isolation hiding).
- AC6 (integration audit): DONE with one documented deviation —
  `KnowledgeGraphView` performs read-only graphology reads via `graphRef`
  (selectedNode label/type, bridge info), reactive through mirrorState. The
  hook remains the sole writer per the Graph Sync Contract.
- AC7 (trackpad TODO comment), AC8 (integration test): DONE.

## Reconciliation (2026-10-08)

Status flipped review → done to match `sprint-status.yaml` (Epic 30 closed 2026-10-07).

Verified in `origin/dev` (f41f55a07): `b18ffd0d6` via PR #78 (`ae964f140`).
`resetToSeedView` (kept by Story 61.6a-iii), `LARGE_GRAPH_THRESHOLD`, and
`sigmaGraphHintDismissed` present.
