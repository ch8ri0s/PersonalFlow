---
title: 'Story 61.6a-iii — Remove vestigial expansion state, resolve reset, add tests + e2e'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '18f2ddfe1' # micro-split of 61-6a; runs AFTER 61-6a-ii
parent_spec: 'spec-61-6a-retire-expand-on-click.md'
grandparent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6a-retire-expand-on-click'
split_order: 'iii of a-i→a-ii→a-iii'
status: 'done'
final_revision: 'eae64e791'
review_loop_iteration: 0
followup_review_recommended: false
context: ['{project-root}/_bmad-output/project-context.md']
warnings: ['oversized']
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

Line numbers verified at `18f2ddfe1`. Apply deletions **bottom-up within each file**.

**Resolved up front — `resetToSeedView` SURVIVES.** The boundary's conditional does not trigger. `focusOps.resetView` (`sigmaFocusControls.ts:139-145`) is **camera-only**: it frames the already-visible nodes and never mutates the graph. `resetToSeedView` _changes what is visible_. The two are already wired to **different** toolbar buttons (`GraphControls.tsx:199-219` `onReset` → camera; `:221-230` `onResetToSeed` → `resetToSeedView`). Strip only the expansion branch; keep everything else.

**`src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` (738 lines)** — the bulk:

- Delete `isNodeLoading`: interface member `:160`, definition + JSDoc `:661-668`, return entry `:736`. Zero readers repo-wide.
- Delete the `expandedNodeIds` mirror field: `GraphMirrorState` declaration `:103`, and the three writes `:213` (useState init), `:281` (graph-change reset effect), `:322` (inside `syncMirror`). It ships inside `mirrorState` (`:732`) — no separate return entry to remove.
- Delete `collectExpandedNodeIds` from the import list `:19` (leave every other import in that `:15-26` block — they are all live).
- Delete the vestigial node attributes from the seed initializer `:192-193` (`expanded: false`, `loadingNeighbors: false`) **and `:195` `remainingNeighborCount: 0`** — the same expansion-bookkeeping class, written once and read nowhere in `src/`. Leaving it makes the AC's "no vestigial expansion attributes" only half-true.
- Inside `resetToSeedView`, delete **only** `:682-684` (`if (attrs.expanded) { graph.setNodeAttribute(id, 'expanded', false); }`). **Keep `:685-687` (`shouldDim` clear) and every other line.** Its dep array `:722-728` needs no edit.
- Correct stale prose: file header `:6-8` ("manages expand/collapse of nodes"), `:670` JSDoc and `:672` comment (both claim "clear expanded flags").

**`src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts`** — delete `collectExpandedNodeIds` (`:348-355`, incl. its JSDoc). Removing its sole caller above orphans the definition; leaving it is the shim the boundary forbids. **Do not touch any other export in this file** (see Design Notes).

**`src/renderer/src/hooks/domain/useGraphSeed.ts`** — remove `expanded` / `loadingNeighbors` from the `SigmaNodeAttributes` type (`:41-42`) and from the seed init (`:160-161`).

**`src/renderer/src/hooks/domain/useFocusedNetworkSeed.ts`** — remove the two attribute writes (`:41-42`).

**`src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx`** — the `nodeReducer` reads the raw attributes, so a symbol-name search misses it:

- `:561-571` — delete `const isLoading` (`:563`), `const isExpanded` (`:564`) and their two label branches (`:565-568`), collapsing to `if (hiddenCount > 0)`. **The `(+N)` `hiddenNeighborCount` branch (`:569-571`) MUST SURVIVE** — it is written by `seedEdges.ts:161` via `finishSeedPopulation` (`useExpandCollapseGraph.ts:483`), is independent of expansion, and its fate is a deferred product decision this story must not pre-empt.
- Correct stale comments: `:561` ("hidden neighbor count, loading, expanded" → hidden neighbor count only), `:241`, `:123`, `:778`.
- No consumer of `isNodeLoading` / `expandedNodeIds` exists here or anywhere in `src/` — nothing to rewire. `resetToSeedRef` (`:123-124`, `:200`, `:273-277`) stays untouched.

**Tests:**

- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — **NEW** test in the `focus seam (Story 61.4)` describe (after `:829`): a node click issues no `kg:relation:network`. Use the block's existing `mountWithFocusRef()` + `fireSigmaEvent('clickNode', …)` (the real `SigmaGraphCanvas.handleNodeClick` path) and the before/after call-count idiom already used at `:441-460`. The negative assertion **must** be paired with positive assertions (dimming via `dimmedOf()` `:740-758`, focus chip, camera `animate`) or it passes vacuously on a dead click path. Also delete the `expandedNodeIds` assertion `:912` and the attribute fixtures `:220-221, 896-897, 928-929, 941-942, 978-979, 991-992, 1029-1030, 1062-1063, 1083`.
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` — delete the `expandedNodeIds` assertion `:129` and the attribute fixture `:109-110`. **Do not touch the 6 red tests** (see Verification).
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.helpers.test.ts` — delete the `collectExpandedNodeIds` describe `:392-407` and its import `:19`; attribute fixture `:47`.
- `src/renderer/src/hooks/domain/__tests__/useGraphSeed.test.ts` — attribute fixture `:140`.

**e2e:**

- `tests/e2e/pages/GraphModePage.ts` — **DELETE** `expandNode()` (`:377-408`, the only helper touching `expanded`) and `getStrandedHiddenNodes()` (`:227-244`); both are zero-caller. **KEEP `nodeScreenPosition()` (`:315-367`)** — the spec's "if unused" conditional resolves to _used_: `doubleClickNode()` (`:372-375`) calls it and has two live callers (`graph-interactions.spec.ts:217`, `:305`). **KEEP `dismissNodeDetailOverlay()`** (external caller at `graph-interactions.spec.ts:322`). Correct `doubleClickNode`'s JSDoc `:369-371` — it justifies its click cadence with "the first click starts an async expansion", which is no longer true.
- `tests/e2e/graph-visual-e2e.electron.spec.ts` — retarget `:703-708`: replace the blind coordinate `dblclick` with a deterministic focus click and rename the screenshot `50c-06-after-expand` → `50c-06-after-focus`; assert `[data-testid="graph-focus-chip"]` is visible before screenshotting. Also correct the header summary `:9` ("double-click expand").

## Tasks & Acceptance

**Execution:**

- [x] `useExpandCollapseGraph.ts` -- delete `isNodeLoading`, the `expandedNodeIds` field + its three writes, the `collectExpandedNodeIds` import, the three vestigial attribute initializers, and `resetToSeedView`'s `:682-684` expansion branch; fix the three stale comments -- one atomic removal; a partial cut leaves lint-failing unused symbols.
- [x] `useExpandCollapseGraph.helpers.ts` -- delete `collectExpandedNodeIds` -- its sole caller dies above, and a definition with no caller is the forbidden shim.
- [x] `useGraphSeed.ts` + `useFocusedNetworkSeed.ts` -- drop the two attributes from the `SigmaNodeAttributes` type and both seed initializers -- the type is the contract the nodeReducer reads through.
- [x] `SigmaGraphCanvas.tsx` -- collapse the nodeReducer badge chain to the `(+N)` branch and fix four stale comments -- these raw-attribute reads are the only consumer a symbol search would miss.
- [x] `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` -- add the no-`kg:relation:network` regression test with paired positive assertions; drop the `expandedNodeIds` assertion and attribute fixtures. (Also removed a `remainingNeighborCount: 0` fixture at `:1065` the Code Map missed; `:1083` was an assertion, not a fixture — deletion still correct.)
- [x] `useExpandCollapseGraph.test.ts` / `.helpers.test.ts` / `useGraphSeed.test.ts` -- drop the `expandedNodeIds` assertion, the `collectExpandedNodeIds` describe, and the attribute fixtures -- they would otherwise assert removed state.
- [x] `tests/unit/hooks/useGraphDeclutterDisclosure.test.ts` -- drop the `expanded`/`loadingNeighbors` pair from `makeSeedNode()` (`:38-39`) -- **missed by the Code Map**; AC #1's repo-wide grep would have stayed red.
- [x] `tests/e2e/pages/GraphModePage.ts` -- delete `expandNode()` and `getStrandedHiddenNodes()`; keep `nodeScreenPosition()`/`dismissNodeDetailOverlay()`; fix `doubleClickNode`'s JSDoc.
- [x] `tests/e2e/graph-visual-e2e.electron.spec.ts` -- retarget the after-expand screenshot to a focus-chip assertion and rename it.

