---
title: 'Story 61.6a-ii — Delete the expand/collapse/undo interaction core'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '0004a7854' # micro-split of 61-6a; runs AFTER 61-6a-i (which is merged)
parent_spec: 'spec-61-6a-retire-expand-on-click.md'
grandparent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6a-retire-expand-on-click'
split_order: 'ii of a-i→a-ii→a-iii'
status: 'done'
final_revision: '4f8cec7bf'
review_loop_iteration: 0
followup_review_recommended: false
context: ['{project-root}/_bmad-output/project-context.md']
warnings: ['largest-of-the-three-micro-stories', 'oversized']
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

Line numbers verified against `28a70a8c9`. Apply deletions **bottom-up within each file** so earlier ranges stay valid.

**`src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` (1085 lines)** — the bulk of the work:

- Delete callbacks: `expandNode` `:728-938` (incl. the `// ── Expand ──` header and its `expandingRef` `:731` / `mountedRef` `:733` + unmount effect `:734-738`), `collapseNode` `:940-964`, `handleNodeClick` `:966-980`, `handleUndo` `:982-1009`.
- Delete `runPartialLayout` `:694-726` — `expandNode:916` is its sole caller.
- Delete `MAX_NEIGHBORS` `:58-59` (expansion cap). **Keep** `DEFAULT_MIN_SEED_CONNECTIONS` `:57` (exported, unrelated).
- Delete `lastExpansion` state end-to-end — it becomes **write-only** (zero readers) once undo is gone, which the "no shims" boundary forbids: type `:132-136`, `useState` `:309-311`, interface field `:174`, return entry `:1077`, and the `setLastExpansion(null)` call + comment in `resetToSeedView` `:1062-1063`.
- Delete interface members `handleNodeClick` `:175` / `handleUndo` `:176` and return entries `:1078` / `:1079`.
- Delete now-unused **imports only** (lint forces this): `:14` `sigmaNodeSize, sigmaNodeColor` (keep the `SigmaNodeAttributes` **type** import on `:13`), `:15` `applyGraphFilters`, `:35` `relationDirectClient`, `makeModeNeighborFilter` from the `.seedEdges` group `:40`, and from `./useExpandCollapseGraph.helpers` `:17-33` exactly four: `NetworkResponse`, `networkNodeToGraphNode`, `networkEdgeToGraphEdge`, `computeInitialPosition`, `bfsReachableFromSeeds`. **Keep every other helper import** — they feed the seed effect, the min-connections re-apply effect, and `resetToSeedView`.
- `resetToSeedView` `:1012-1072` otherwise unchanged; its dep array `:1066-1072` needs no edit. Its `if (attrs.expanded)` branch `:1023-1025` becomes unreachable but stays (vestige owned by 61-6a-iii).

**`src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` (892 lines)**:

- Remove **only** line `:398`. The dep array `:405-411` is unchanged — all five deps stay live, and `expandCollapse` is never destructured, so nothing orphans.
- Delete the `<SigmaEventHandlers>` mount `:816-823` (comment `:816`, `hasSeedNodes &&` guard `:817`, JSX `:818-821`, `:822`, trailing blank `:823`).
- Delete the now-unused import `:14`.
- `handleNodeClickRef` (`:386`, assigned `:453`, read at `:663-665` and `:726-729`) **stays untouched** — both readers still need it for dimming/focus.

**`src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` (63 lines)** — **delete the file.** Its only behavior is the Cmd+Z listener; every other declared prop (`graph`, `onNodeClick`, `onNodeDoubleClick`, `onNodeRightClick`, `onPaneClick`) is already unread. Nothing else in the repo imports it.

**Tests — the draft's block list was incomplete; this is the verified full set:**

- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` (1497 lines) — delete bottom-up: `:957-1157` (orphan section comment + `community detection`, `bridge detection`, `degree sizing`, `isCurrent on edges`, `edge filtering` — these test analytics but use `handleNodeClick` as graph _setup_), `:674-766` (`deterministic initial position`, `error handling`), `:627-658` (only the `mirror state is updated on every graph mutation` **it** — keep the sibling `selectNode` it `:659-671` and the `Graph Sync Contract` describe shell), `:174-625` (`expand flow`, `20-neighbor cap`, `smart leaf auto-expand`, `collapse flow`, `undo (Cmd+Z)`), `:114-143` (`makeNetworkResponse` — all 26 call sites are inside doomed blocks, so it becomes unused and would fail lint). **Keep** `initialization` `:147-172`, `seed edge population` `:767-836`, `min-connections filter` `:838-956`, and both Story 61.2 describes `:1160-1497`. No import becomes unused.
- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` (1129 lines) — the `describe('useExpandCollapseGraph')` region is `:853-1129` (not `:1110`). Delete `:893-932` (`expand fires kg:relation:network…`) and `:934-979` (`collapse hides orphaned nodes`). **Rewrite, do not delete,** `:1082-1128` (`resetToSeedView hides all non-seed nodes`) — it is the only coverage of a behavior this story's AC protects; replace its `handleNodeClick` setup at `:1110` by adding the non-seed node directly to `result.graph` inside `act(...)`, then assert `resetToSeedView` hides it. Keep `initializes with seed nodes visible` `:861-891` and both dimming its `:981-1080`.
- ⚠️ **Corrected during implementation** — the `focus seam (Story 61.4)` describe `:668-807` could **not** be kept as-is. Its three tests proved "focus runs the canvas's own click path" by counting `kg:relation:network` calls, and that fetch came only from `expandNode` — so removing `:398` (which this spec mandates) falsifies their proof mechanism. They were **rewritten, not deleted**, preserving intent: the proof swapped to `shouldDim`, which only `expandCollapse.selectNode` writes and which is reachable only from `SigmaGraphCanvas.handleNodeClick`. Required adding a second unconnected seed Contact to that describe's mock (dimming is unobservable with one node) and dropping the now-unused `networkCalls` helper.

**Stale comments to correct in the same pass** (they name deleted symbols): `SigmaGraphCanvas.tsx:393` and `:49-53`, `KnowledgeGraphView.tsx:262-263` and the file header `:3-6`, `KnowledgeGraphView.sigma.test.tsx:740-741` and its file header. ⚠️ **Corrected during implementation:** `KnowledgeGraphView.tsx:375` is **not** stale — it names `SigmaGraphCanvas.handleNodeClick`, the component's own wrapper, which survives and is still the single funnel. Leave it.

## Tasks & Acceptance

**Execution:**

- [x] `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- remove `:398`, the `<SigmaEventHandlers>` mount `:816-823`, and the `:14` import -- severs both entry points so the hook symbols become provably orphaned.
- [x] `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` -- delete the file -- nothing survives once the undo listener goes, and no other importer exists.
- [x] `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` -- delete the four callbacks, `runPartialLayout`, `MAX_NEIGHBORS`, `expandingRef`/`mountedRef` + its effect, the whole `lastExpansion` state, the four interface/return entries, and the newly-unused imports -- one atomic removal; a partial cut leaves lint-failing unused symbols. (−347 lines)
- [x] `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` -- delete the six ranges listed in the Code Map (bottom-up) including `makeNetworkResponse` -- these blocks cannot compile without the deleted symbols. (−808 lines)
- [x] `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` -- delete the expand and collapse its; **rewrite** the `resetToSeedView` it to seed its non-seed node via `result.graph` instead of a click -- preserves reset coverage, which the AC requires. Also rewrote the three `focus seam` tests (see the ⚠️ Code Map correction).
- [x] Update the stale comments listed in the Code Map -- they would otherwise document symbols that no longer exist. (Five updated; `KnowledgeGraphView.tsx:375` proved not stale and was left alone.)

**Acceptance Criteria:**

- Given `grep -rnE '\b(expandNode|collapseNode|handleUndo|lastExpansion)\b' src/`, when the change is complete, then there are no definitions and no callers (the unrelated `handleUndo` in `ToastWithProgress.tsx` and the `useKeyPress` JSDoc example are pre-existing and out of scope).
- Given `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx`, when the change is complete, then the file does not exist and nothing imports it.
- Given the reset control in graph mode, when the user triggers it, then it still restores the full visible extent (covered by the rewritten `resetToSeedView` test).
- Given a node click in graph mode, when seeds are loaded, then dimming, focus camera and the detail panel still fire (a dedicated no-`kg:relation:network` assertion is added in 61-6a-iii, not here).
- Given `npm run typecheck` and `npm run lint`, when both run, then both are clean with zero warnings and no new suppression entry.

## Spec Change Log

## Review Triage Log

### 2026-07-31 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 5: (high 0, medium 2, low 3)
- defer: 5: (high 0, medium 2, low 3)
- reject: 5
- addressed_findings:
  - `[medium]` `[patch]` The graph hint bar still read "Click any contact to explore their connections" — copy written for an interaction this story deletes. Renamed the key `graph.hint.expandInstruction` → `hint.clickInstruction` and reworded it to the surviving behaviour ("focus on them and highlight their connections") in `en.json`, `fr.json`, `tests/setup/i18n-setup.ts` and the call site. Verified no stale references remain and all 29 `tests/unit/renderer` files still pass.
  - `[medium]` `[patch]` The rewritten focus-seam `dimmedOf` helper returned `undefined` when `__pfGraph` was unpublished or the node absent, so the two negative refusal tests could pass vacuously. Helper now throws on a missing graph or missing node and normalises to a boolean; the three `toBeFalsy()` assertions became `toBe(false)`, matching `tests/CLAUDE.md`'s "assert on actual values" rule.
  - `[low]` `[patch]` The rewritten `resetToSeedView` test's comment claimed `await act` ordered the insertion after the seed-edge effect. It does not — `addNode` is the first statement in the callback. Comment rewritten to state the real reason the await is load-bearing (act's async drain flips `seedEdgesCompleteRef`, so the declutter policy no longer hides the lone seed).
  - `[low]` `[patch]` Removed the stale `// TODO: Always-visible expand affordance for trackpad users` at `SigmaGraphCanvas.tsx:37` — the affordance it requested has no feature behind it any more.
  - `[low]` `[patch]` The spec's own Design Notes justified deleting the analytics test blocks by citing `graphFilters.test.ts` and `helpers.test.ts` as surviving coverage — self-defeating, since this same diff orphans those modules. Reworded to split live algorithms (still covered, nothing regresses) from newly-dead ones, and to point at the deferred-work ledger.

