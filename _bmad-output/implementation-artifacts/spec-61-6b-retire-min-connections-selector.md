---
title: 'Story 61.6b — Retire the min-connections selector'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '027fde54c' # sequential split of 61.6 — runs AFTER 61-6a (61-6a-iii merged at eae64e791)
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'b of a→b→c→d→e'
status: 'done'
final_revision: '214ca670d' # follow-up review pass; original implementation at 1f1d16817
review_loop_iteration: 0
followup_review_recommended: false
context: ['{project-root}/_bmad-output/project-context.md']
warnings: ['split-from-oversized-parent', 'depends-on-61-6a', 'oversized']
---

<intent-contract>

## Intent

**Problem:** The min-connections selector is inert (Story 61.5 replaced the one-threshold gate with a per-mode declutter policy) yet still forces a full ForceAtlas2 relayout and camera reset when changed, and still encodes a value into the position-cache key. It also carries a dead `<50 seeds → 0` bypass in `SigmaGraphCanvas`.

**Approach:** Delete the selector, the store field, the relayout side effect, and the cache-key parameter outright. Runs **after 61.6a** because both touch `useExpandCollapseGraph.ts`; sequencing them avoids gutting the same file twice in parallel.

## Boundaries & Constraints

**Always:**

- Dropping `computeSeedSignature`'s third parameter **changes the cache-key format** — assert an old-format key is treated as a **miss**, not a parse error.
- The store field `minSeedConnections` has no other reader — confirmed. `graphFilters.ts` uses a _local parameter_ named `minConnections` belonging to `removeInsignificantHubs` (deleted in 61.6d), not the store. The only remaining mentions after this story are two doc comments (`graphDeclutterPolicy.ts:6`, `useExpandCollapseGraph.helpers.ts:284`) describing the superseded scalar — update their wording; they are not code paths.
- Every deletion is a deletion. No shims.

**Never:**

- Do not touch the expand/collapse machinery (done in 61.6a) or the `allRelationships` view-mode card (that is 61.6e).
- Do not change layout tuning beyond removing the relayout the selector triggered.

## I/O & Edge-Case Matrix

| Scenario                          | Input / State                                                 | Expected Output / Behavior                  | Error Handling                           |
| --------------------------------- | ------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------- |
| First load after signature change | Position cache keyed on the old `computeSeedSignature` format | One cache miss, then a normal layout+freeze | Must not throw on an unparseable old key |
| Sidebar after this story          | User inspects sidebar controls                                | No min-connections selector present         | —                                        |

</intent-contract>

## Code Map

Line numbers verified at `027fde54c`. Apply deletions **bottom-up within each file**.

**Two contract corrections, resolved up front** (see Design Notes for evidence):

1. The contract says the only survivors are two doc comments. **False at HEAD.** There are also 7 i18n keys × 2 locales, three further prose sites (`useExpandCollapseGraph.helpers.ts:289-291` and `:510`, `useExpandCollapseGraph.seedEdges.ts:218`), and two in `positionCache.ts` (`:68`, `:139`). All are listed below.
2. The contract's Tests slice omits `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts`, `src/renderer/src/stores/__tests__/uiStore.viewMode.test.ts`, `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` and `tests/e2e/pages/GraphModePage.ts` — all four are live `minSeedConnections` callers and the AC's own grep would stay red without them.

**Group A — the control**

- `src/renderer/src/components/sidebar/GraphSidebar.tsx` -- delete `MIN_CONNECTION_OPTIONS` (`:18`), the `MinConnectionsSelector` doc + component (`:147-186`), its mount (`:283-287`), the store-action read (`:243-245`), and `minSeedConnections` from the destructure at `:248`. `CollapsedGraphSidebar` never rendered it — untouched.
- `src/renderer/src/i18n/locales/en.json` + `fr.json` -- delete `graphMode.sidebar.minConnectionsLabel`, `.minConn{0,1,2}Label`, `.minConn{0,1,2}Desc` (`:3147-3153` in **both**). ⚠️ `:3146` (`degree3Label`) becomes the last entry — fix its trailing comma or the JSON is invalid.

**Group B — the store**

- `src/renderer/src/stores/ui/types.ts` -- `minSeedConnections: number` (`:42`), `setMinSeedConnections` (`:102`).
- `src/renderer/src/stores/ui/graphSlice.ts` -- `minSeedConnections: 2` from `initialGraphMode` (`:26`), the setter (`:40-47`, incl. the `'setMinSeedConnections'` devtools label at `:46`). No persistence to unwind: the ui store has no `persist` middleware and this field never reached `settingsClient`/localStorage.

