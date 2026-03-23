# Story 30.3: Node UX Polish & Integration Audit

Status: ready-for-dev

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

- [ ] Task 1: Implement node visual badges in Sigma renderer (AC: #1)
  - [ ] 1.1: Extend custom node program to read `hiddenNeighborCount`, `expanded`, `loadingNeighbors`, `isSeed` attributes
  - [ ] 1.2: Render `+N` badge (top-right) for unexpanded nodes with hidden neighbors on hover
  - [ ] 1.3: Render `−` badge for expanded nodes on hover
  - [ ] 1.4: Render loading spinner while `loadingNeighbors: true`
  - [ ] 1.5: Render seed glow (larger radius + outer glow shader) for `isSeed: true` nodes

- [ ] Task 2: Implement node dimming (AC: #2)
  - [ ] 2.1: On node select: set `shouldDim: true` on all non-connected visible nodes via `useExpandCollapseGraph`
  - [ ] 2.2: Sigma renderer reads `shouldDim` attribute → renders node at 30% opacity
  - [ ] 2.3: On pane click: clear `shouldDim` on all nodes

- [ ] Task 3: Wire double-click and right-click (AC: #3)
  - [ ] 3.1: `SigmaEventHandlers.onNodeDoubleClick` → `useGraphNavigation.navigateToEntity(entityId, entityType)`
  - [ ] 3.2: `SigmaEventHandlers.onNodeRightClick` → show `EntityContextMenu` at click position
  - [ ] 3.3: Verify `EntityContextMenu` "View Details" opens `EntityDetailsModal` correctly
  - [ ] 3.4: Verify "Navigate" routes to entity detail page correctly

- [ ] Task 4: First-time hint tooltip (AC: #4)
  - [ ] 4.1: On first graph open with Sigma enabled, check `settings.experimental.sigmaGraphHintDismissed`
  - [ ] 4.2: If not dismissed, render inline hint on first seed node: _"Click any contact to explore their connections"_
  - [ ] 4.3: Dismiss button sets `settings.experimental.sigmaGraphHintDismissed: true` via `SettingsService`

- [ ] Task 5: "Reset to seed view" button + node count warning (AC: #5)
  - [ ] 5.1: Add "Reset to seed view" button to `GraphControls` (only shown when `visibleNodeCount > 25`)
  - [ ] 5.2: On click: hide all nodes where `isSeed: false`, set `expanded: false` on all nodes, rerun seed force layout (100 ticks), update React mirror state
  - [ ] 5.3: In `GraphStatsPanel`: when `visibleNodeCount > 150`, show warning badge with text _"Large graph — performance may vary"_

- [ ] Task 6: Integration audit — wire existing UI components (AC: #6)
  - [ ] 6.1: Audit `GraphControls`: wire zoom-in/zoom-out/fit-view/label-toggle to Sigma camera via `useSigma()` hook
  - [ ] 6.2: Audit `NodeDetailsPanel`: verify it reads `selectedNodeId` from React mirror state (not graphology)
  - [ ] 6.3: Audit `GraphSidebar`: verify it reads `visibleNodeCount`, `entityTypeCounts` from React mirror state
  - [ ] 6.4: Audit `GraphStatsPanel`: verify it reads `nodeCount`, `edgeCount` from React mirror state
  - [ ] 6.5: Audit `GraphLegend`: verify `ENTITY_COLORS` import is unchanged and renders correctly in Sigma context
  - [ ] 6.6: Audit `EntityContextMenu` + `EntityDetailsModal`: verify they receive correct `EntityNodeData` from Sigma click event

- [ ] Task 7: Add trackpad TODO comment (AC: #7)
  - [ ] 7.1: Add comment to `SigmaGraphCanvas.tsx`: `// TODO: Always-visible expand affordance for trackpad users (no hover) — Epic 31 backlog`

- [ ] Task 8: i18n — add any new user-facing strings (AC: #4, #5)
  - [ ] 8.1: Add translation keys for hint tooltip text, reset button label, large-graph warning to `en.json` and `fr.json`
  - [ ] 8.2: Add keys to `tests/setup/vitest.setup.ts` translation resources

- [ ] Task 9: Write tests (AC: #8)
  - [ ] 9.1: Integration test for `KnowledgeGraphView` with `experimental.sigmaGraph: true`: mounts with seed nodes, expand click fires `kg:relation:network` IPC, collapse hides orphaned nodes
  - [ ] 9.2: Verify all existing tests pass unchanged
  - [ ] 9.3: Run `npm run typecheck` and `npm run lint` — zero errors

## Dev Notes

- `useSigma()` hook from `@react-sigma/core` gives access to the Sigma instance for camera control (zoom, fit, pan) — use this in `GraphControls` wiring
- The React mirror state from Story 30.2 (`visibleNodeCount`, `selectedNodeId`, `expandedNodeIds`) must be threaded down to all audited components — prefer props over context for clarity
- i18n keys follow existing patterns: `graphMode.hint.expandInstruction`, `graphMode.controls.resetToSeed`, `graphMode.warning.largeGraph`
- `GraphControls` currently calls `setGraphOptions` — in the Sigma path, replace with Sigma camera API calls; the component interface may need a `onResetToSeed` prop added
- After this story, `experimental.sigmaGraph: true` should be fully usable end-to-end — Olivier verifies manually before the flag is promoted to stable
