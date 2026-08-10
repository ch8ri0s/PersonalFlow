---
title: 'Story 61.6a — Retire expand-on-click machinery'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '3aeb8e112' # sequential split of 61.6 — actual baseline is the epic HEAD at dev time
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'a of a→b→c→d→e'
status: 'split'
split_into:
  [
    '61-6a-i-delete-dead-layout-modules',
    '61-6a-ii-delete-expand-collapse-undo',
    '61-6a-iii-cleanup-attrs-reset-tests',
  ]
split_reason: 'attempt 1 timed out at 180min with 596KB of active work and 0 commits (run 94ad) — too large for one session'
warnings: ['split-from-oversized-parent', 'split-further-into-a-i/ii/iii']
---

> **⚠️ THIS STORY WAS SPLIT FURTHER (2026-07-30). Do not implement it directly.** It timed out at 180 min on its first attempt. It is now the reference for three micro-stories: **61-6a-i** (Group G, dead layout modules), **61-6a-ii** (the expand/collapse/undo core), **61-6a-iii** (vestigial-state cleanup + reset + new test + e2e). Run i→ii→iii. The Group F/G Code Map below is authoritative; the micro-specs slice it.

<intent-contract>

## Intent

**Problem:** The old graph's expand-on-click machinery is still mounted beside the Story 61.3/61.4 focus camera: expanding a node on click competes with focus for the same node click, there is a Cmd+Z undo listener, and the `expanded`/`loadingNeighbors` node attributes plus the layered-layout modules exist only to serve that dead interaction. This is the single largest deletion in retiring the old graph and it must land first, before the min-connections removal (61.6b) touches the same file.

**Approach:** Delete expansion, collapse, undo, and the dead layout modules outright — no deprecation shims — while preserving the dimming/selection path that shares the node-click handler with expansion.

## Boundaries & Constraints

**Always:**

- `expandCollapse.selectNode` / `clearAllDimming` are **dimming**, not expansion — keep them. Remove only the `expandCollapse.handleNodeClick(nodeId)` call at `SigmaGraphCanvas.tsx:398`; the `onNodeClick?.(nodeId)` at `:403` is Story 61.3/61.4's focus path, and `:397` (`selectNode`) is dimming.
- `resetToSeedView` — the reset control must keep working. If its only remaining job (after expansion-unwinding is stripped) reduces to the camera reset already provided by `focusOps`, route the reset control there and delete it; otherwise keep it and strip only its expansion-unwinding.
- Every deletion is a deletion. No `@deprecated`, no unused re-export, no commented-out block.

**Never:**

- Do not touch `minSeedConnections` / the min-connections selector — that is 61.6b, which runs next on this same file.
- Do not reintroduce N-hop ego exploration; the degrees drop is deliberate.
- Do not add IPC handlers or change layout tuning.

## I/O & Edge-Case Matrix

| Scenario               | Input / State                  | Expected Output / Behavior                                   | Error Handling                                 |
| ---------------------- | ------------------------------ | ------------------------------------------------------------ | ---------------------------------------------- |
| Node click, graph mode | Click a node with seeds loaded | Dimming + focus camera + detail panel; **no** neighbor fetch | `kg:relation:network` must not be called       |
| Cmd+Z in graph mode    | Keypress after any interaction | Nothing happens — undo is removed with expansion             | No listener, no throw                          |
| Reset control          | User clicks reset              | Full visible extent restored                                 | Must still work after `resetToSeedView` change |

</intent-contract>

## Code Map

**Group F — expand-on-click machinery**

- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx:398` -- remove **only** this line. `:397` (`selectNode`) and `:403` (`onNodeClick` → focus) both stay. Note `cameraRef.selectNode` (`:727-729`) reuses `handleNodeClickRef`, so this also stops search-overlay and member-list hops from triggering fetches.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- delete `expandNode` (`:740-940`), `collapseNode` (`:942-966`), `handleNodeClick` (`:968-980`), `handleUndo` (`:984-1009`), `isNodeLoading` (`:686-698`, return `:1082`), `collectExpandedNodeIds` / `expandedNodeIds` (`:114`, `:233`, `:301`, `:346`), and the `expanded` / `loadingNeighbors` node attributes (`:212`, `:847`, `:906`, `:947`, `:1002`, `:1023`). **Keep** `selectNode` / `clearAllDimming` (`:651-682`).
- `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` -- delete the Cmd+Z listener (`:29-60`) and unmount it (`SigmaGraphCanvas.tsx:818-821`). Its remaining props (`:18-26`) are already unused stubs — **delete the file** if nothing survives.
- `resetToSeedView` (`:1012-1073`, via `resetToSeedRef` at `SigmaGraphCanvas.tsx:275-280`, `KnowledgeGraphView.tsx:103`) -- its only remaining job is restoring the seed view. If that reduces to the camera reset already provided by `focusOps`, route the reset control there and delete it; otherwise keep it and strip only its expansion-unwinding. **The reset control must keep working either way.**

**Group G — dead layout modules**

- `src/renderer/src/hooks/domain/useTagLayoutResize.ts` -- **DELETE** (zero importers, not even in `hooks/domain/index.ts`).
- `runLayeredLayout` (`useExpandCollapseGraph.helpers.ts:416`) -- **DELETE** (only importer is `useTagLayoutResize`).

**Tests (this story's slice of Groups J/K):**

- DELETE `tests/unit/hooks/useTagLayoutResize.test.ts`.
- DELETE blocks: `useExpandCollapseGraph.helpers.test.ts` `describe('runLayeredLayout')`; `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` expand/collapse/undo/cap/auto-expand/error blocks (`:174-288`, `:290-338`, `:340-420`, `:422-529`, `:531-624`, `:674-706`, `:708-765`) — **keep `seed edge population` (`:767-840`)**; `KnowledgeGraphView.sigma.test.tsx` `describe('useExpandCollapseGraph')` expand/collapse its (`:853-1110`) — **keep the dimming/reset and focus-camera describes (`:498-851`)**.
- NEW: a test asserting a node click issues **no** `kg:relation:network` call.
- e2e: `tests/e2e/pages/GraphModePage.ts` — DELETE `expandNode()` (`:377-409`) and other zero-caller helpers it references; `graph-visual-e2e.electron.spec.ts` — retarget the blind `dblclick` "after-expand" screenshot (`:685-713`) to a focus-camera assertion.

## Tasks & Acceptance

**Execution:**

- [ ] `SigmaGraphCanvas.tsx` -- remove line `:398` only; delete the Cmd+Z mount.
- [ ] `useExpandCollapseGraph.ts` -- delete expand/collapse/undo/isNodeLoading/collectExpandedNodeIds and the `expanded`/`loadingNeighbors` attrs; keep `selectNode`/`clearAllDimming`; resolve `resetToSeedView` per the boundary.
- [ ] `SigmaEventHandlers.tsx` -- delete the undo listener; delete the file if nothing survives.
- [ ] `useTagLayoutResize.ts` + `runLayeredLayout` -- delete both.
- [ ] Unit tests per the slice above; add the no-`kg:relation:network`-on-click test.
- [ ] e2e helpers per the slice above.

**Acceptance Criteria:**

- Given `grep` across `src/`, then `expandNode`, `collapseNode`, `runLayeredLayout`, and `useTagLayoutResize` have no definitions and no callers.
- Given a node click in graph mode, then the focus camera moves and the detail panel opens, and no `kg:relation:network` request is issued.
- Given Cmd+Z after any interaction, then nothing happens (no listener, no throw).
- Given the reset control, then it still restores the full visible extent.
- Given `npm run typecheck` and `npm run lint`, then both are clean with zero warnings and no new suppression entry.

## Verification

- `npm run typecheck` — clean on both projects
- `npm run lint` — 0 errors/warnings; no new suppressions entry
- `npx vitest run tests/unit/hooks tests/unit/renderer tests/unit/components/RelationshipGraph src/renderer/src/hooks/domain/__tests__` — green
- `grep -rnE 'expandNode|collapseNode|runLayeredLayout|useTagLayoutResize' src/` — no definitions/callers
