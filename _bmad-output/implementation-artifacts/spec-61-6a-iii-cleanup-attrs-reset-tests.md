---
title: 'Story 61.6a-iii — Remove vestigial expansion state, resolve reset, add tests + e2e'
type: 'refactor'
created: '2026-07-30'
baseline_revision: 'd7a6e9dc3' # micro-split of 61-6a; runs AFTER 61-6a-ii
parent_spec: 'spec-61-6a-retire-expand-on-click.md'
grandparent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6a-retire-expand-on-click'
split_order: 'iii of a-i→a-ii→a-iii'
status: 'backlog'
---

<intent-contract>

## Intent

**Problem:** After 61-6a-ii deletes the expand/collapse/undo machinery, the `expanded`/`loadingNeighbors` node attributes, `isNodeLoading`, and `collectExpandedNodeIds`/`expandedNodeIds` are vestigial — written by nothing, still read (returning defaults). `resetToSeedView` still carries expansion-unwinding logic. And the two silent-failure deletions (no fetch on click; no expansion) have no explicit regression test, while the e2e helpers still reference `expandNode`.

**Approach:** Remove the vestigial state and derived reads, strip `resetToSeedView` down to the seed-view/camera reset (keeping the reset control working), add the regression test that a node click issues no `kg:relation:network`, and clean the e2e helpers.

## Boundaries & Constraints

**Always:**

- `resetToSeedView` — the **reset control must keep working.** If, once expansion-unwinding is stripped, its job reduces to the camera reset already provided by `focusOps`, route the reset control there and delete `resetToSeedView`; otherwise keep it and strip only the expansion-unwinding.
- The `expandedNodeIds` field is part of the mirror/return shape — remove it from the type and every consumer in the same change, or the read sites won't compile.
- Every deletion is a deletion. No shims.

**Never:**

- Do not reintroduce any expansion behaviour.
- Do not touch `selectNode`/`clearAllDimming`/the focus path.

## I/O & Edge-Case Matrix

| Scenario               | Input / State                  | Expected Output / Behavior                                        | Error Handling           |
| ---------------------- | ------------------------------ | ----------------------------------------------------------------- | ------------------------ |
| Node click, graph mode | Click a node with seeds loaded | Focus camera + detail panel; **no** `kg:relation:network` request | Asserted by the new test |
| Reset control          | User clicks reset              | Full visible extent restored                                      | Must still work          |

</intent-contract>

## Code Map

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- delete `isNodeLoading` (`:686-698`, interface `:180`, return `:1083`) and its consumers; delete `collectExpandedNodeIds` usage (`:346`) and the `expandedNodeIds` mirror field (`:114` import if now unused, plus every read site); remove the `expanded` / `loadingNeighbors` node attributes (`:212` and any remaining set/read sites). Resolve `resetToSeedView` (`:1012-1073`) per the boundary — strip expansion-unwinding, keep the reset.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` / `KnowledgeGraphView.tsx` -- remove any consumer of `isNodeLoading` / `expandedNodeIds`; if `resetToSeedView`/`resetToSeedRef` (`SigmaGraphCanvas.tsx:275-280`, `KnowledgeGraphView.tsx:103`) is collapsed into the camera reset, rewire the reset control accordingly. **The reset button/Escape/empty-click reset must all still work.**

**Tests + e2e:**

- NEW: a unit test asserting a node click issues **no** `kg:relation:network` call (place with the graph interaction tests).
- `tests/e2e/pages/GraphModePage.ts` -- **DELETE** `expandNode()` (`:377-409`) and other now-zero-caller helpers it references (`getStrandedHiddenNodes()`, `nodeScreenPosition()` if unused).
- `tests/e2e/graph-visual-e2e.electron.spec.ts` -- retarget the blind `dblclick` "after-expand" screenshot (`:685-713`) to a focus-camera assertion.

## Tasks & Acceptance

**Execution:**

- [ ] `useExpandCollapseGraph.ts` -- remove `isNodeLoading`, `collectExpandedNodeIds`/`expandedNodeIds`, and the `expanded`/`loadingNeighbors` attrs; resolve `resetToSeedView` keeping the reset working.
- [ ] Rewire any external consumers of the removed derived state / reset ref.
- [ ] Add the no-`kg:relation:network`-on-click unit test.
- [ ] e2e: delete `expandNode()` + zero-caller helpers; retarget the after-expand screenshot to a focus assertion.

**Acceptance Criteria:**

- Given `grep` across `src/`, then `expandedNodeIds`, `isNodeLoading`, `collectExpandedNodeIds`, and the `expanded`/`loadingNeighbors` node attributes have no live definitions or reads (except unrelated same-named attrs, if any — verify).
- Given a node click in graph mode, then the focus camera moves and the detail panel opens, and **no** `kg:relation:network` request is issued (asserted by the new test).
- Given the reset control (button, Escape, empty-canvas click), then each still restores the full visible extent.
- Given the PR e2e gate, then no spec references a removed expand helper.
- Given `npm run typecheck` and `npm run lint`, then both are clean.
- **Together with 61-6a-i/ii:** the parent 61-6a acceptance holds — `expandNode`/`collapseNode`/`runLayeredLayout`/`useTagLayoutResize` gone; node click is focus-only with no fetch; Cmd+Z inert; reset works.

## Verification

- `npm run typecheck` / `npm run lint` — clean
- `npx vitest run tests/unit/hooks tests/unit/renderer tests/unit/components/RelationshipGraph src/renderer/src/hooks/domain/__tests__` — green
- `grep -rnE 'expandedNodeIds|isNodeLoading|collectExpandedNodeIds' src/` — no live reads
