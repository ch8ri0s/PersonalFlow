---
title: 'Lot N: graph cleanup follow-up — drop graphology-layout-force, extract the canvas menus, rename useExpandCollapseGraph (DW-329, 331, 112)'
type: 'refactor'
created: '2026-11-25'
status: 'done'
route: 'dispatch'
review_loop_iteration: 0
baseline_commit: '57a408ad74ba27154e9d97cf6ea0bd2534d2d61c'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:**

- `graphology-layout-force` is still listed in `package.json` and the lockfile, although nothing imports it since Lot K (DW-329).
- `SigmaGraphCanvas.tsx` sits at 499 of 500 code lines, so its next edit fails `check:components`. Also, `KnowledgeGraphView`'s focus fallback finds the canvas container by querying `data-testid` (DW-331).
- The `useExpandCollapseGraph` hook family is still named after expand/collapse, which no longer exists. The hook now owns the graphology graph: seeding, layout, declutter, selection dimming and reset (DW-112).

**Approach:** One PR, three ordered commits, as decided by the user on 2026-11-25:

1. Remove the dependency from `package.json` and `package-lock.json`.
2. Extract the entity and inferred-edge context-menu rendering from `SigmaGraphCanvas.tsx` into a small `SigmaContextMenus` component. Give `KnowledgeGraphView` a real reference to the canvas container instead of the `data-testid` query.
3. Rename the hook family to `useGraphModel`, a mechanical rename with no behaviour change. The new name was chosen by the user.

## Boundaries & Constraints

**Always:**

- Graph behaviour, menu behaviour and focus behaviour do not change. All Lot L focus-fallback and menu tests pass with only import or name updates.
- **Commit 1 (dependency):**
  - Use `npm uninstall --package-lock-only graphology-layout-force`.
  - The lockfile diff touches only that package's entries. `lockfileVersion` is unchanged and the file is not reformatted.
  - `npm ls graphology-layout-force` shows no dependent.
  - The repo has no remaining reference to the package. Check `src`, `tests`, `scripts`, build configs and `.github`.
- **Commit 2 (extraction):**
  - `SigmaContextMenus` takes only what it renders: menu state, handlers, the focus-fallback getter and the navigate action. It imports only the two menus and their types.
  - Production code reaches the container through a ref or callback prop passed through `SigmaGraphCanvas` (no `forwardRef` through `SigmaErrorBoundary`). The `data-testid` stays for tests.
  - `SigmaGraphCanvas.tsx` ends clearly under its limit.
- **Commit 3 (rename):**
  - Use `git mv` for all six source files: `useExpandCollapseGraph{,.helpers,.seedEdges,.seedLayout,.positionCache,.carryOver}.ts` become `useGraphModel{…}.ts`.
  - Rename their test files under `src/renderer/src/hooks/domain/__tests__/` and `tests/unit/hooks/` the same way.
  - Rename the identifiers: `useExpandCollapseGraph` → `useGraphModel`, `UseExpandCollapseGraphReturn` (and any other `ExpandCollapse` type) → `UseGraphModel…`, local `expandCollapse` → `graphModel`.
  - Update every import path, every `vi.mock` / `vi.importActual` / `typeof import(...)` path string, and the `eslint-suppressions.json` key for the hook file. Rename that key; do not prune it.
  - Afterwards, `grep -rn "ExpandCollapse\|expandCollapse" src tests scripts eslint-suppressions.json` returns nothing.

**Never:**

- Do not run a plain `npm install` or `npm uninstall`. The worktree's `node_modules` is a symlink to the main checkout.
- Do not edit historical docs, closed ledger entries or old specs under `_bmad-output/` or `docs/` to rename the hook.
- Do not change any graph logic in the rename commit.

</frozen-after-approval>

## Code Map

- `package.json:302`, `package-lock.json` (root `packages[""].dependencies`, `node_modules/graphology-layout-force` entry) -- commit 1.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- menu sources:
  - state `contextMenu` (:105);
  - `useGraphNavigation` gives `navigateActionFor` (:128);
  - the inferred-edge hook gives `edgeMenu` / `closeEdgeMenu` / `handleConfirm` / `handleDismiss` (:139-142);
  - `contextMenuNavigate` (:599);
  - render blocks `:646-675`, where `onViewDetails` calls `expandCollapse.selectNode(...)` then `setContextMenu(null)`;
  - `getFocusFallback={() => containerRef.current}`;
  - the container `<section ref={containerRef} tabIndex={-1} aria-label=… data-testid="sigma-canvas-container">`.
  - Keep state ownership in the canvas. The new component only renders.
- New `src/renderer/src/components/RelationshipGraph/SigmaContextMenus.tsx` -- the render-only component.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.types.ts` -- the new optional prop for the container reference (e.g. `canvasContainerRef?: RefObject<HTMLElement | null>`, or a callback).
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx:113,255-258,439` -- `rootRef` and the `querySelector('[data-testid="sigma-canvas-container"]')` fallback. Replace them with the passed reference, and drop `rootRef` if nothing else uses it.
- Rename surface: about 47 files in `src/` and `tests/` (enumerate with `grep -rln "useExpandCollapseGraph\|UseExpandCollapseGraph\|expandCollapse"`), plus `eslint-suppressions.json:2019`. Stryker `mutate`, `scripts/` and `tests/e2e` hold no references (checked).
- `_bmad-output/implementation-artifacts/deferred-work.md` -- close DW-112, DW-329 and DW-331.

## Tasks & Acceptance

**Execution:**