**Group C — the canvas**

- `src/renderer/src/components/RelationshipGraph/SigmaGraphCanvas.tsx` -- delete the comment + store read + `<50 seeds → 0` bypass (`:233-239`) and the `minSeedConnections` prop at `:245`; correct the stale comment at `:773` ("or minConnections change").

**Group D — the hook** (`useExpandCollapseGraph.ts`)

- Option surface: doc + `minSeedConnections?: number` (`:131-132`), destructure default (`:166`), `DEFAULT_MIN_SEED_CONNECTIONS` doc + const (`:45-48`).
- `seedSignatureFor` (`:373-379`) -- drop the `threshold` parameter; it becomes `() => string | null`.
- `prevMinSeedConnectionsRef` doc + ref (`:380-383`) and its read/write (`:565-567`).
- The relayout branch (`:581-600`) **in full**, including the `refreshCachedPositions` call it guards.
- **`skipReapplyLayoutRef` in full** -- doc + declaration (`:357-359`), the write at `:483` (and the two-line comment `:481-482` justifying it), and the read + reset at `:556-557`. Its sole reader is the deleted branch; leaving it is a write-only orphan. Also delete the now-false comment block `:549-555`.
- Third argument at `:500-504`; `seedSignatureFor(minSeedConnections)` → `seedSignatureFor()` at `:692`.
- Dep arrays: `minSeedConnections` + `seedSignatureFor` from `:608-616`; `minSeedConnections` from `:702-708`.
- Stale prose naming the removed threshold: `:114`, `:364-368`, `:401`, `:490-495`, `:527-529` (the eslint-disable at `:530` stays — the `seedNodes` half of that NOTE is still true), `:532-536` section header, `:559-564`, `:601-607`.

**Group E — the cache key** (`useExpandCollapseGraph.positionCache.ts`)

- `computeSeedSignature` (`:76-97`) -- drop `minConnections = 0`, `safeMinConnections` (`:93-95`), and the `:m${…}` segment from the template at `:96`. New key shape: `n<count>:e<edges>:<xor36>:<sum36>`. Update the doc (`:63-75`, esp. `:68`, `:71-74`) and `refreshCachedPositions`' doc (`:139`).

**Group F — remaining prose**

- `src/renderer/src/hooks/domain/graphDeclutterPolicy.ts:5-8`, `useExpandCollapseGraph.helpers.ts:282-284` + `:289-291` + `:510`, `useExpandCollapseGraph.seedEdges.ts:218`. Reword to name the policy, not the scalar. **Do not rename `applyMinConnectionsFilter`** — a rename is 61.6c/d territory and would balloon this diff.

**Tests**

- `tests/unit/hooks/useExpandCollapseGraph.positionCache.test.ts` -- DELETE `describe('computeSeedSignature — min-connections threshold')` (`:243-261`, 3 tests). ADD one test in the surviving `describe('computeSeedSignature')` (`:32-69`): write an entry under a hand-written old-format key (`'n2:e3:m0:…'`), read with the new-format signature, assert `null` and no throw. The arity-2 calls at `:78/:93/:107/:115/:194` already match the new signature — leave them.
- `src/renderer/src/components/sidebar/__tests__/GraphSidebar.test.tsx` -- delete the 4 assertions at `:299-322` and `:353-359`; delete `describe('min-connections selector interactions')` **whole** (`:450-483`, incl. its `// 4.` banner) — removing its 4 tests would leave it empty; delete the fixture fields `:51`, `:175`, the `setMinSeedConnections` mock entry `:61` and its `mockSetMinSeedConnections` declaration.
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` -- DELETE `describe('min-connections filter')` **whole** (`:228-346`, 4 tests, all currently red). ADD one replacement in its place: seeds `[Contact c1, Contact c3, Company co1]` + a `c1—co1 works_at` edge; assert `c3` hidden and `c1`/`co1` visible **both before and after** `resetToSeedView()`. **Do not touch `describe('… mode switch (Story 61.2)')`** — its 2 reds (`:350`, `:418`) are Tag-hub `hubMinContacts` fallout with no `minSeedConnections` surface.
- `src/renderer/src/stores/__tests__/uiStore.viewMode.test.ts` -- delete `describe('setMinSeedConnections')` (`:393-404`) and its `:389-391` banner; the describe would otherwise be empty.
- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` -- drop `minSeedConnections: 0` from the uiStore mock (`:154`) and from the hook call (`:1066`).

**e2e**