## Design Notes

**Why deleting the analytics test blocks loses no coverage of live code.** `:960-1157` reads like it tests Story 31.3/31.4 features, but it splits cleanly in two. `detectCommunities`, `markBridges` and `applyDegreeSizing` stay live — still called by the seed effect and `resetToSeedView` — and keep direct unit coverage in `useExpandCollapseGraph.helpers.test.ts`, so nothing regresses. `computeInitialPosition`, `bfsReachableFromSeeds`, `relationEdgeIsCurrent` and `applyGraphFilters` are the other half: this story removes their last production caller, so their surviving tests now cover dead code. ⚠️ **Noted during review:** that makes those tests a poor safety net, not a good one — the deletion is still correct, but the honest justification is "the hook-level blocks only reached these functions _through_ expansion, so they die with it", not "coverage is preserved". The newly-orphaned modules — including all of `components/RelationshipGraph/graphFilters.ts` — are logged in `deferred-work.md` for 61-6a-iii.

**Why `lastExpansion` goes but the `expanded`/`loadingNeighbors` attributes stay.** `lastExpansion` exists solely to feed undo — with `handleUndo` gone it has a writer and no reader, which is the shim the boundary forbids. The node attributes are different: they are still _read_ (`isNodeLoading`, `collectExpandedNodeIds`, the `resetToSeedView` branch) and still initialized to `false`, so they compile and behave as inert defaults. Removing them requires reshaping the mirror-state type and its external consumers, which is 61-6a-iii's stated job.

**Deferred (record in `deferred-work.md`, do not act here):** `networkNodeToGraphNode`, `networkEdgeToGraphEdge`, `computeInitialPosition`, `bfsReachableFromSeeds` and `makeModeNeighborFilter` lose their last production caller in this story but keep their definitions and their helper tests. 61-6a-iii's spec does not currently cover them.

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0, no errors.
- `npm run lint` -- expected: exit 0 with `--max-warnings=0`; no new entry in either suppression file.
- `npx vitest run src/renderer/src/hooks/domain/__tests__ tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` -- expected: `6 failed | 106 passed`. ⚠️ **Corrected during implementation:** "all green" was not achievable. Baseline `0004a7854` fails `11 | 132`; the 6 survivors (`min-connections filter` ×4, `mode switch (Story 61.2)` ×2) are pre-existing, verified byte-identical via a stash round-trip, and assert pre-Story-61.5 min-connections semantics that `getDeclutterPolicy` superseded. `KnowledgeGraphView.sigma.test.tsx` is fully green (21/21). Do **not** pass `--coverage` on the renderer suite (v8 instrumentation flakes `userEvent`/`waitFor` here).
- `grep -rnE '\b(expandNode|collapseNode|handleUndo|lastExpansion)\b' src/` -- expected: only `ToastWithProgress.tsx` (unrelated toast undo) and the `useKeyPress.ts` JSDoc example.
- `grep -rn 'SigmaEventHandlers' src/ tests/` -- expected: no hits.

