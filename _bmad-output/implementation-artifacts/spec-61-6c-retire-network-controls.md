---
title: 'Story 61.6c — Retire classic Network controls + unify the relation-filter producer'
type: 'refactor'
created: '2026-07-30'
baseline_revision: 'a129474da' # re-located after 61-6b merged; original draft cited 3aeb8e112
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'c of a→b→c→d→e'
status: 'done'
final_revision: '4086f1f31'
review_loop_iteration: 0
followup_review_recommended: false # 3 localized low-severity patches (two doc corrections + one test guard, itself mutation-verified); 0 intent_gap, 0 bad_spec, no behaviour change from the review pass
context: ['{project-root}/_bmad-output/project-context.md']
warnings: ['split-from-oversized-parent', 'depends-on-61-6b', 'oversized']
---

<intent-contract>

## Intent

**Problem:** The classic `/network` page still carries a depth selector and relation-type checkboxes — the last surface of the old N-hop, checkbox-filtered graph. The checkboxes are the classic host's producer of `filterByRelationType`; removing them without a replacement leaves classic mode passing `undefined`, i.e. every edge type unfiltered.

**Approach:** Delete the depth and relation controls, and extract the mode→relations derivation (`VIEW_MODE_RELATIONS`, currently inline in `GraphModeCanvas`) into a shared leaf module so **both** hosts derive the relation filter from one source. The new leaf must land in the same change that removes the checkboxes.

## Boundaries & Constraints

**Always:**

- `filterByRelationType` — the prop, the threading, and every consumer — **stays**. Only its _checkbox producer_ dies. `GraphModeCanvas.tsx:28-33` derives it from the active mode; that derivation becomes the single producer for both hosts.
- Classic `/network` keeps rendering the graph and stays routed (reachable via the `/reports` redirect and Dashboard bookmarks even though its nav item is commented out).
- Keep `refreshKey`, `refresh`, `selectedEntityId`, `setSelectedEntityId` in `useNetworkState` — all live.
- The NEW `graphModeRelations.ts` must import `GraphNodeMode` from `useExpandCollapseGraph.positionCache` (its existing home — **do not relocate `GraphNodeMode`**; 11 non-test modules import it from there). A leaf module (not a component export) keeps `pages/` out of a new import cycle.
- Every deletion is a deletion. No shims.

**Never:**

- Do not remove the classic Network page or its `/network` route.
- Do not reintroduce N-hop ego exploration; the degrees drop is deliberate.

## I/O & Edge-Case Matrix

| Scenario                       | Input / State                    | Expected Output / Behavior                                            | Error Handling    |
| ------------------------------ | -------------------------------- | --------------------------------------------------------------------- | ----------------- |
| Node click, classic `/network` | Click a node on the classic host | Dimming + focus camera; relation filter derived from the active mode  | No error expected |
| Mode switch                    | Toggle Company ↔ Tag             | Relation filter re-derived from the new mode for both hosts           | No error expected |
| Network page after this story  | User inspects controls           | No degrees selector or relation-type checkboxes; search still present | —                 |

</intent-contract>

## Code Map

Every line number **verified by reading the file at `a129474da`**. Apply deletions **bottom-up within each file**.

**Four contract claims falsified by investigation** (corrected here, contract preserved verbatim — see Design Notes for evidence):

1. The canvas is at **`src/renderer/src/graph-mode/GraphModeCanvas.tsx`**, not `components/graph-mode/`. The `:28-33` line range is exact.
2. `VIEW_MODE_RELATIONS` is keyed on the store's **legacy 3-value `GraphViewMode`**, not `GraphNodeMode`. Re-keying on `GraphNodeMode` is a deliberate, documented behaviour fix — not a mechanical move.
3. `Network.tsx` has **no access to any mode concept** (no `uiStore`/`GraphViewMode`/`GraphNodeMode` import). The named source is `uiStore.graphMode.graphViewMode` + the pure `normalizeGraphNodeMode()`; the derivation belongs in `NetworkGraphContainer`, the classic host's exact analogue of `GraphModeCanvas`.
4. `tests/setup/i18n-setup.ts` has **no `network` namespace at all** — nothing to delete there for the `network.*` keys. Its one relevant entry is `graphMode.sidebar.degreeLabel` (`:1011`).

**Group A — the shared producer (MUST land before Group B)**