- `tests/e2e/graph-mode-aware-layout.spec.ts` -- in `navigateToGraphMode()` (`:85-107`), delete the **unguarded** click at `:105` and the `:95-104` comments that justify it; keep `waitForSeedNodes` (`:102`) + `waitForStableLayout` (`:106`). Gates all 6 tests via the `beforeEach` at `:236`.
- `tests/e2e/pages/GraphModePage.ts` -- delete the **unguarded** click + comment at `:123-124` inside `enter()`. Sole caller `graph-interactions.spec.ts:182`.
- `tests/e2e/graph-visual-e2e.electron.spec.ts` -- delete the guarded block `:532-537` in `switchToGraphMode()`, fix its JSDoc (`:519-522`), and correct the stale header reference at `:34`.

**Ledger**

- `_bmad-output/implementation-artifacts/deferred-work.md` -- mark the entry at `:254` RESOLVED by this story, and amend `:316` from "6 remaining reds" to 2 (`:350`, `:418`), naming their new cause.

## Tasks & Acceptance

**Execution:**

- [x] `GraphSidebar.tsx` + `en.json`/`fr.json` -- delete the selector, its options const, its mount, its store reads and all 7 i18n keys in both locales -- the control and its strings die together; a leftover key is an unreferenced translation and a leftover comma is invalid JSON.
- [x] `stores/ui/types.ts` + `graphSlice.ts` -- remove the field, the initial value and the setter -- one atomic cut; a partial removal fails typecheck at the slice.
- [x] `SigmaGraphCanvas.tsx` -- delete the store read, the `<50 seeds → 0` bypass and the prop -- the bypass is dead because the value no longer reaches any visibility decision.
- [x] `useExpandCollapseGraph.ts` -- drop the prop, `DEFAULT_MIN_SEED_CONNECTIONS`, `prevMinSeedConnectionsRef`, the relayout branch, **`skipReapplyLayoutRef` entirely**, `seedSignatureFor`'s parameter and the dep-array entries; reword the stale prose -- one atomic removal, and the ref is a write-only orphan the moment its only reader goes.
- [x] `useExpandCollapseGraph.positionCache.ts` -- drop the third parameter and the `:m<n>` key segment -- the signature is an opaque `Map`-entry key, so the format change is safe by construction.
- [x] `graphDeclutterPolicy.ts`, `useExpandCollapseGraph.helpers.ts`, `.seedEdges.ts` -- reword the five prose sites naming the superseded scalar -- a symbol search misses them; they misinform the next reader.
- [x] `positionCache.test.ts` -- delete the arity-3 describe, add the old-format-key-is-a-miss test -- this is the I/O matrix's first row.
- [x] `GraphSidebar.test.tsx`, `uiStore.viewMode.test.ts`, `KnowledgeGraphView.sigma.test.tsx` -- delete the selector assertions, both now-empty describes and the fixture/mock fields -- they assert removed state.
- [x] `__tests__/useExpandCollapseGraph.test.ts` -- delete `describe('min-connections filter')`, add the `resetToSeedView` declutter-reapply replacement -- the 4 tests are unwritable once the prop is gone, but `resetToSeedView`'s policy re-apply is live and otherwise uncovered.
- [x] `graph-mode-aware-layout.spec.ts`, `pages/GraphModePage.ts`, `graph-visual-e2e.electron.spec.ts` -- remove the three testid clicks -- two are unguarded and would hard-fail 7 tests.
- [x] `deferred-work.md` -- resolve `:254`, correct the red-test count at `:316` -- otherwise the next sweep re-verifies a stale claim.

**Acceptance Criteria:**