## Auto Run Result

Status: done

**Implemented change.** Deleted the expand/collapse/undo interaction core from graph mode. Node clicks now do dimming + focus camera + detail panel only; Cmd+Z is gone. Net −1362 / +113 lines across 6 files plus one file deletion. The three-way distinction that made this delicate — dimming (`selectNode`), focus (`onNodeClick`) and expansion (`handleNodeClick`) all hung off the same node click — was preserved exactly: only the expansion call was cut.

**Files changed.**

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` (−347) — deleted `expandNode`, `collapseNode`, `handleNodeClick`, `handleUndo`, `runPartialLayout`, `MAX_NEIGHBORS`, `expandingRef`/`mountedRef` + its effect, the whole `lastExpansion` state, and the now-unused imports.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` — removed the expansion call, the `SigmaEventHandlers` mount and import, a stale TODO, and two stale comments; re-keyed the hint string.
- `src/renderer/src/components/RelationshipGraph/SigmaEventHandlers.tsx` — deleted (its only behaviour was the Cmd+Z listener; every other declared prop was already unread).
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx` — two stale comments.
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` (−808) — deleted the 11 blocks that could not compile without the removed symbols, plus the orphaned `makeNetworkResponse`.
- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — deleted the expand/collapse tests; **rewrote** the `resetToSeedView` test and the three focus-seam tests to preserve their intent with a proof mechanism that survives the deletion.
- `src/renderer/src/i18n/locales/{en,fr}.json`, `tests/setup/i18n-setup.ts` — hint copy corrected (review patch).

**Review findings.** 2 adversarial reviewers, findings deduplicated. 0 intent_gap, 0 bad_spec (no loopback), 5 patches applied, 5 deferred to `deferred-work.md`, 5 rejected. The two user-facing findings were verified by hand before triage: the hint string was patched; the `(+N)` hidden-neighbour badge was deferred because deciding whether it should be deleted or re-framed is a product call this workflow must not make unattended.

**Verification.**

- `npm run typecheck` — exit 0.
- `npm run lint` — exit 0 at `--max-warnings=0`, no new suppression entry.
- `npx vitest run tests/unit/renderer` — 29/29 files pass (confirms the shared i18n-setup edit is safe).
- `npx vitest run src/renderer/src/hooks/domain/__tests__ tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — `6 failed | 106 passed`. **All 6 failures are pre-existing**, verified by a stash round-trip at `0004a7854` (baseline: `11 failed | 132 passed`; the 5 that vanished lived in deleted blocks, the surviving 6 are byte-identical). `KnowledgeGraphView.sigma.test.tsx` is 21/21 green.
- `grep` — `expandNode`/`collapseNode`/`handleUndo`/`lastExpansion` have no definitions or callers in `src/` (only the unrelated `ToastWithProgress` undo and a `useKeyPress` JSDoc example); `SigmaEventHandlers` has zero hits.

**Residual risks.**

- The 6 red tests in `useExpandCollapseGraph.test.ts` remain red. They assert pre-Story-61.5 min-connections semantics that `getDeclutterPolicy` superseded, and they sit in blocks this spec explicitly keeps. Any "graph suites are green" claim for 61-6a-iii needs the same qualifier.
- Six modules (`graphFilters.ts` plus five `useExpandCollapseGraph.helpers`/`.seedEdges` exports) lost their last production caller here and are now kept green only by their own tests. `spec-61-6a-iii` does not currently name any of them — if it is not amended, they survive the epic.
- The `(+N)` badge and the `visibleNodeCount > 25` reset gate are both behaviourally affected but unresolved, by design. Both are ledgered.
- Node-click behaviour has no explicit "issues no `kg:relation:network`" regression test yet — that assertion is 61-6a-iii's stated deliverable, so between these two stories the guarantee rests on the symbol-level greps above.