**Acceptance Criteria:**

- Given `grep -rnE '\b(expandedNodeIds|isNodeLoading|collectExpandedNodeIds|loadingNeighbors|remainingNeighborCount)\b' src/ tests/`, when the change is complete, then there are no definitions and no reads. (`expanded` is excluded from this grep: the unrelated sidebar `expanded` state and `aria-expanded` are pervasive — verify that attribute by its writers instead.)
- Given `grep -rn "'expanded'" src/renderer/src/hooks/domain src/renderer/src/components/RelationshipGraph`, when the change is complete, then no node attribute named `expanded` is written or read.
- Given a node click in graph mode with seeds loaded, when the click is dispatched through the production `clickNode` path, then no `kg:relation:network` request is issued **and** dimming, the focus chip and the camera animation all still fire (both halves asserted by the new test).
- Given the reset-to-seed button, when the user triggers it, then it still un-hides seeds, re-applies the declutter policy and re-lays out — i.e. restores the full visible extent. (Escape, empty-canvas click and the circular-arrow reset button are camera-only paths that never reach `resetToSeedView`; they must remain unchanged, not re-verified against it.)
- Given the `(+N)` hidden-neighbour badge, when a seed has hidden neighbours, then it still renders — this story removes the two dead sibling branches, not the badge.
- Given `npm run typecheck` and `npm run lint`, when both run, then both are clean with zero warnings and no new suppression entry.
- Given `grep -rn 'expandNode\|getStrandedHiddenNodes' tests/`, when the change is complete, then there are no hits.

## Spec Change Log

## Review Triage Log

### 2026-07-31 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 5: (high 0, medium 1, low 4)
- defer: 4: (high 1, medium 1, low 2)
- reject: 6
- addressed_findings:
  - `[medium]` `[patch]` The retargeted e2e focus assertion could pass on leftover state. A blind coordinate click runs immediately before it, focus has **no toggle-off**, so a `graph-focus-chip` left over from _that_ click would satisfy `toBeVisible()` even if the synthetic `clickNode` emit were never handled. Both reviewers found this independently. Now presses Escape and asserts the chip is hidden before emitting, then asserts the chip **names the targeted node** — so the assertion can only be satisfied by this emit.
  - `[low]` `[patch]` The e2e node picker selected `visible[0]` using only the graph's `hidden` attribute, but the `nodeReducer` can hide a node the graph considers visible — the camera would then frame a blank. Now also skips nodes whose `sigma.getNodeDisplayData(id).hidden` is true.
  - `[low]` `[patch]` The e2e `page.evaluate` returned bare `null` for both "sigma never mounted" and "every node is decluttered away", so `expect(...).not.toBeNull()` conflated two very different failures. Now returns a discriminated `{ error }` and asserts on it.
  - `[low]` `[patch]` `src/renderer/src/hooks/domain/graphDeclutterPolicy.ts:69` still read "never an expanded non-seed node", naming the attribute this story removes. Reworded to "never a non-seed node". It sat outside the files the Code Map listed, which is exactly why a symbol-name search missed it.
  - `[low]` `[patch]` `eslint-suppressions.json` declared `sonarjs/cognitive-complexity: count 2` for `useExpandCollapseGraph.ts`; this diff's deletions dropped the file to **0** violations, verified with `--suppressions-location` against an empty file. Removed that one entry **by hand**. `npm run lint:prune` was rejected as the fix: it swept 74 lines across ~15 unrelated files (pre-existing staleness from other work), which would have bundled unrelated changes into this story's commit. ⚠️ The reviewer's claim that the sibling `SigmaGraphCanvas.tsx` and `useExpandCollapseGraph.helpers.ts` entries were also stale is **false** — both still have a live violation; only this file's was stale.