- Given `grep -rnE 'minSeedConnections|MinSeedConnections|MinConnectionsSelector|MIN_CONNECTION_OPTIONS|DEFAULT_MIN_SEED_CONNECTIONS|skipReapplyLayoutRef|prevMinSeedConnectionsRef' src/ tests/`, when the change is complete, then zero hits. (No `\b` anchors: the leading-boundary form misses the embedded `mockSetMinSeedConnections` in `GraphSidebar.test.tsx`.)
- Given `grep -rn 'minconn' src/ tests/`, when the change is complete, then zero hits — this lowercase form is what catches the template-literal testid `` `graph-sidebar-minconn-${min}` `` and React key `` `minconn-${min}` ``, which no exact-string search for `graph-sidebar-minconn-0` finds. It is deliberately case-sensitive so it does **not** match `removeInsignificantHubs`' surviving local `minConnections` in `graphFilters.ts` (61.6d's).
- Given `grep -rn 'minConn' src/renderer/src/i18n`, when the change is complete, then zero hits in either locale.
- Given the expanded graph sidebar, when the user inspects it, then no min-connections control renders, and the zoom in/out/reset controls still work.
- Given `computeSeedSignature`, when called with any arguments, then it accepts exactly two parameters and its output contains no `:m` segment.
- Given the re-apply effect, when seed edges load or the mode toggles, then it still un-hides seeds, re-applies the declutter policy, re-applies degree sizing and syncs the mirror — it must **not** become dead or lose `layoutVersion` bumping.
- Given `npm run typecheck` and `npm run lint`, when both run, then both are clean at zero warnings with no new suppression entry in either suppression file.
- Given `npm run check:components`, when it runs, then `useExpandCollapseGraph.ts`'s `FILE_SIZE` number is **strictly below** its `435/500` baseline and no new entry appears for any touched file. (Its `FUNCTION_SIZE: 555/100` violation is pre-existing and **not** in scope; the command already exits non-zero on unrelated repo-wide offenders.)

## Spec Change Log

### 2026-07-31 — Planning pass (step-02), against baseline `027fde54c`

Triggered by re-locating every line number after 61.6a. The `<intent-contract>` is preserved verbatim; two of its factual claims were falsified by investigation and are corrected in the Code Map rather than in the contract:

1. **"The only remaining mentions … are two doc comments."** Ten further sites exist: 7 i18n keys × 2 locales, `helpers.ts:289-291`/`:510`, `seedEdges.ts:218`, `positionCache.ts:68`/`:139`. Leaving the i18n keys would strand translations in two locales; leaving the prose reproduces the exact misinformation 61-6a-iii patched elsewhere.
2. **Tests slice incomplete.** Four files with live `minSeedConnections` callers were unlisted, two of them **unguarded e2e clicks** that hard-fail 7 tests (`graph-mode-aware-layout.spec.ts:105`, `GraphModePage.ts:124`). The AC's own repo-wide grep could not have passed.

Newly discovered and folded in: `skipReapplyLayoutRef` becomes write-only once the relayout branch dies (`Always: no shims` forces its deletion), and the `describe('min-connections filter')` reds are this story's to delete — see Design Notes.

## Review Triage Log

### 2026-07-31 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 7: (high 0, medium 1, low 6)
- defer: 5: (high 0, medium 3, low 2)
- reject: 5
- addressed_findings:
  - `[medium]` `[patch]` **The e2e slice lost its only barrier between graph-build and assertion.** Both reviewers found this independently. `navigateToGraphMode` ended `waitForSeedNodes` → `waitForStableLayout` with nothing in between; `waitForSeedNodes` only polls `__pfGraph.order > 0`, true the instant the `useMemo` builds the graph, and nothing mutates x/y or `hidden` during the `getGraphEdges` IPC — so `waitForStableLayout` (two identical 150ms samples) can report stable on the pre-fetch snapshot and all 6 tests would assert pre-declutter, pre-ForceAtlas2 coordinates. The deleted min-connections click was an _accidental_ barrier; added an explicit `waitForSeedEdges` in its place. Hardened after a first draft: it accepts a non-zero edge count **or** an `isBridge` stamp, because each signal alone has a hole (a relation-free fixture never grows edges; `markBridges` early-returns without stamping when its `order:size` fingerprint repeats, which a mode toggle can trigger). Classified `patch` rather than `bad_spec` deliberately: the spec did cause it, but the fix is a purely additive 20-line helper with zero coupling to the other 19 files, so a full revert-and-re-derive would risk verified work for no gain.
  - `[low]` `[patch]` `SigmaGraphCanvas.tsx:763` — the replacement comment claimed reset-to-seed bumps `layoutVersion`. It does not: `resetToSeedView` ends in `syncMirror(null)` and `bumpLayout` defaults to `false`. Enumerated the three real bump sites (`:390`, `:465`, `:531`) and named reset-to-seed's absence explicitly, since that absence is a real UX gap (now deferred).
  - `[low]` `[patch]` `useExpandCollapseGraph.ts` section header read "after a seed load **or a mode toggle**", but the `seededModeRef` guard eight lines below returns early on exactly that case. Rewritten to say a genuine toggle does not reach the body, and to record why `isTagsMode` is nonetheless a legitimate dep (the A→B→A round-trip that never re-seeds).
  - `[low]` `[patch]` `seedSignatureBaseRef`'s new doc justified keeping the inputs "so later re-layouts can re-derive the key **without re-walking the graph**" — backwards, re-deriving is strictly more work. Replaced with the real reason: re-deriving always reflects the ref's current contents, so a new graph's positions can't be filed under a previous graph's key.
  - `[low]` `[patch]` `useExpandCollapseGraph.helpers.ts:501` — narrowing the caller list left "Fine for the smaller working sets this is used for (reset-to-seed)" self-contradictory, since `resetToSeedView` is now the _only_ caller and runs it at full-load scale behind a `>25 visible nodes` gate. Docstring corrected to state the hazard; behaviour deliberately unchanged (the intent contract forbids layout-tuning changes) and ledgered instead.
  - `[low]` `[patch]` The added `positionCache` test built its legacy key by string surgery on the _new_ signature, so it would still pass if a `:m` segment were reintroduced — i.e. it never asserted the "no `:m` segment / arity 2" AC it was credited with. Added a direct test (`computeSeedSignature.length === 2`, `not.toMatch(/:m\d/)`, full key-shape regex) alongside it; the legacy-key test keeps its own job (the I/O-matrix miss-not-throw row).
  - `[low]` `[patch]` The ledger edits violated `deferred-work-format.md`: the file is append-only, closure is `status: done <date>` + `resolution:`, and re-observation is `seen-again:` — but both entries had their `summary:` rewritten in place, leaving `:254` self-contradictory (a "RESOLVED" summary above an untouched `evidence:` block asserting the code "still writes"/"still feeds"). Restored both entries' original `summary:`/`evidence:` verbatim and re-expressed the updates as the sanctioned trailing fields.