- `src/renderer/src/hooks/domain/graphModeRelations.ts` -- **NEW leaf.** Export `relationsForMode(mode: GraphNodeMode): string[]`, backed by an **exhaustive `Record<GraphNodeMode, string[]>`** (not `Partial`) whose values are module-level arrays returned **by reference** (referential stability is load-bearing — see Design Notes). Type-only import of `GraphNodeMode` from `./useExpandCollapseGraph.positionCache` (`:28`). **Do NOT re-export from `hooks/domain/index.ts`** — that barrel already sits in two pre-existing madge cycles; both hosts import the leaf path directly.
- `src/renderer/src/graph-mode/GraphModeCanvas.tsx` -- delete `VIEW_MODE_RELATIONS` + its doc (`:27-33`) and the now-unused `GraphViewMode` type import (`:21`; keep `useUIStore, selectGraphMode` at `:20`). Replace the memo body (`:76-79`) with `relationsForMode(normalizeGraphNodeMode(graphMode.graphViewMode))`. Update the file header (`:6`) which still says "Translates graphViewMode → filterByRelationType props".

**Group B — classic host**

- `src/renderer/src/pages/Network/NetworkGraphContainer.tsx` -- becomes the classic producer. Delete the `selectedRelations` prop (`:7`, `:15`); read `useUIStore((s) => s.graphMode.graphViewMode)` and pass `filterByRelationType={relationsForMode(normalizeGraphNodeMode(viewMode))}` (`:26`). Keep `graphFocusRef`/`onGraphRevisionChange`.
- `src/renderer/src/pages/Network/components/DepthControl.tsx`, `.../RelationsFilter.tsx` -- **DELETE both files.**
- `src/renderer/src/pages/Network/NetworkControls.tsx` -- **DELETE the file.** Only `SearchInput` survives, so the wrapper is a pure 11-prop pass-through; move its `<div className="flex flex-wrap items-center gap-3 px-1" data-testid="page-network-controls">` + `<SearchInput …>` into `Network.tsx` verbatim (keep the testid). See **Block If** for the fallback.
- `src/renderer/src/pages/Network.tsx` -- delete `degreeOptions` (`:13`), the six doomed destructured fields (`:26-29`, `:34`), the `<NetworkControls>` element (`:112-131`) → replaced by the inlined div + `SearchInput` (import from `./Network/components/SearchInput`), and `selectedRelations={…}` (`:135`). Update the `useNetworkState(tNetwork)` call (`:35`) to `useNetworkState()`.
- `src/renderer/src/pages/Network/useNetworkState.ts` -- delete `degrees`/`setDegrees` (`:5`, `:37-38`), `selectedRelations` (`:6-9`, `:39`), `relationTypeOptions` (`:13-22`, `:45`), `toggleRelation` (`:24-30`, `:40`). The `tNetwork` parameter (`:4`) and the `useMemo` import (`:2`) become unused — drop both. Keep `refreshKey`, `refresh`, `selectedEntityId`, `setSelectedEntityId`.

**Group C — dead store twins** (zero production readers — verified by bare-identifier grep, not just `setGraph*`)

- `src/renderer/src/stores/ui/types.ts` -- `degrees` (`:40`), `selectedRelations` (`:42`), `selectedTags` (`:43`), `setGraphDegrees` (`:97`), `setGraphRelations` (`:98`), `setGraphTags` (`:99`).
- `src/renderer/src/stores/ui/graphSlice.ts` -- initial values `:24`, `:26`, `:27`; setters `:137-144`, `:146-153`, `:155-162` (incl. their devtools labels). No persistence to unwind: the ui store composes under `devtools` only, and `graphSlice` never touches `localStorage`/`settingsClient`.

**Group D — i18n** (line numbers are **identical in `en.json` and `fr.json`**; every key deleted from both — `locale-parity.test.ts` compares flattened leaf-key sets)

- `network`: `depth` `:1876`, `relations` `:1877`, `worksAt` `:1878`, `colleagues` `:1881`, `managerOf` `:1882`, `reportsTo` `:1883`, `tags` `:1884`. Each has exactly **one** consumer, all dying in Group B (`DepthControl.tsx:24`, `RelationsFilter.tsx:31`, `useNetworkState.ts:15-19`). Also delete the pre-existing orphans `degree` `:1887` and `degrees` `:1888` (zero consumers; same retired N-hop concept). No trailing-comma hazard — the object's last entry `searchDescription` (`:1895`) is untouched.
- `graphMode.sidebar` (**assigned to this story by `deferred-work.md:361`**): `degreeLabel` `:3125`, `degree1Desc` `:3126`, `degree2Desc` `:3127`, `degree3Desc` `:3128`, `degree1Label` `:3144`, `degree2Label` `:3145`, `degree3Label` `:3146`. Zero production consumers today. ⚠️ **Trailing-comma trap:** `expand` (`:3143`) becomes the object's last entry — drop its comma in **both** locales or the JSON is invalid.
- `tests/setup/i18n-setup.ts:1011` -- delete `degreeLabel: 'Degree'`. **Do NOT touch `graphMode.filter.*` (`:996-1000`)** — that is the filter panel, 61.6d's.

