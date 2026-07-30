---
title: 'Story 61.6a-ii — Delete the expand/collapse/undo interaction core'
type: 'refactor'
created: '2026-07-30'
baseline_revision: 'd7a6e9dc3' # micro-split of 61-6a; runs AFTER 61-6a-i
parent_spec: 'spec-61-6a-retire-expand-on-click.md'
grandparent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6a-retire-expand-on-click'
split_order: 'ii of a-i→a-ii→a-iii'
status: 'backlog'
warnings: ['largest-of-the-three-micro-stories']
---

<intent-contract>

## Intent

**Problem:** Expanding a node on click competes with the Story 61.3/61.4 focus camera for the same node click, and a Cmd+Z listener undoes expansions. `handleNodeClick` is the sole caller of both `expandNode` (`:740`) and `collapseNode` (`:942`); `handleUndo` is the Cmd+Z path. This is the coupled interaction core — expand, collapse, and undo must be removed together to leave no orphaned symbol.

**Approach:** Sever the entry points (`SigmaGraphCanvas:398`, the Cmd+Z listener), then delete `handleNodeClick`/`handleUndo` and the now-orphaned `expandNode`/`collapseNode`, plus the unit-test blocks that assert them (they would otherwise fail to compile). Leave the `expanded`/`loadingNeighbors` attributes, `isNodeLoading`, and `collectExpandedNodeIds` in place for now — after this story they are written by nothing but still read (returning defaults), which compiles and is harmless; 61-6a-iii removes those vestiges.

## Boundaries & Constraints

**Always:**

- `expandCollapse.selectNode` / `clearAllDimming` are **dimming**, not expansion — **keep them**. `SigmaGraphCanvas.tsx:397` (`selectNode`) and `:403` (`onNodeClick` → focus) both stay; remove **only** `:398` (`handleNodeClick`). Note `cameraRef.selectNode` (`:727-729`) reuses `handleNodeClickRef`, so removing `:398` also stops search-overlay/member-list hops from triggering fetches — that is intended.
- `resetToSeedView` (`:1012`) — **keep it and the reset control working.** Do not delete it here; only stop it depending on anything removed in this story if the compiler forces it. Its full resolution is 61-6a-iii.
- Every deletion is a deletion. No shims.

**Never:**

- Do not remove `selectNode`, `clearAllDimming`, or the focus path.
- Do not remove `isNodeLoading`, `collectExpandedNodeIds`, or the `expanded`/`loadingNeighbors` attribute declarations — leave them vestigial for 61-6a-iii (removing them here balloons the story).

## I/O & Edge-Case Matrix

| Scenario               | Input / State                  | Expected Output / Behavior                                                     | Error Handling                           |
| ---------------------- | ------------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------- |
| Node click, graph mode | Click a node with seeds loaded | Dimming + focus camera + detail panel; **no** expansion, **no** neighbor fetch | `kg:relation:network` must not be called |
| Cmd+Z in graph mode    | Keypress after any interaction | Nothing happens — undo is removed                                              | No listener, no throw                    |

</intent-contract>

## Code Map

- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx:398` -- remove **only** this line (`:397`, `:403` stay). Delete the Cmd+Z / `SigmaEventHandlers` mount (`:818-821`).
- `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` -- delete the Cmd+Z listener (`:29-60`); its remaining props (`:18-26`) are unused stubs — **delete the file** if nothing survives.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- delete `handleNodeClick` (`:968-980`, return `:1078`), `handleUndo` (`:984-1009`, return `:1079`), `expandNode` (`:740-940`), `collapseNode` (`:942-966`). Remove them from the interface (`:175-176`) and any dep arrays. **Keep** `selectNode`/`clearAllDimming`, and leave `isNodeLoading`/`collectExpandedNodeIds`/attrs vestigial.

**Tests (blocks that assert the removed machinery — delete to keep the suite compiling):**

- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` expand/collapse/undo/cap/auto-expand/error blocks (`:174-288`, `:290-338`, `:340-420`, `:422-529`, `:531-624`, `:674-706`, `:708-765`) — **keep `seed edge population` (`:767-840`)**.
- `KnowledgeGraphView.sigma.test.tsx` `describe('useExpandCollapseGraph')` expand/collapse `it`s (`:853-1110`) — **keep the dimming/reset and focus-camera describes (`:498-851`)**.

## Tasks & Acceptance

**Execution:**

- [ ] `SigmaGraphCanvas.tsx` -- remove line `:398`; delete the Cmd+Z mount.
- [ ] `SigmaEventHandlers.tsx` -- delete the undo listener; delete the file if nothing survives.
- [ ] `useExpandCollapseGraph.ts` -- delete `handleNodeClick`, `handleUndo`, `expandNode`, `collapseNode` and their interface members; keep `selectNode`/`clearAllDimming`.
- [ ] Delete the unit-test blocks listed above; keep the seed-edge-population and dimming/reset/focus describes.

**Acceptance Criteria:**

- Given `grep` across `src/`, then `expandNode`, `collapseNode`, `handleUndo`, and the graph `handleNodeClick` have no definitions and no callers.
- Given a node click in graph mode, then dimming + focus + detail panel happen and no `kg:relation:network` request is issued (a dedicated test for this is added in 61-6a-iii).
- Given Cmd+Z, then nothing happens (no listener, no throw).
- Given the reset control, then it still restores the full visible extent.
- Given `npm run typecheck` and `npm run lint`, then both are clean with zero warnings and no new suppression entry.

## Verification

- `npm run typecheck` / `npm run lint` — clean
- `npx vitest run tests/unit/hooks tests/unit/renderer src/renderer/src/hooks/domain/__tests__` — green
- `grep -rnE '\b(expandNode|collapseNode|handleUndo)\b' src/` — no definitions/callers