**Rejected (5).** (1) "The branch ships a permanently-red unit file" — pre-existing, explicitly out of scope, already ledgered, and this story took it from 6 reds to 2. (2) Mid-sentence line breaks in three re-wrapped block comments — cosmetic, and Prettier reports the whole diff clean. (3) "AC 'zoom controls still work' guards nothing" — correct as an observation (they live in `GraphControls.tsx` behind `cameraRef`, a different tree) but it identifies no code defect and the diff touches neither. (4) The claim that the legacy-key test is worthless — it does assert the I/O-matrix row; only the additive half of that finding was taken. (5) A speculative `seedSignatureBaseRef` staleness window where `resetToSeedView` fires between a new graph mounting and `populateSeedEdges` refreshing the ref — unverified, pre-existing structure, and not reachable through any traced call path.

### 2026-07-31 — Review pass (follow-up)

- intent_gap: 0
- bad_spec: 0
- patch: 5: (high 0, medium 1, low 4)
- defer: 1: (high 0, medium 1, low 0)
- reject: 12
- addressed_findings:
  - `[medium]` `[patch]` **The barrier the previous pass added did not actually gate on layout completion — and the "hardening" that pass applied is what broke it.** `waitForSeedEdges` accepted `g.size > 0` **or** an `isBridge` stamp. In a short-circuit `||` that is not two signals, it is the weaker one: `g.size` goes non-zero the moment `mergeSeedEdges` returns (`useExpandCollapseGraph.ts:433`), a full layout pass before `markBridges` runs inside `finishSeedPopulation` — the `onSettled` callback of `layoutOrRestoreSeedPositions` (`:453`). So for any fixture with relations the edge-count branch always decided, and the new barrier proved exactly what the old `waitForSeedNodes` already proved, one step later. Both reviewers found this independently. Rewritten to poll `isBridge` alone, and to require **every** node stamped (`stamped === g.order`) rather than any. Found and fixed only because this story was flagged for follow-up review — the previous pass's own verification could not catch it (Electron Playwright does not run in this environment, so the helper was validated by `--list` and by reading `markBridges`, neither of which exercises the short-circuit).
  - `[low]` `[patch]` The same helper's docstring justified the two-signal design with a hole in `isBridge` that does not exist: "`markBridges` early-returns without stamping when its `order:size` fingerprint repeats — which a mode toggle back to an identical graph can do." It cannot. The fingerprint is `` `${_bridgeGeneration}:${graph.order}:${graph.size}` `` (`helpers.ts:677`) and `resetBridgeFingerprint()` — which increments `_bridgeGeneration` (`:667`) — runs inside the graph `useMemo` (`useExpandCollapseGraph.ts:167`), so it cannot repeat across graph instances. The other stated hole (a relation-free fixture never grows edges) is real but is an argument **for** `isBridge` as the sole signal, not for keeping the edge count. Docstring rewritten to state why the edge count is deliberately rejected, and to disambiguate this module-local helper from `GraphModePage.waitForSeedEdges(nodeId)`, which polls the same marker on one named node.
  - `[low]` `[patch]` `tests/e2e/pages/GraphModePage.ts:5` — the class docstring still advertised the page object as encapsulating "the graph sidebar (view mode **and min connections**)". The previous pass updated `enter()`'s docstring 110 lines below but not the class header, so the file still promised an API this story deleted.
  - `[low]` `[patch]` The replacement declutter test passed no `viewMode`, so its entire meaning rested on `resolveGraphNodeMode`'s legacy fallback (`useExpandCollapseGraph.ts:67-69`) landing on `'workRelationships'` — while its comment asserted "Company mode (the default)" as if stated. Flip that fallback and the test silently asserts Company-mode expectations under Tag mode's `hubMinContacts: 2` rule. Now passes `viewMode: 'workRelationships'` explicitly.
  - `[low]` `[patch]` `useExpandCollapseGraph.ts:540` — the surviving dep-array comment ("isTagsMode is included so this re-fires on mode switch (stale hidden state is cleared above)") contradicted the header comment the previous pass had just rewritten eight lines above, which correctly says a genuine mode toggle returns early at the `seededModeRef` guard. Re-pointed at the A→B→A round-trip, and made explicit that this effect's own un-hide loop is the only thing clearing stale hidden state (the mode-switch cleanup effect deliberately does not).