**Group E — tests.** Classify each hit; do not blanket-delete.

- `src/renderer/src/stores/__tests__/uiStore.viewMode.test.ts` -- fixture fields `:31`, `:33`, `:34`. DELETE the two initial-state `it`s (`:72-74`, `:76-78`) and three whole describes **with their banner comments**: `setGraphDegrees` (`:312-331`), `setGraphRelations` (`:333-357`), `setGraphTags` (`:525-557`). **REWRITE, do not delete**, three tests whose subject survives and which merely _used_ the doomed fields as evidence: `:300-309` (`closeAllGraphOverlays` preserves non-overlay state), `:509-516` (`selectGraphMode` returns full state), `:592-606` (`setGraphStats` preserves other state) — retarget each onto surviving non-overlay fields (`centerEntityId`, `graphViewMode`).
- `tests/unit/stores/uiStore.test.ts` -- fixture `:57`, `:59`, `:60`; DELETE `describe('setGraphDegrees')` `:953-971` whole; delete the single line `:1089` (`expect(graphMode.degrees).toBe(2)`) — the adjacent `graphViewMode` assertion keeps that test meaningful.
- `src/renderer/src/components/sidebar/__tests__/GraphSidebar.test.tsx` -- doc-comment claims `:7`, `:9`; `mockSetGraphDegrees` declaration `:22`; mock-state fields `:46`, `:48`, `:49`; store-mock entry `:57`; `beforeEach` reset `:168`, `:170`, `:171`. All scaffolding — `mockSetGraphDegrees` is never asserted anywhere in the file, so no real assertion breaks.
- `src/renderer/src/graph-mode/hooks/__tests__/useGraphModeKeyboard.test.ts` -- fixture `:67`, `:68`.
- `src/renderer/src/hooks/domain/__tests__/graphModeRelations.test.ts` -- **NEW.** Both modes; exhaustiveness; **referential stability across calls**.
- `src/renderer/src/pages/Network/__tests__/NetworkGraphContainer.test.tsx` -- **NEW.** Mock `KnowledgeGraphView`, drive `graphViewMode` through the store; assert the `filterByRelationType` it receives for `workRelationships`, `tagLinked` and the legacy `allRelationships`. This is the only test that proves the story's headline AC.

**Group F — ledger**

- `_bmad-output/implementation-artifacts/deferred-work.md` -- close the `degrees`-i18n/GraphSidebar-scaffolding entry (`:361`) using the **append-only** format: add `status: done <date>` + `resolution:` lines. Do **not** rewrite its `summary:`/`evidence:` in place.

## Tasks & Acceptance

**Execution:**

- [x] `graphModeRelations.ts` (**NEW**) + `GraphModeCanvas.tsx` -- add the exhaustive leaf and consume it from the graph-mode host -- **must land before Group B**, otherwise the classic host has nothing to derive from and ships an unfiltered graph.
- [x] `NetworkGraphContainer.tsx` -- derive `filterByRelationType` from the store mode via the new leaf; drop the `selectedRelations` prop -- the container is the classic analogue of `GraphModeCanvas`, so the derivation sits next to its single consumer instead of threading a prop through the page.
- [x] `Network.tsx` + `NetworkControls.tsx` + `DepthControl.tsx` + `RelationsFilter.tsx` + `useNetworkState.ts` -- delete the two controls, inline the pass-through wrapper, trim the state hook to its four live members -- one atomic cut; a partial removal leaves an unused-prop typecheck failure at the wrapper.
- [x] `stores/ui/types.ts` + `graphSlice.ts` -- delete the three dead fields and three setters -- one atomic cut; a partial removal fails typecheck at the slice.
- [x] `en.json` + `fr.json` + `tests/setup/i18n-setup.ts` -- delete the 9 `network.*` and 7 `graphMode.sidebar.degree*` keys from both locales and the one test-setup mock -- a leftover key is an unreferenced translation; a leftover comma at `:3143` is invalid JSON.
- [x] `uiStore.viewMode.test.ts`, `uiStore.test.ts`, `GraphSidebar.test.tsx`, `useGraphModeKeyboard.test.ts` -- delete what tested the removed code; **rewrite** the four tests that merely used it as evidence -- deleting those four would silently drop live coverage of `closeAllGraphOverlays`, `selectGraphMode` and `setGraphStats`.
- [x] `graphModeRelations.test.ts` + `NetworkGraphContainer.test.tsx` (**NEW**) -- cover the I/O matrix rows and the referential-stability contract -- without the container test, "classic derives from the mode" ships unverified.
- [x] `deferred-work.md` -- close `:361` in the append-only format -- otherwise the next sweep re-verifies a resolved claim.