**Rejected findings worth recording (all three of the review's `high`-severity findings were factually wrong).** One reviewer asserted that the new regression test is unfalsifiable because `relationDirectClient.network()` has zero reachable callers — and, following from that, that the whole `useFocusedNetworkSeed` / Story-61.5 focused-ego subsystem is dead. Both rest on the claim that "every production writer of `centerEntityId` passes `null`". Checked directly: there are **three** live non-null writers — `graph-mode/GraphModeCanvas.tsx:72` (node **double**-click), `components/ContactDetail/CompanyTab.tsx:55` ("view in graph"), and `components/ContactTable/VirtualizedContactTable.tsx:400` (tag-centred jump). So `relation.network` is genuinely reachable in production, and the test's negative half carries real information: it proves a **single** click does not fetch, while a **double** click still legitimately does. That single/double split is precisely the boundary this story protects, and it is also why this is _not_ a revival of the proof mechanism 61-6a-ii discarded — that one was a **positive** proof ("focus ran the click path") which died when the fetch left the single-click path; this is a **negative** refusal proof, which is only meaningful _because_ the fetch remains reachable elsewhere. Also rejected: the e2e emit "trades away real-input coverage" (the blind coordinate click it replaced asserted nothing at all and could miss every node); the renamed screenshot "is never asserted against a baseline" (true of the entire opt-in, non-CI, human-review-only file by design — and it now has a chip assertion in front of it); and `expect(graph?.order).toBe(2)` being weaker than the throwing `dimmedOf` helper (it fails correctly on `undefined`).

## Design Notes

**Why `resetToSeedView` survives.** Enumerated, its remaining work is all live and none of it is camera work: un-hide every seed (undoing declutter/min-connections hiding — the reason the button exists), clear dimming, re-apply `runDeclutterPolicy`, run ForceAtlas2 on visible nodes, refresh the per-mode position cache (or a mode round-trip restores the pre-reset layout), recompute `detectCommunities`/`markBridges`/`applyDegreeSizing`, and `syncMirror(null)`. `focusOps.resetView` does none of that. Collapsing one into the other would silently drop six behaviours.

**A correction the AC encodes.** The intent contract's matrix says "reset control … must still work", and the parent spec's prose treats button + Escape + empty-click as one control. They are not. `resetToSeedView` has exactly **one** caller — `GraphControls.tsx:221-230` `onResetToSeed` → `KnowledgeGraphView.tsx:441` → `resetToSeedRef` → `SigmaGraphCanvas.tsx:273-277`. Escape (`useFocusCamera.ts:131-140` → `clearFocus` → `cameraRef.resetView()`) and empty-canvas click (`SigmaGraphCanvas.tsx:435-442` → `clearAllDimming` + `clearFocus`) are camera/dimming paths. Verifying this story against "all three restore the full visible extent" would test the wrong code path.

**Why the `(+N)` badge stays.** It reads `hiddenNeighborCount`, written by `updateHiddenNeighborCounts` on every seed population — not by expansion. Today it is nested behind two always-false guards; removing them makes it fire on exactly the same inputs. Whether the badge should exist at all now that clicking cannot reveal those neighbours is a product decision already ledgered, and this workflow must not make it unattended.

**Explicitly NOT taken here — the orphan set.** Fourteen symbols lost their last production caller in 61-6a-i/ii and are now reachable only from their own tests: all of `components/RelationshipGraph/graphFilters.ts` (304 lines + a 578-line test suite), plus `networkNodeToGraphNode`, `networkEdgeToGraphEdge`, `computeInitialPosition`, `bfsReachableFromSeeds`, `spreadHorizontally`, `runHubSpokeLayout`, `LAYERED_Y_BANDS`/`LAYERED_X_GAP`/`LAYERED_GRAPH_HEIGHT` in `helpers.ts`, and `makeModeNeighborFilter` in `seedEdges.ts`. Deleting them is ~1,420 lines across 7 files — a second, independently shippable goal with its own risk profile, and none of it is _vestigial expansion state_, which is what this contract scopes. Taking it here would triple a story that is already `oversized` and defeat the point of the a-i/ii/iii micro-split. **Two findings must reach the ledger** (they are new, and they are load-bearing for whoever takes this next): (1) 61-6d claims only `removeInsignificantHubs` and `removeOrphanedNodes`, so 12 of the 14 are unclaimed by any sibling and survive the epic; (2) 61-6d carries a `Never: do not delete applyGraphFilters` boundary that was true at its baseline and is **false at HEAD** — executed literally it leaves `graphFilters.ts` half-gutted. A `61-6f` is needed, or 61-6d must be amended before it runs.

**Also not taken:** `resetToSeedView`'s `if (!attrs.isSeed) → hidden = true` branch (`:675-676`) is arguably unreachable in production (the graph is built exclusively from seed nodes), but it is _not_ expansion state, and the reset test rewritten by 61-6a-ii proves it by adding a non-seed node directly to the graph. Removing it would delete that test's proof mechanism. Out of scope.

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0. ⚠️ `tsconfig` **excludes test files**, so this does not validate any test-file edit; the vitest runs below are the only gate for those.
- `npm run lint` -- expected: exit 0 at `--max-warnings=0`; no new entry in either suppression file.
- `npx vitest run src/renderer/src/hooks/domain/__tests__ tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` -- expected: **`6 failed | 105 passed (111)`**. ⚠️ **Planning-time arithmetic error, corrected during implementation:** this originally read `107 passed`, derived as "106 baseline + 1 new test" — but the same spec orders the `collectExpandedNodeIds` describe deleted, and that describe holds **2** tests. The correct arithmetic is `106 − 2 + 1 = 105`, and the total drops `112 → 111`. Verified empirically by stash round-trip: baseline at `18f2ddfe1` is `6 failed | 106 passed (112)`. No test was lost beyond the 2 deliberately deleted. The 6 failures are **pre-existing and must not be "fixed" here**: `min-connections filter` ×4 (`:250`, `:280`, `:303`, `:328`) and `mode switch (Story 61.2)` ×2 (`:386`, `:443`), all `expected true to be false` on a `hidden` attribute. They assert pre-Story-61.5 min-connections semantics that `getDeclutterPolicy` superseded, are already ledgered, and need their own story. Baseline at `18f2ddfe1` is `6 failed | 106 passed`. Do **not** pass `--coverage` on the renderer suite (v8 instrumentation flakes `userEvent`/`waitFor` here).
- `npx vitest run tests/unit/hooks src/renderer/src/hooks/domain/__tests__/useGraphSeed.test.ts` -- expected: no new failures vs. baseline (catches the `SigmaNodeAttributes` fixture edits).
- `grep -rnE '\b(expandedNodeIds|isNodeLoading|collectExpandedNodeIds|loadingNeighbors|remainingNeighborCount)\b' src/ tests/` -- expected: zero hits.
- `grep -rn 'expandNode\|getStrandedHiddenNodes' tests/` -- expected: zero hits.
- `npx tsc --noEmit -p tsconfig.json` is insufficient for the e2e edits; run `npx playwright test --list tests/e2e/graph-interactions.spec.ts tests/e2e/graph-visual-e2e.electron.spec.ts` -- expected: specs enumerate without a collection error (the visual spec is `PF_E2E_GRAPH_VISUAL=1`-gated and is not executed in CI).

**Manual checks (if no CLI):**

- The `(+N)` badge still renders on a seed with hidden neighbours (inspect the `nodeReducer` label branch after the edit — the `hiddenCount > 0` arm must be intact and now unguarded).

## Auto Run Result

Status: done

**Implemented change.** Removed the expansion state that 61-6a-i/ii stranded, and gave the two silent deletions ("a node click does not fetch", "a node click does not expand") their first explicit regression test. Net −68 / +48 lines across 13 files. The spec's one open decision — whether `resetToSeedView` still earns its keep — resolved to **keep**: `focusOps.resetView` is camera-only (it frames what is already visible), while `resetToSeedView` _changes_ what is visible (un-hides seeds, re-applies the declutter policy, re-runs ForceAtlas2, refreshes the position cache, recomputes communities/bridges/degree sizing, resyncs the mirror). They are already bound to two different toolbar buttons. Only its 3-line `expanded` branch was cut.

**Files changed.**

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` — deleted `isNodeLoading`, the `expandedNodeIds` mirror field + its three writes, the `collectExpandedNodeIds` import, the `expanded`/`loadingNeighbors`/`remainingNeighborCount` seed initializers, and `resetToSeedView`'s `expanded` branch; corrected the file header and two comments.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.helpers.ts` — deleted `collectExpandedNodeIds` (orphaned by the import removal above).
- `src/renderer/src/hooks/domain/useGraphSeed.ts` / `useFocusedNetworkSeed.ts` — dropped the two attributes from the `SigmaNodeAttributes` interface and both seed producers.
- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` — collapsed the `nodeReducer` badge chain to `if (hiddenCount > 0)`; the `(+N)` badge survives untouched. Four stale comments corrected.
- `src/renderer/src/hooks/domain/graphDeclutterPolicy.ts` — stale comment (review patch).
- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — **new** no-`kg:relation:network` regression test with four vacuity guards; 9 fixtures and 2 assertions dropped.
- `useExpandCollapseGraph.test.ts` / `.helpers.test.ts` / `useGraphSeed.test.ts` / `tests/unit/hooks/useGraphDeclutterDisclosure.test.ts` — fixtures and assertions for removed state.
- `tests/e2e/pages/GraphModePage.ts` — deleted `expandNode()` and `getStrandedHiddenNodes()`; `doubleClickNode`'s JSDoc corrected.
- `tests/e2e/graph-visual-e2e.electron.spec.ts` — blind coordinate `dblclick` replaced with a deterministic focus click + chip assertion; screenshot renamed.
- `eslint-suppressions.json` — one entry retired (review patch).

**Review findings.** 2 adversarial reviewers, deduplicated. 0 intent_gap, 0 bad_spec (no loopback), 5 patches applied, 4 deferred, 6 rejected. All three `high`-severity findings were factually wrong and were overturned by direct verification — see the Review Triage Log; the short version is that `centerEntityId` has three live non-null writers, so the new test is falsifiable and `useFocusedNetworkSeed` is live.

**Verification.**

- `npm run typecheck` — exit 0. (Does **not** cover test files; tsconfig excludes them.)
- `npm run lint` — exit 0 at `--max-warnings=0`; one now-stale suppression retired, none added.
- `npx vitest run src/renderer/src/hooks/domain/__tests__ tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — `6 failed | 105 passed (111)`. The 6 are the pre-existing, already-ledgered `min-connections filter` ×4 / `mode switch` ×2 failures, confirmed byte-identical by an independent stash round-trip during review. Baseline was `6 failed | 106 passed (112)`; the delta is `−2` (the deliberately deleted `collectExpandedNodeIds` describe) `+1` (the new test). The new test passes.
- `npx vitest run tests/unit/hooks src/renderer/src/hooks/domain/__tests__/useGraphSeed.test.ts` — 87 files, `1564 passed | 1 todo`, zero failures.
- `grep -rnE '\b(expandedNodeIds|isNodeLoading|collectExpandedNodeIds|loadingNeighbors|remainingNeighborCount)\b' src/ tests/` — zero hits. `grep -rn "'expanded'" src/renderer/src/hooks/domain src/renderer/src/components/RelationshipGraph` — zero hits. `grep -rn 'expandNode\|getStrandedHiddenNodes' tests/` — zero hits.
- `npx playwright test --list …` — 22 tests in 2 files, no collection error.

**Residual risks.**

- The 6 red tests stay red. Any "graph suites are green" claim for 61-6b…e needs the same qualifier.
- **The orphan set is now this epic's largest open risk** and is ledgered in full: 14 symbols (including all of `graphFilters.ts`) have no production caller and are unclaimed by every remaining sibling except 61-6d, which claims 2 — and 61-6d carries a `Never: do not delete applyGraphFilters` boundary that was true at its baseline and is **false at HEAD**. Run literally, 61-6d leaves a half-gutted dead module behind. A `61-6f` is needed, or 61-6d must be amended before it runs.
- `doubleClickNode`'s screen-position race got strictly worse (a guaranteed camera animation replaced a maybe-fetch); documented in its JSDoc and ledgered, but not fixed.
- The retargeted visual e2e test is opt-in (`PF_E2E_GRAPH_VISUAL=1`), `@visual @slow`, and excluded from CI, so its hardening was verified by `--list` and code inspection, not by execution.