**Deferred (1).** `tests/e2e/**` is checked by neither gate: ESLint ignores it (confirmed — `npx eslint tests/e2e/graph-mode-aware-layout.spec.ts` reports "File ignored because of a matching ignore pattern") and `npm run typecheck` excludes tests. The medium patch above lived in exactly that blind spot.

**Rejected (12).** Four are already in the ledger from the previous pass and are not re-appended: the dead `degrees` twin + its 7×2 orphaned i18n keys (`deferred-work.md:361`), `runForceLayoutOnVisibleNodes` running synchronously at full-load scale (`:365`), reset-to-seed never reframing the camera (`:369`), and the `applyMinConnectionsFilter` misnomer (`:377`). A fifth — "the branch ships 2 red unit tests" — is ledgered at `:317-319`, already carrying a `seen-again` line from this story. The rest: (6) **`GraphModePage.enter()` lost its click without a replacement barrier** — traced and rejected on the evidence. Every test in `graph-interactions.spec.ts` calls its own barrier immediately after `selectViewMode`, and the stale-read failure mode requires the _initial_ graph to already be settled — which the deleted click made **more** likely, not less. Removing it reduces that risk. (7) `graph-visual-e2e` losing up to 5s of settle: true, but the lost wait was an accidental side effect of probing for an absent element with a 5s timeout, the spec retains an explicit `waitForTimeout(5_000)`, and it is `PF_E2E_GRAPH_VISUAL`-gated out of CI — restoring accidental sleep is not an improvement. (8) "No test guards against re-adding a min-connections control to `GraphSidebar`" — a negative render assertion for a component that no longer imports `Button` is low-value churn; the AC greps cover reintroduction. (9) The legacy-`:m<n>`-key test defends an unreachable migration (the cache is a per-mount `useRef` `Map`, never persisted) — true, but the `<intent-contract>` mandates that assertion verbatim, so removing it is out of bounds for a review patch. (10) `computeSeedSignature.length === 2` is a weak proxy (`Function.length` stops at the first defaulted param) — correct, but it costs nothing and the adjacent `not.toMatch(/:m\d/)` does the real work. (11) Signature-collision risk from the shortened key — the removed `:m` segment never discriminated between different node sets, so the change does not affect it. (12) Threading a graph-identity token through all three e2e barriers — speculative hardening with no traced failure path.

## Design Notes

**The selector has been a no-op since 61.5 — this is a cost-removal, not a behaviour change.** `applyMinConnectionsFilter` (`helpers.ts:302`) kept its name but lost its threshold parameter; the stored value reaches **no** visibility decision. Its only two live effects are the `:m<n>` cache-key segment and the `minConnectionsChanged` trigger for a synchronous ForceAtlas2 pass. All three options (0/1/2) render an identical node set. Consequences: the store's initial `2` vs the hook's `DEFAULT_MIN_SEED_CONNECTIONS = 0` inconsistency is harmless and dies with both; and the e2e `minconn-0` clicks were only ever buying determinism they no longer provide, so dropping them removes no coverage.