- [x] Commit 1 -- dependency removal, lockfile-only -- DW-329
- [x] Commit 2 -- `SigmaContextMenus` extraction plus the container ref prop; update `KnowledgeGraphView` -- DW-331
- [x] Commit 3 -- `useGraphModel` rename across files, identifiers, mock paths and the suppression key -- DW-112
- [x] Ledger -- close the three DWs (in commit 3, or in a final commit)

**Acceptance Criteria:**

- Given commit 1, when running `npm ls graphology-layout-force`, then it reports nothing, and `grep -rn graphology-layout-force . --exclude-dir=node_modules` finds nothing outside `_bmad-output`.
- Given commit 2, when running `npm run check:components`, then `SigmaGraphCanvas.tsx` passes with headroom. `KnowledgeGraphView.tsx` contains no `querySelector` for the canvas.
- Given commit 3, when grepping `src tests scripts eslint-suppressions.json` for `ExpandCollapse|expandCollapse`, then there are zero hits, and every `vi.mock` path resolves to an existing module.
- Given the whole PR, the Lot L focus tests (`graphContextMenus`, `useGraphEscape`, the `KnowledgeGraphView.sigma` DW-247 cases) pass.

## Verification

**Commands:**

- `npm run typecheck` -- expected: no errors
- `npm run lint` -- expected: clean
- `npm run check:components && npm run check:circular` -- expected: clean
- `npx vitest run src/renderer/src/components/RelationshipGraph src/renderer/src/hooks/domain tests/unit/hooks tests/unit/components tests/unit/renderer src/renderer/src/graph-mode src/renderer/src/pages tests/unit/architecture` -- expected: all pass
- `git diff -M --stat <baseline>` -- expected: renamed files show as renames

## Implementation Notes

- Commit 1 (`21f5e4563`): `npm ls graphology-layout-force` prints the package as `extraneous` (no dependent) because the worktree's `node_modules` is the main checkout's; it disappears on the next `npm install` there. The AC grep still hits four lines in `docs/superpowers/specs/2026-03-*`, historical design docs left unedited per Never.
- Commit 2 (`c16e1f09a`): `canvasContainerRef` is mirrored from the canvas's own `containerRef` in an effect and nulled on unmount, like `graphRef`, so the fallback is a no-op when the canvas is not mounted (as the old `querySelector` was). The extraction dropped the canvas below its `sonarjs/cognitive-complexity` suppression, so that entry was pruned. `SigmaGraphCanvas.tsx`: 498 to 487, then 481 after the rename.
- Commit 3 (`f432a64aa`): replacements ran in the order `ExpandCollapseGraph`, `expandCollapseGraph`, `ExpandCollapse`, `expandCollapse`. Besides the `eslint-suppressions.json` key, the `.component-size-baseline.json` key and name for the hook file were renamed too. All 12 moved files show as renames in `git diff -M`.

## Spec Change Log

## Review Triage Log

| #   | Source                   | Finding                                                                                                             | Verdict | Evidence                                                                                                                                                       | Route                                                                                  |
| --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | verification-gap + blind | `SigmaContextMenus` and the canvas→menu wiring (View details selection, Confirm/Dismiss mapping, evidence) untested | medium  | No test opened the edge menu through the component or asserted selection after "View details"; a swapped `onEdgeConfirm`/`onEdgeDismiss` passed every test     | patch (`SigmaContextMenus.test.tsx` + canvas-level selection test, commit `6e3cd3356`) |
| 2   | blind                    | `InferredEdgeMenuState` hand-copies the hook's `EdgeMenuState`                                                      | low     | Structural copy only; derived from `UseSigmaInferredEdgesResult['edgeMenu']` now                                                                               | patch                                                                                  |
| 3   | edge-case + blind        | commit-1 ACs fail literally (`npm ls` shows `extraneous`; 4 hits in `docs/superpowers/specs/2026-03-*`)             | false   | `extraneous` comes from the shared `node_modules` of the main checkout, not from the lockfile; the doc hits are historical docs the frozen Never rule excludes | reject                                                                                 |
| 4   | blind                    | new `&& contextMenu` guard in `onViewDetails` untested                                                              | low     | Narrowing guard for a closure that only runs while the menu renders; rarely met                                                                                | reject                                                                                 |
| 5   | blind                    | container-ref nulling on canvas unmount untested                                                                    | low     | Fallback is only scheduled after an overlay close on a mounted canvas; rarely met                                                                              | reject                                                                                 |
| 6   | blind                    | ref mirrored in an effect instead of a callback ref                                                                 | low     | The `<section>` is always rendered; works as written; style only                                                                                               | reject                                                                                 |
| 7   | blind                    | baseline-key rename and suppression prune not logged                                                                | false   | Both recorded in Implementation Notes                                                                                                                          | reject                                                                                 |
| 8   | blind                    | rename AC grep omits `.component-size-baseline.json`                                                                | low     | The key was renamed; grep scope is spec text                                                                                                                   | reject                                                                                 |
| 9   | blind                    | formatter churn (collapsed unions) inside the rename commit                                                         | low     | lint-staged Prettier re-applies it on commit; reverting is not stable                                                                                          | reject                                                                                 |
| 10  | blind                    | stores import `GraphNodeMode` from the hook's `positionCache` sidecar                                               | low     | Pre-existing dependency direction, not caused by the rename                                                                                                    | defer (DW-337)                                                                         |
| 11  | blind                    | the main checkout keeps `graphology-layout-force` installed until its next `npm install`                            | low     | Local-only; CI's `npm ci` follows the lockfile                                                                                                                 | reject (noted to user)                                                                 |