**Acceptance Criteria:**

- Given `grep -rnE '\b(DepthControl|RelationsFilter|NetworkControls|relationTypeOptions|toggleRelation|setGraphDegrees|setGraphRelations|setGraphTags|VIEW_MODE_RELATIONS)\b' src/ tests/`, when the change is complete, then zero hits. (The `\b` anchors are required: without them `toggleRelation` matches `toggleRelationshipSettings` in `components/DuplicateManagement/`, four pre-existing hits unrelated to Epic 61.)
- Given `grep -rn 'degreeLabel\|degree1\|degree2\|degree3' src/renderer/src/i18n tests/setup/i18n-setup.ts`, when the change is complete, then zero hits.
- Given the classic `/network` page in Company mode, when the graph renders, then `filterByRelationType` is `['works_at']` — derived from the mode, **not** `undefined` and not the old `['works_at','tagged_with']` checkbox default.
- Given the store's legacy `graphViewMode: 'allRelationships'` (its shipped initial value, `graphSlice.ts:25`), when either host derives the filter, then it resolves to Company mode's `['works_at']` rather than leaving every edge type unfiltered.
- Given `relationsForMode`, when called twice with the same mode, then it returns the **same array reference** (so `KnowledgeGraphView`'s `filterOptions` memo does not churn on every render).
- Given `npm run check:circular`, when it runs, then it reports **exactly the five cycles already present at `a129474da`** — the two renderer-graph ones (`useGraphSeed → GraphLegend → useExpandCollapseGraph`, and `hooks/index → hooks/domain/index → useGraphSeed → GraphLegend`) plus three unrelated pre-existing ones (`MacContactsBridge → change-history`, `SyncEngine → syncDecisionTable`, `linkedinApiHandlers → linkedinImportRouting`) — and **no cycle naming any file this story touches**.
- Given `npm run check:components`, when it runs, then no **new** entry appears for `Network.tsx` or any other touched file (the command already exits non-zero on unrelated pre-existing offenders).
- Given `npm run typecheck` and `npm run lint`, when both run, then both are clean at zero warnings with no new suppression entry in either suppression file.

## Spec Change Log

### 2026-07-31 — Planning pass (step-02), against baseline `a129474da`

Triggered by re-locating every line number after 61.6a/b. The `<intent-contract>` is preserved verbatim; four of its factual claims were falsified by investigation and are corrected in the Code Map rather than in the contract (wrong canvas directory; `VIEW_MODE_RELATIONS` keyed on the 3-value `GraphViewMode`; `Network.tsx` having no mode to derive from; no `network` namespace in `tests/setup/i18n-setup.ts`).

Two scope additions, both evidence-backed:

1. **`graphMode.sidebar.degree*` (7 keys × 2 locales) + `GraphSidebar.test.tsx` scaffolding**, assigned to this story by `deferred-work.md:361` on the ground that the original spec took the `degrees` store twin but named neither its translations nor its test wiring. Also folded in the two adjacent zero-consumer orphans `network.degree`/`network.degrees`.
2. **Four tests classified `rewrite`, not `delete`** (`uiStore.viewMode.test.ts:300-309`, `:509-516`, `:592-606`, and the single line `uiStore.test.ts:1089`). Their subjects — `closeAllGraphOverlays`, `selectGraphMode`, `setGraphStats` — all survive; the doomed fields were only their evidence. Blanket-deleting every hit would have dropped live coverage silently.

Newly discovered and folded in: the classic host's producer must live in `NetworkGraphContainer` (not `Network.tsx`), because re-running `useGraphNodeModePersistence()` there would fire a second settings read and a second persist; and `relationsForMode` must return stable array references, since `filterByRelationType` is a memo dependency in `KnowledgeGraphView.tsx:186-193`.

### 2026-07-31 — Implementation pass (step-03) corrections

Three planning-pass defects found while executing, all corrected in place:

1. **`network.degree`/`network.degrees` line numbers were off by one — the closest this story came to shipping a regression.** Group D said `degree :1887`, `degrees :1888`; the truth is `degree :1886`, `degrees :1887`, and **`searchPlaceholder :1888`**, which has three live consumers in `SearchInput.tsx` (`:65` placeholder, `:68`/`:75` `aria-label`). Following the spec's numbers deleted `searchPlaceholder` from both locales. Caught by re-reading the region after the edit and restored. Every other Group D number verified exact.
2. **AC "`check:circular` reports exactly the two cycles present at HEAD"** — wrong count. madge reports **5** both before and after (verified by stashing all `src`/`tests` changes and re-running: character-identical output). The planning pass took the count from a scoped renderer-only report. The AC now names all five and asserts the real invariant — no cycle names a touched file.
3. **AC1's grep was unsatisfiable as written.** `toggleRelation` is a substring of `toggleRelationshipSettings` (`components/DuplicateManagement/`, 4 pre-existing hits). Added `\b` anchors. Note this is the mirror image of 61.6b, which deliberately _dropped_ `\b` to catch an embedded `mockSetMinSeedConnections` — the anchoring decision has to be made per symbol set, not by convention.

Two comment-only edits outside the Code Map, both correcting prose this story falsifies: `KnowledgeGraphView.tsx:129-131` (claimed the classic page feeds `filterByRelationType` from checkboxes) and `useExpandCollapseGraph.test.ts:384` (present-tense claim about the deleted checkbox default).

## Review Triage Log

### 2026-07-31 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 3: (high 0, medium 0, low 3)
- defer: 4: (high 0, medium 3, low 1)
- reject: 2
- addressed_findings:
  - `[low]` `[patch]` **The diff falsified a production comment and updated only its test-file twin.** `useExpandCollapseGraph.ts:62-63` asserted in the present tense that "the classic Network page seeds its relation checkboxes with `['works_at','tagged_with']`" — the justification for `resolveGraphNodeMode`'s legacy relation-type sniff. The implementation pass corrected the identical sentence in `__tests__/useExpandCollapseGraph.test.ts:384` and left the production copy, so the one a future reader trusts described deleted code. Rewritten to past tense, and extended to state what is now true: since 61.6c both hosts derive the filter from the same store field, so no production path reaches that branch at all.
  - `[low]` `[patch]` **The new suite's advertised exhaustiveness guard could not fail.** `graphModeRelations.test.ts` claimed a hand-written `ALL_MODES` literal was "a compile-time reminder" that "turns the omission into a failure" — but this file is excluded from BOTH `npm run typecheck` (tsconfig excludes `*.test.*`) and ESLint, so the literal is never checked by anything. Add a third `GraphNodeMode` and every loop in the file would keep iterating two modes and pass. `MODE_RELATION_TYPES` is now exported and `ALL_MODES` derived from its keys, so the runtime suite follows the union automatically; a `covers every declared mode` test guards the derivation itself; the overclaiming docblock now says where the real compile-time guard lives (the production `Record`).
  - `[low]` `[patch]` **`NetworkGraphContainer`'s load-bearing invariant had no test.** Its comment states the container reads the store field rather than calling `useGraphNodeModePersistence()` because a second call fires a duplicate `kg:settings:get` plus a duplicate fire-and-forget `update` on every classic-host mount — but the new suite mocks `KnowledgeGraphView` wholesale and never touched `settingsClient`, so a future "tidy-up" that inlines the hook would keep the suite green. Added a guard that mocks `ipc/clients` and asserts neither call fires. **Verified mutation-proof rather than assumed:** temporarily adding `useGraphNodeModePersistence()` to the container makes exactly that test fail (`1 failed | 7 passed`) and reverting restores `8 passed`. The test exercises both `allRelationships` and `workRelationships` because the hook branches on starting mode — from the legacy default it fires the hydration READ, from an already-chosen mode it skips hydration and fires the persist WRITE, so one mode alone would guard only half the invariant.

**Deferred (4).** All four are appended to `deferred-work.md`. (1) The `allRelationships` sidebar card now renders exactly Company mode while still promising "see all connections at once" — both reviewers found it independently; the union member, the card and its strings are `spec-61-6e`'s, and this story's contract forbids touching them. (2) `reports_to`/`manages`/`colleagues` are fetched into graphology but unrenderable from any UI, which contradicts the epic's own Company-mode definition — widening the Company relation set changes 61.1/61.2's shipped mode, which the contract forbids ("only the checkbox producer dies"). (3) The legend override resets nowhere, and this story makes the arming click visually silent on the classic host — `spec-61-6d` deletes the mechanism outright, so a reset added now is thrown away. (4) Eight further zero-consumer i18n keys in the same two blocks, deliberately left to 61.6d/e which own that vocabulary.

**Rejected (2).** (1) "`GraphModeCanvas`'s `useMemo` is now ceremony because `relationsForMode` already returns a stable reference" — true, but the memo is harmless and remains correct if the leaf's stability contract is ever relaxed; removing it is churn with no defect behind it. (2) "`data-testid="page-network-controls"` now sits on a flex container holding only the search box" — the testid is a pre-existing selector deliberately preserved through the wrapper inlining; renaming it would break a stable hook for cosmetic tidiness.

Also examined and found NOT to be findings of this diff: the 2 red tests in `__tests__/useExpandCollapseGraph.test.ts` (pre-existing, confirmed identical at baseline by stash, ledgered at `deferred-work.md:317-319`); `check:components`' 57 repo-wide violations (none in touched files); the 5 madge cycles (none naming a touched file, and the new leaf imports `GraphNodeMode` as `import type` only, so it adds no edge).

## Design Notes

**Block If (execution guards — HALT with status `blocked` rather than improvising):**

- If inlining `NetworkControls` makes `check:components` report a **new** `FILE_SIZE`/`FUNCTION_SIZE` entry for `Network.tsx`: do **not** halt — fall back to keeping `NetworkControls.tsx` as the `SearchInput` host with its 11 surviving props, and record the reason. (Neither file is flagged at `a129474da`, so this is a contingency, not an expectation.)
- If any `network.*` or `graphMode.sidebar.degree*` key turns out to have a consumer this plan did not name, HALT — the grep evidence below would be wrong and the deletion set needs re-deriving.
- If `useGraphNodeModePersistence`'s `normalizeGraphNodeMode` is not importable as a pure function (e.g. it has become hook-bound), HALT rather than duplicating the normalization rule in the new leaf — two sources of truth for mode collapsing is exactly what this story removes.

**The crux, and why the derivation lands in `NetworkGraphContainer`.** `Network.tsx` imports no store and knows nothing about view modes; the mode is available one layer down, where `KnowledgeGraphView` calls `useGraphNodeModePersistence()` (`KnowledgeGraphView.tsx:133-137`). Calling that hook a **second** time from the classic page would fire a second settings read and a second fire-and-forget persist — so the classic host must read the same underlying store field instead: `uiStore.graphMode.graphViewMode`, collapsed through the exported **pure** `normalizeGraphNodeMode()` (`useGraphNodeModePersistence.ts:76-80`). `NetworkGraphContainer` is where `<KnowledgeGraphView filterByRelationType=…>` is actually written, making it the exact structural analogue of `GraphModeCanvas` — so after this story both hosts read the same field, call the same leaf, and the prop threading disappears rather than being re-plumbed.

**Two deliberate behaviour changes, both wanted.**

1. Classic Company mode goes from `['works_at','tagged_with']` (the hardcoded checkbox default, `useNetworkState.ts:6-9`) to `['works_at']`. Tag edges no longer render in a view the epic defines as contacts + companies + `works_at`.
2. `allRelationships` goes from **no filter** to `['works_at']`. This closes a bug the codebase already documents: `useGraphNodeModePersistence.ts:128-135` warns that leaving the store on `allRelationships` makes `GraphModeCanvas` "map `'allRelationships'` to NO relation filter at all, so the shell renders `knows`/`colleagues`/`tagged_with` edges in a graph the toggle labels 'Companies'." Keying the new leaf on the 2-value `GraphNodeMode` with an **exhaustive** `Record` (not `Partial`) makes that state unrepresentable, and makes adding a third mode a compile error rather than a silent `undefined`.

**Why referential stability is a real requirement, not polish.** `undefined`/`[]` means "no filter" at every consumer (`graphFilters.ts:134-136`, `SigmaGraphCanvas.tsx:565`, `useExpandCollapseGraph.helpers.ts:222-225`), so a wrong value fails open, invisibly. Separately, `filterByRelationType` is a dependency of `KnowledgeGraphView`'s `filterOptions` memo (`:186-193`); returning a freshly-built array per call would produce a new `filterOptions` object every render and push a new `filterOptionsRef` into the canvas. Module-level arrays returned by reference make the memo stable without either host needing `useMemo`.

**Do not conflate the new leaf with `MODE_RELATION_ALLOWLIST`** (`useExpandCollapseGraph.seedEdges.ts:204-208`). It is keyed on `GraphNodeMode` and its `tagLinked` value is identical today, but it is a **graph-construction** allowlist (seed-edge merging / neighbour expansion) where absent means "no restriction" — not a render-layer edge filter where absent means "show everything". Merging them is out of scope and would change seeding.

**`degrees` was already inert.** `Network.tsx` threads it only into `DepthControl`; it never reaches `NetworkGraphContainer` or any query. The store twin was a separate dead copy with zero production readers. So the N-hop drop costs no behaviour — it removes two controls that already changed nothing about the rendered graph.

## Verification

**Commands:**

- `npm run typecheck` -- exit 0. ⚠️ `tsconfig` **excludes test files**, so this validates no test edit; the vitest runs below are the only gate for those.
- `npm run lint` -- exit 0 at `--max-warnings=0`; no new entry in `eslint-suppressions.json` or `eslint-suppressions.complexity.json`. Do **not** run `lint:prune` (it sweeps unrelated files); retire any single stale entry by hand.
- `node -e "JSON.parse(require('fs').readFileSync('src/renderer/src/i18n/locales/en.json'));JSON.parse(require('fs').readFileSync('src/renderer/src/i18n/locales/fr.json'))"` -- exit 0 (catches the `:3143` trailing-comma trap).
- `npx vitest run tests/unit/architecture/locale-parity.test.ts` -- green (en/fr stay symmetric).
- `npx vitest run tests/unit/stores src/renderer/src/stores/__tests__/uiStore.viewMode.test.ts src/renderer/src/components/sidebar/__tests__/GraphSidebar.test.tsx src/renderer/src/graph-mode/hooks/__tests__/useGraphModeKeyboard.test.ts` -- no failures; the four **rewritten** tests must still pass, having been retargeted rather than removed.
- `npx vitest run src/renderer/src/hooks/domain/__tests__/graphModeRelations.test.ts src/renderer/src/pages/Network/__tests__/NetworkGraphContainer.test.tsx` -- green (the two new suites).
- `npm run check:circular` -- exactly the 2 pre-existing cycles, no third.
- `npm run check:components 2>&1 | grep -E 'Network\.tsx|NetworkGraphContainer|GraphModeCanvas'` -- no output (no new entry for a touched file).
- The AC greps, verbatim.

**Manual checks (if no CLI):**

- `/network` renders the graph with mode-derived edge filtering and no depth/relation controls; the search input, its result list and the refresh button are unchanged.
- `relationsForMode`'s map is typed `Record<GraphNodeMode, string[]>` — if it is `Partial<…>`, the never-`undefined` guarantee is gone and both ACs about the derived filter are unenforced.

## Auto Run Result

Status: done

**Implemented change.** Retired the classic `/network` page's depth selector and relation-type checkboxes — the last surface of the old N-hop, checkbox-filtered graph — and replaced their role as the classic host's `filterByRelationType` producer with a shared leaf, `hooks/domain/graphModeRelations.ts`. Both hosts now read `uiStore.graphMode.graphViewMode`, collapse it through the pure `normalizeGraphNodeMode()`, and call `relationsForMode()`. Also deleted the three dead UI-store twins (`degrees`/`selectedRelations`/`selectedTags`) with their setters, and 16 orphaned i18n keys × 2 locales. Net **−500 / +67** across 18 tracked files plus 3 new ones.

**The one design decision worth recording.** The intent contract says the classic host must derive its filter "from the active mode", but `Network.tsx` has no mode: no store import, no `GraphViewMode`, nothing. The mode is available one layer down, where `KnowledgeGraphView` calls `useGraphNodeModePersistence()` — and calling that hook a second time from the page would fire a duplicate settings read and a duplicate persist. So the derivation went into `NetworkGraphContainer`, the component that actually writes `<KnowledgeGraphView filterByRelationType=…>` and therefore the exact structural analogue of `GraphModeCanvas`. The classic host's prop was deleted rather than re-plumbed.

**Two deliberate behaviour changes.** (1) Classic Company mode goes from `['works_at','tagged_with']` to `['works_at']` — the epic's Company-mode definition. (2) The legacy `allRelationships` value goes from _no filter_ to `['works_at']`, closing a bug the codebase already documents at `useGraphNodeModePersistence.ts:128-135`. Keying the leaf on the 2-value `GraphNodeMode` with an exhaustive `Record` (not `Partial`) makes the fail-open state unrepresentable and turns a future third mode into a compile error.

**Files changed (21).** New: `graphModeRelations.ts` + its unit suite; `NetworkGraphContainer.test.tsx` (the only proof of the headline AC — covers both modes plus the legacy value). Deleted: `DepthControl.tsx`, `RelationsFilter.tsx`, `NetworkControls.tsx` (a pure pass-through once only `SearchInput` remained; inlined into `Network.tsx` with its testid intact). Modified: `GraphModeCanvas.tsx`, `NetworkGraphContainer.tsx`, `Network.tsx`, `useNetworkState.ts` (trimmed to its four live members), `stores/ui/{types,graphSlice}.ts`, `en.json`/`fr.json`, `tests/setup/i18n-setup.ts`, five test files, `KnowledgeGraphView.tsx` + `useExpandCollapseGraph.ts` (comment-only corrections of prose this story falsifies), and `deferred-work.md`.

**Three planning-pass defects caught during execution**, all logged in the Spec Change Log. The serious one: Group D's line numbers for `network.degree`/`degrees` were off by one, so following them deleted `searchPlaceholder` — a key with three live consumers in `SearchInput.tsx`. Caught by re-reading the region _after_ the edit and restored. The other two were unsatisfiable ACs of my own writing (a wrong madge cycle count, and a grep whose missing `\b` anchors matched `toggleRelationshipSettings` in an unrelated component).

**Review findings.** 2 adversarial reviewers: **0 intent_gap, 0 bad_spec, 3 patches applied (all low), 4 deferred, 2 rejected.** Both reviewers independently found the same top issue — the `allRelationships` sidebar card now renders exactly Company mode while still promising "see all connections at once" — and both independently found that `reports_to`/`manages`/`colleagues` are now fetched but unrenderable. Both are real; both are deferred because fixing them means editing the mode union (61.6e) or the Company relation set (61.1/61.2), which this story's contract forbids.

**Verification** (all re-run after the patches):

- `npm run typecheck` — exit 0, 0 errors, with the incremental build cache cleared first. `npm run lint` — exit 0 at `--max-warnings=0`; `git diff` on both suppression files empty. `npx prettier --write` on all touched files — clean.
- Targeted suites (`tests/unit/stores`, `uiStore.viewMode`, `GraphSidebar`, `useGraphModeKeyboard`, `locale-parity`, and both new suites) — **`9 passed (9)` / `334 passed (334)`**.
- Graph regression sweep (`tests/unit/hooks`, `KnowledgeGraphView.sigma`, `hooks/domain/__tests__`) — `2 failed | 1665 passed (1668)`. The 2 are the pre-existing `mode switch (Story 61.2)` reds; the file returns `2 failed | 13 passed (15)`, byte-identical to 61.6b's recorded expectation.
- Both locale files parse (`JSON.parse`); `locale-parity` green; the AC greps return zero hits under the corrected word-boundary form.
- `check:circular` — 5 cycles, none naming a touched file. `check:components` — no entry for any touched file.
- The new invariant guard was **mutation-tested**, not assumed: injecting `useGraphNodeModePersistence()` into the container fails exactly that test and reverting restores green.

**Residual risks.**

- **No e2e coverage was run.** Electron Playwright does not run in this environment. No e2e spec references the deleted controls' testids (verified by grep), and `page-network-controls` was preserved, so the expected blast radius is nil — but "the classic page still renders its graph" is proven by unit tests and reading, not by driving the app.
- **The classic host's mode is now read from a store field that `KnowledgeGraphView` hydrates asynchronously one layer down.** Pre-hydration the container derives from the legacy default and gets Company mode; `useGraphSeed` is gated on `graphNodeModeHydrated`, so the two cannot disagree about a rendered graph — but the coupling is implicit and no test pins it.
- The four deferred items are all in the same subsystem and three of them are owned by the immediately-following stories (61.6d, 61.6e). If those stories are re-scoped, the `allRelationships` card and the unrenderable `reports_to`/`manages`/`colleagues` edges become unowned.