**Why the old-format-key AC is satisfiable but narrow.** `GraphPositionCache` is a `Map<GraphNodeMode, {signature, positions}>` (`positionCache.ts:43`), the signature is **never parsed** anywhere (verified: only `===`/`!==` and a truthiness check), and the cache lives in a `useRef` — in-memory, per-hook-instance, never serialized. So a format change cannot produce a cross-session stale key in production, and "must not throw on an unparseable old key" is true by construction. The added test asserts the property at the unit level rather than simulating an impossible session.

**Why the 4 red `min-connections filter` tests are deleted, not rewritten.** All four pass `minSeedConnections` as a hook option and assert the deleted semantic ("tunable integer threshold over seed↔seed degree, counting any relation type"). The policy asks no such question, so there is no input that makes them true or false — they are unwritable, not merely failing. Rewriting them against the policy produces a verbatim duplicate of `tests/unit/hooks/useExpandCollapseGraph.helpers.test.ts:137-186`. Coverage lost is **zero**: the policy is exhaustively covered by that suite (9 tests), `graphDeclutterPolicy.test.ts` (21) and `useGraphDeclutterDisclosure.test.ts` (20). The **one** exception is the unique half of `:306` — that `resetToSeedView` re-runs `runDeclutterPolicy` (`useExpandCollapseGraph.ts:674`), covered nowhere else — hence the single replacement test.

**Why the 2 mode-switch reds stay red.** `:350` and `:418` never pass `minSeedConnections`. They fail on Tag mode's `hubMinContacts: 2` rule pruning a hub with 0 and 1 distinct contacts respectively. Different cause, no surface in this diff, still owned by `deferred-work.md:316`.

**The re-apply effect survives.** After the relayout branch goes it still un-hides seeds, runs the declutter policy, re-applies degree sizing (tag-hub radii count only visible contacts) and calls `syncMirror(undefined, undefined, true)` — the `layoutVersion` bump. `isTagsMode` stays in the deps: it is a deliberate re-fire trigger for an A→B→A round trip, not a stale entry.

## Verification

**Commands:**

- `npm run typecheck` -- expected: exit 0. ⚠️ `tsconfig` **excludes test files**, so this validates no test edit; the vitest runs below are the only gate for those.
- `npm run lint` -- expected: exit 0 at `--max-warnings=0`; no new entry in `eslint-suppressions.json` or `eslint-suppressions.complexity.json`. Neither file has an entry for `useExpandCollapseGraph.ts` or `GraphSidebar.tsx` today, so none should need retiring — if lint reports a now-stale suppression, retire that single entry **by hand** (do **not** run `lint:prune`; it sweeps unrelated files).
- `npx vitest run tests/unit/hooks/useExpandCollapseGraph.positionCache.test.ts src/renderer/src/components/sidebar/__tests__/GraphSidebar.test.tsx src/renderer/src/stores/__tests__/uiStore.viewMode.test.ts` -- baseline `136 passed (136)`; expected **`124 passed (124)`** (−3 +1 positionCache, −8 GraphSidebar, −2 uiStore).
- `npx vitest run src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` -- baseline `6 failed | 12 passed (18)`; expected **`2 failed | 13 passed (15)`**. The 2 surviving reds must be exactly `:350` and `:418`; the test at `:391` must still pass. Any third failure is a regression from this diff.
- `npx vitest run tests/unit/hooks tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx src/renderer/src/hooks/domain/__tests__` -- expected: no failure beyond the 2 above. Do **not** pass `--coverage` on the renderer suite (v8 instrumentation flakes `userEvent`/`waitFor`).
- `npx playwright test --list tests/e2e/graph-mode-aware-layout.spec.ts tests/e2e/graph-interactions.spec.ts tests/e2e/graph-visual-e2e.electron.spec.ts` -- expected: all specs enumerate with no collection error (`tsc` does not cover e2e).
- `node -e "JSON.parse(require('fs').readFileSync('src/renderer/src/i18n/locales/en.json'));JSON.parse(require('fs').readFileSync('src/renderer/src/i18n/locales/fr.json'))"` -- expected: exit 0 (catches the `:3146` trailing-comma trap).
- `npm run check:components 2>&1 | grep -A1 'useExpandCollapseGraph.ts'` -- expected: `FILE_SIZE` strictly below `435/500`; `FUNCTION_SIZE: 555/100` may persist (pre-existing, out of scope).
- The AC greps, verbatim.

**Manual checks (if no CLI):**

- The re-apply effect at `useExpandCollapseGraph.ts` still ends in `applyDegreeSizing(graph)` + `syncMirror(undefined, undefined, true)` — if either is gone, `layoutVersion` stops bumping and the focus queue never drains.

## Auto Run Result

Status: done

**What this run was.** A follow-up review pass over an already-complete story (`status: done`, `followup_review_recommended: true`). No implementation loopback: 0 intent_gap, 0 bad_spec. The code under review is unchanged from `1f1d16817` except for the five patches below.

**Implemented change (unchanged from the original run).** Retired the min-connections selector end to end — selector component, store field + setter, the ForceAtlas2 relayout it triggered, the `:m<n>` cache-key segment, the dead `<50 seeds → 0` bypass, and 7 i18n keys × 2 locales. The control had been a **visibility no-op since Story 61.5**, so this is a cost-removal, not a behaviour change. Net −287 lines across 19 code files.

**The finding that justified the follow-up.** The previous pass's headline fix was itself defective, and its own "hardening" is what broke it. `waitForSeedEdges` gated on `g.size > 0` **or** an `isBridge` stamp — but in a short-circuit `||` that is not two signals, it is the weaker one. `g.size` goes non-zero at `mergeSeedEdges`, a full layout pass before `markBridges` runs inside `finishSeedPopulation` (the `onSettled` callback of `layoutOrRestoreSeedPositions`), so for any fixture with relations the edge-count branch always decided and the barrier proved nothing the pre-existing `waitForSeedNodes` had not already proved. Its docstring justified the OR with a hole in `isBridge` that does not exist — `resetBridgeFingerprint()` bumps a generation counter inside the graph `useMemo`, so the `order:size` fingerprint cannot repeat across graph instances. Both reviewers found this independently. Now polls `isBridge` alone and requires every node stamped.

**Files changed in this pass (4).**

- `tests/e2e/graph-mode-aware-layout.spec.ts` — the barrier fix above, plus a docstring stating why edge count is deliberately rejected and disambiguating this helper from the page-object method of the same name.
- `tests/e2e/pages/GraphModePage.ts` — class docstring no longer advertises a "min connections" API.
- `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` — the replacement declutter test now passes `viewMode: 'workRelationships'` explicitly instead of depending on `resolveGraphNodeMode`'s legacy fallback.
- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts` — dep-array comment re-pointed at the A→B→A round-trip; it contradicted the header comment eight lines above.

**Review findings.** 2 adversarial reviewers, 23 raw findings, 18 after dedup: **0 intent_gap, 0 bad_spec, 5 patches applied (1 medium, 4 low), 1 deferred, 12 rejected.** Five of the twelve rejects were already in the ledger from the previous pass and were deliberately not re-appended. One reject is worth recording as a _negative_ result: `GraphModePage.enter()` also lost an accidental barrier, but tracing it showed every consumer already calls its own barrier immediately afterwards, and the stale-read failure mode requires the initial graph to be **already settled** — which the deleted click made more likely. Removing it reduces that risk rather than creating one.

**Verification** (all re-run after the patches):

- `npm run typecheck` — exit 0. `npm run lint` — exit 0 at `--max-warnings=0`. `npx prettier --check` on all 4 touched files — clean.
- `npx vitest run` over the 4 target suites — **`2 failed | 138 passed (140)`**, byte-identical to the pre-patch result. The 2 are the pre-existing `mode switch (Story 61.2)` reds ledgered at `deferred-work.md:317-319`; the patched declutter test is green under its now-explicit mode.
- `npx playwright test --list` over the 3 touched specs — 28 tests, no collection error.
- `markBridges` / `resetBridgeFingerprint` call sites read directly to confirm the barrier's new single signal is post-settle and cannot be skipped (`useExpandCollapseGraph.ts:167`, `:453`; `helpers.ts:665-704`).

**Residual risks.**

- **The e2e barrier still has never executed.** Electron Playwright cannot run in this environment. The current version is strictly simpler than the one it replaces (one signal, one branch) and its correctness was established by reading the call graph rather than by running it — but that is the same class of evidence the previous pass had when it shipped the defective version. This is the last unverified change in the story.
- `tests/e2e/**` is linted and typechecked by nothing (newly ledgered). The medium defect above lived in precisely that gap.
- The 2 red unit tests stay red; cause correctly attributed to Tag mode's `hubMinContacts: 2` rule, not to min-connections.
- Four behavioural issues surfaced across both passes remain open in the ledger and unowned by any sibling spec: the dead `degrees` twin, `runForceLayoutOnVisibleNodes` blocking at full-load scale on the reset path, reset-to-seed never reframing the camera, and the `applyMinConnectionsFilter` misnomer.
