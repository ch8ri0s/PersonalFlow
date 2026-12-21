---
title: 'Story 61.6f — Sweep the dead filter machinery left by the 61.6 retirement'
type: 'refactor'
created: '2026-08-23'
baseline_revision: '14f152e74' # authoring-time anchor only; its RE-VERIFY instruction was discharged 2026-08-23 (all anchors re-verified at the implementation baseline and held) — baseline_commit below is the implementation baseline that governs
baseline_commit: 'dd4dc7d6615f3a27b044ec210de1323b1608213b'
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'f — post-epic addendum, authored 2026-08-23 after the epic closed; runs standalone'
status: 'done'
review_loop_iteration: 0
followup_review_recommended: false
context:
  [
    '{project-root}/_bmad-output/project-context.md',
    '{project-root}/_bmad-output/implementation-artifacts/spec-61-6d-retire-legend-filtering.md',
    '{project-root}/_bmad-output/implementation-artifacts/deferred-work.md',
  ]
warnings:
  [
    'authored-post-epic-close',
    'deletion-touches-a-test-proof-mechanism (useGraphModeKeyboard.test.ts canary — see Design Notes)',
    'two-same-named-GraphFilterOptions-interfaces — read Code Map Group B before touching either',
  ]
---

<intent-contract>

## Intent

**Problem:** Epic 61's retirement stories (61.6a–e) each deferred a slice of dead filter machinery to a "61-6f" that was referenced by four tracking documents but never written. What remains: a production-dead 114-line `graphFilters.ts` whose ~320-line test suite still runs green against unreachable code; three phantom `filterByJobTitle`/`filterByCompany`/`filterByTag` fields on the SHARED `GraphFilterOptions` that typecheck, flip `useGraphDeclutterDisclosure`'s "filters are on" messaging, and filter nothing; a half-retired filter panel (`toggleGraphFilter` action + `graphMode.filterPanelOpen` state with zero UI consumers) and its orphaned `graphMode.keyboard` i18n block; plus two smaller islands ledgered at epic close — `makeModeNeighborFilter` (expand-on-click leftover, test-only caller) and a dead `data-testid` prop.

**Approach:** Pure deletion, no shims — the same discipline as 61.6a–e. The one non-mechanical step: `useGraphModeKeyboard.test.ts` uses `filterPanelOpen` as its canary for "Escape did / did not disturb graph state"; those tests keep their proofs by re-basing the canary on a live `graphMode` member, not by deleting assertions.

## Boundaries & Constraints

**Always:**

- Every deletion is a deletion. No shims, no re-exports, no deprecation comments.
- Re-verify every line number below at the implementation baseline before cutting — sibling specs' anchors drifted by >100 lines during this epic (61-6a-ii shifted `helpers.ts` by 126 lines).
- Apply deletions bottom-up within each file.
- `useGraphModeKeyboard.test.ts` assertions that used `filterPanelOpen` as a state canary MUST be re-based on a surviving `graphMode` member (e.g. `searchOverlayOpen` via `openGraphSearch`, or `nodeDetailOpen`) — the tests prove Escape/keyboard behavior that is live; only their probe is dying.
- The 61.6d intent-contract's "Never: do not delete `applyGraphFilters`" boundary was scoped to THAT story (recorded in its Code Map as a falsified-claim correction). This story is the designated owner of the deletion; that boundary does not bind here.
- Ledger closures in `deferred-work.md` follow `deferred-work-format.md`: append `status: done <date>` + `resolution:` trailing fields; never rewrite `summary:`/`evidence:` in place (61.6b was patched in review for exactly this).

**Never:**

- Do not touch `contacts.filterByCompany` (i18n key) or its consumers `CompanyFilterDropdown.tsx:53` / `pages/contacts/index.tsx:230` — same word, different feature, fully live.
- Do not touch the live fields of the shared `GraphFilterOptions` (`filterByRelationType`, `showOnlyCurrentEmployment`) or any consumer of them (`SigmaGraphCanvas` edge reducer, `areRenderFiltersActive`'s first two guards).
- Do not delete the `keyboard` i18n block at `en.json:3163` without confirming it is `graphMode.keyboard` — a second, unrelated `keyboard` block exists in another namespace (`en.json:2796`); scope is `graphMode.keyboard` only, both locales.
- Do not wire a trigger for `openGraphSearch` here even though using it as the test canary is tempting — the unreachable-search finding (deferred-work.md, 61.4 planning) is a UX decision with ⌘K-coexistence implications, not a cleanup.

## I/O & Edge-Case Matrix

| Scenario                     | Input / State                                                   | Expected Output / Behavior                                                           | Error Handling |
| ---------------------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------- |
| Caller sets a phantom filter | `filterOptions: { filterByJobTitle: 'CTO' }` passed to the hook | Compile error — the field no longer exists on `GraphFilterOptions`                   | typecheck      |
| Disclosure with live filters | `filterByRelationType` excludes the mode's hub relation         | `areRenderFiltersActive` still returns `true` (live guard intact)                    | —              |
| Escape in graph mode         | Overlay open, Escape pressed                                    | Same behavior as before — tests prove it via a live canary                           | —              |
| i18n render of graph mode    | Any graph-mode surface                                          | No raw `graphMode.keyboard.*` key ever rendered (none was — keys had zero consumers) | —              |

</intent-contract>

## Code Map

Line numbers verified at `14f152e74` (2026-08-23). **Re-verify before cutting.**

**Group A — the dead module** (owns the bulk of the diff)

- `src/renderer/src/components/RelationshipGraph/graphFilters.ts` — DELETE the file (114 lines). Zero production importers: `SigmaGraphCanvas.tsx:27-30` imports `GraphFilterOptions` from `useExpandCollapseGraph`, NOT from here; the only remaining mention is a doc comment at `graphModeRelations.ts:17` — reword it to stop naming a deleted file.
- `src/renderer/src/components/RelationshipGraph/__tests__/graphFilters.test.ts` — DELETE the file (320 lines). It tests only the deleted module; no other suite imports from it (verify with a grep before deleting — the 61.6d review found a `vi.mock` of this module elsewhere that was already removed, but a new one may have appeared).

**Group B — the phantom fields on the SHARED interface**

Two same-named `GraphFilterOptions` interfaces exist. Group A deletes the local one in `graphFilters.ts` (already trimmed to 2 fields by 61.6d). This group edits the SHARED one:

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.ts:120-126` — delete `filterByJobTitle?: string`, `filterByCompany?: string`, `filterByTag?: string[]` (`:123-125`). Keep `filterByRelationType` and `showOnlyCurrentEmployment` — both live (SigmaGraphCanvas edge reducer, past-employment toggle).
- `src/renderer/src/hooks/domain/useGraphDeclutterDisclosure.ts:113-115` — delete the three unreachable guards (`filterByJobTitle` / `filterByCompany` / `filterByTag`). The two guards above them (`:104-112`) are live and stay.
- `tests/unit/hooks/useGraphDeclutterDisclosure.test.ts` — the assertions that set phantom fields become type errors: `:101` (`filterByJobTitle: 'CTO'`), `:109` (`filterByCompany: 'Acme'`), `:115-118` (`filterByTag`), `:428` (`filterOptions: { filterByJobTitle: 'CTO' }`). Delete the phantom-field cases; if `:428`'s test proves something beyond the phantom field, re-base it on `filterByRelationType`. (The ledger's "two test files" claim is stale at this baseline — this is the only remaining one; the other was `graphFilters.test.ts`, deleted whole in Group A.)

**Group C — the half-retired filter panel**

Zero production consumers for both members (verified: only stores + tests reference them).

- `src/renderer/src/stores/ui/types.ts` — `filterPanelOpen: boolean` (`:35`), `toggleGraphFilter: () => void` (`:83`).
- `src/renderer/src/stores/ui/graphSlice.ts` — initial `filterPanelOpen: false` (`:22`), the `toggleGraphFilter` action (`:74-83`, incl. its devtools label), the reset site (`:126`).
- `src/renderer/src/stores/ui/viewModeSlice.ts:67` — the reset site there too.
- `src/renderer/src/graph-mode/hooks/__tests__/useGraphModeKeyboard.test.ts` — ~24 references (`:65,:87,:99,:107,:120,:126,:134,:149,:182,:188,:196,:208,:220,:232,:244,:256,:348,:368,:376,:402,:430,:461,:475`). **These are NOT dead tests** — they prove live Escape/keyboard behavior using `filterPanelOpen` as an armable canary. Re-base each on a surviving `graphMode` member (arm via `openGraphSearch()` / assert `searchOverlayOpen`, or `nodeDetailOpen`); delete only assertions whose sole subject was the panel itself.
- `src/renderer/src/stores/__tests__/uiStore.viewMode.test.ts` — fixture `:29`, reset assertions `:65,:151-158,:256-258,:269-285`, and `describe('toggleGraphFilter')` whole (`:194-203` incl. banner).
- `tests/unit/stores/uiStore.test.ts` — fixture `:55`, toggle+reset assertions `:1041-1051`.

**Group D — the orphaned i18n block**

- `src/renderer/src/i18n/locales/en.json` + `fr.json` — delete the `graphMode.keyboard` block whole (`escape`, `filter`, `backspace` — at `en.json:3163` region; locate by path, not line). All three keys have zero consumers (repo-wide grep for `keyboard.escape` / `keyboard.filter` / `keyboard.backspace` outside locales: empty; no dynamic ``t(`keyboard.${…}`)`` construction exists in `graph-mode/`). Watch trailing-comma validity in both locales (the 61.6b `:3146` trap).

**Group E — the smaller ledgered islands**

- `src/renderer/src/hooks/domain/useExpandCollapseGraph.seedEdges.ts` — delete `makeModeNeighborFilter` (`:247` + its JSDoc block starting ~`:233`) and any now-orphaned local types/helpers it alone used (check `ModeFilterEdge`'s other consumers before touching it). Expansion-time neighbour filter; expansion died in 61.6a; caller count in production: zero.
- `tests/unit/hooks/useExpandCollapseGraph.seedEdges.test.ts` — the import (`:11`) and `describe('makeModeNeighborFilter')` whole (`:273` to its close).
- `src/renderer/src/pages/Network/NetworkGraphContainer.tsx:40` — delete the `data-testid="page-network-graph-view"` prop passed to `KnowledgeGraphView` (the component's props don't accept it; the string appears nowhere else in src/ or tests/). The container's own `data-testid` at `:34` is live — keep it.

**Tracking**

- `_bmad-output/implementation-artifacts/deferred-work.md` — close, via trailing `status: done <date>` + `resolution:` fields (never rewriting `summary:`/`evidence:`): the 61-6f owner entry (widened by 61.6d — items a/b/c), the phantom-`GraphFilterOptions` entry ("a caller can set a filter that typechecks … and filters nothing"), the half-retired filter-panel entry, and the `makeModeNeighborFilter`/testid islands if separately ledgered.
- `_bmad-output/implementation-artifacts/sprint-status.yaml` — flip `61-6f-sweep-dead-filter-machinery` to `done` with a provenance comment; amend the `epic-61: done` close note's "not a tracked story yet" clause, which this spec's creation already falsified.

## Tasks & Acceptance

**Execution:**

- [x] Group A — delete `graphFilters.ts` + its test file; reword `graphModeRelations.ts:17` — the module has had zero production importers since 61.6c and its suite proves nothing reachable.
- [x] Group B — remove the three phantom fields, the three unreachable disclosure guards, and the test cases that set them — after this, "filters are on" messaging can no longer be armed by a filter that does not filter.
- [x] Group C — remove `toggleGraphFilter` + `filterPanelOpen` from types, both slices and both reset sites; re-base the keyboard-test canary on a live member — the proofs survive, the probe dies.
- [x] Group D — delete `graphMode.keyboard` × 2 locales — three zero-consumer keys; validate both JSON files after.
- [x] Group E — delete `makeModeNeighborFilter` + its describe block; drop the dead `data-testid` prop.
- [x] Tracking — close the ledger entries (append-only format) and update sprint-status.

**Acceptance Criteria:**

- Given `grep -rn 'applyGraphFilters\|applyGraphFiltersWithCenter\|graphFilters' src/ tests/`, when the change is complete, then zero hits (the reworded `graphModeRelations.ts` comment no longer names the file).
- Given `grep -rn 'filterByJobTitle\|filterByTag' src/ tests/`, when the change is complete, then zero hits. (`filterByCompany` is checked separately: `grep -rn 'filterByCompany' src/ tests/` returns ONLY the `contacts.filterByCompany` i18n key and its two consumers.)
- Given `grep -rn 'toggleGraphFilter\|filterPanelOpen' src/ tests/`, when the change is complete, then zero hits.
- Given `grep -rn 'makeModeNeighborFilter' src/ tests/`, when the change is complete, then zero hits.
- Given `node -e "const en=require('./src/renderer/src/i18n/locales/en.json'),fr=require('./src/renderer/src/i18n/locales/fr.json');if(en.graphMode.keyboard||fr.graphMode.keyboard)process.exit(1)"`, when it runs, then exit 0 — and both locale files still parse.
- Given `npx vitest run src/renderer/src/graph-mode/hooks/__tests__/useGraphModeKeyboard.test.ts`, when it runs, then the same test COUNT passes as at baseline minus only tests whose sole subject was the filter panel — Escape/keyboard proofs must not be deleted, only re-probed.
- Given `npm run typecheck` and `npm run lint`, when both run, then both exit 0 at zero warnings with no new suppression entries; stale suppressions for deleted files are retired by hand (not `lint:prune`).
- Given `npm run check:circular` and `npm run check:components`, when they run, then no new violation appears and no touched file's numbers worsen.
- Given the graph mode UI (both modes, focus, Escape, past-employment toggle, declutter chip), when exercised, then behavior is byte-identical — this story deletes only code no production path reaches.

## Design Notes

**Why this is behavior-preserving by construction.** Every deleted symbol was verified to have zero production callers at `14f152e74`: `applyGraphFilters`/`applyGraphFiltersWithCenter` (grep: only self + test), the three phantom fields (only `useGraphDeclutterDisclosure.ts:113-115`, themselves unreachable because no production caller sets the fields), `toggleGraphFilter`/`filterPanelOpen` (only stores + tests), `graphMode.keyboard.*` (zero consumers, no dynamic construction), `makeModeNeighborFilter` (test-only). The single behavior-adjacent edit is the disclosure guards — and those change behavior only for inputs that can no longer be expressed after the type edit, which is the point.

**The canary trap (why Group C is the risky group).** `useGraphModeKeyboard.test.ts` arms `filterPanelOpen` via `toggleGraphFilter()` and then asserts Escape's effect (or non-effect) on it — the panel state is the _measurement instrument_, not the subject. Mechanically deleting every referencing line leaves the Escape tests green but assertion-hollow. The re-base rule in Boundaries exists so the diff reviewer can check each edited test still asserts a state transition.

**Interface collapse, not unification.** After Group B, the shared `GraphFilterOptions` and the deleted local one would have been shape-identical — which is why Group A deletes rather than re-points: one interface, one owner (`useExpandCollapseGraph.ts`), already the import source for every live consumer.

**Ledger claims corrected at this baseline** (the story that finally runs should trust these over the older entries): "two test files set those fields" → one (`useGraphDeclutterDisclosure.test.ts`); `graphFilters.ts` "110 lines" → 114; the `unreachable branches in useGraphDeclutterDisclosure.ts:113-115` anchor still resolves exactly.

## Verification

**Commands:**

- `npm run typecheck` — exit 0. ⚠️ excludes test files; the vitest runs below are the only gate for test edits.
- `npm run lint` — exit 0 at `--max-warnings=0`; retire stale suppression entries for deleted files by hand.
- `npx vitest run tests/unit/hooks/useGraphDeclutterDisclosure.test.ts tests/unit/hooks/useExpandCollapseGraph.seedEdges.test.ts tests/unit/stores/uiStore.test.ts src/renderer/src/stores/__tests__/uiStore.viewMode.test.ts src/renderer/src/graph-mode/hooks/__tests__/useGraphModeKeyboard.test.ts` — all green; record baseline counts first and account for every removed test in the story's run log.
- `npx vitest run src/renderer/src/hooks/domain/__tests__ tests/unit/hooks tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — no failure beyond any pre-existing reds ledgered in `deferred-work.md`.
- `npx playwright test --list tests/e2e/graph-interactions.spec.ts tests/e2e/graph-mode-aware-layout.spec.ts` — specs enumerate with no collection error (`tests/e2e/**` is outside both lint and typecheck — the 61.6b lesson).
- Both locale JSON files parse (`node -e "JSON.parse(...)"` on each).
- The AC greps, verbatim.

**Manual checks (if no CLI):**

- `areRenderFiltersActive` still returns `true` when `filterByRelationType` excludes the mode's hub relation and when `showOnlyCurrentEmployment` is set — the two live guards are the function's remaining purpose.
- Escape in graph mode still closes the open overlay set in one press (isolation → focus → detail layering unchanged).

## Auto Run Result (2026-08-23)

Status: **review**. Implemented at baseline `dd4dc7d66` (spec-authoring commit; `14f152e74` is its parent — every line anchor re-verified before cutting and all resolved as written).

**Deviations from the Code Map (all evidence-backed, none change scope):**

1. **Group E cascade taken as instructed**: `ModeFilterEdge` and `MODE_ENTITY_ALLOWLIST` had `makeModeNeighborFilter` as their sole consumer (verified by grep before cutting; `MODE_RELATION_ALLOWLIST` stays live via `filterRelationsForMode`), so both went with it. The `MODE_ENTITY_ALLOWLIST` mention in `modeFocusHandoff.ts`'s doc comment was reworded — same no-comment-names-a-deleted-symbol rule the spec applies to `graphModeRelations.ts`.
2. **`graphSlice.ts` header docblock** said "overlays, filters, stats"; "filters" described only the deleted panel state — reworded.
3. **`tests/setup/i18n-setup.ts` needed no edit**: its only `keyboard:` block is the unrelated `commandPalette` one (verified structurally); no `graphMode.keyboard` mock exists.

**Canary re-base accounting (`useGraphModeKeyboard.test.ts`, 24 → 15):** every surviving Escape/Backspace/guard proof asserts a state transition on a live `graphMode` member. Re-based: "close search first" (priority proof now search-vs-nodeDetail), "close node detail", Escape-in-input (guard variant re-probed on `nodeDetailOpen`), textarea/contentEditable guard tests (re-probed on Backspace + `centerEntityId` — the guard classification is the subject, and 'f' is unbound so a panel-free 'f' probe would be vacuous), unhandled-keys (re-probed on `centerEntityId` + `searchOverlayOpen`, with 'f' added to the unbound set). Deleted 9, each with the panel or the removed F shortcut as sole subject: the panel-only Escape-fallback test, the whole 7-test "F key (shortcut removed)" describe, and the input-guard 'f' duplicate of the Backspace guard test.

**Test-count reconciliation** (baseline → after): `useGraphModeKeyboard` 24→15 (−9 above; review pass added a `nodeDetailOpen`-unchanged assertion to the unbound-keys test, no count change) · `graphFilters.test.ts` 27→0 (file deleted) · `useGraphDeclutterDisclosure` 23→21 (−3 phantom-field cases; the `:428` hook-wiring test re-based on `filterByRelationType: ['tagged_with']`, kept; +1 empty-input false probe — `{}` and `{ filterByRelationType: [] }` — added by the review pass to replace the deleted `filterByTag: []` negative) · `useExpandCollapseGraph.seedEdges` 20→14 (−6 `makeModeNeighborFilter` describe) · `uiStore.viewMode` 58→56 (−2: `toggleGraphFilter` describe, closeAllGraphOverlays "close filter panel") · `uiStore` 69→69 (assertions trimmed, no test removed).

**Verification:** `typecheck` exit 0 · `lint` exit 0, both suppression files untouched (the one `useExpandCollapseGraph.helpers.ts` entry belongs to a file this story does not touch) · all AC greps zero-hit verbatim, `filterByCompany` resolving only to the live `contacts.filterByCompany` key + consumers · the `node -e` locale probe exits 0, both locales parse, the unrelated `commandPalette.keyboard` block survives in both, `locale-parity` 9/9 · targeted suites 5 files / 174 tests green · broad sweep (`src/renderer/src/hooks/domain/__tests__ tests/unit/hooks tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx`) 97 files / 1702 passed + 1 todo, zero failures (the two 61.6b-era reds in `useExpandCollapseGraph.test.ts` were repaired by 61.6e and stayed green) · `check:circular` 3 (the named backend survivors) · `check:components`: `useExpandCollapseGraph.ts`'s pre-existing FILE_SIZE/FUNCTION_SIZE entries are the only touched-file mentions and the file shrank 714→711 raw lines, function body untouched · `playwright --list` on both graph e2e specs: 20 tests enumerate, no collection error.

**Residue (out of scope, re-ledgered):** the `useExpandCollapseGraph.helpers.ts` orphan set (`networkNodeToGraphNode`, `networkEdgeToGraphEdge`, `computeInitialPosition`, `bfsReachableFromSeeds`, `spreadHorizontally`, `runHubSpokeLayout`, `LAYERED_*`) is still test-only-referenced and was never in this spec's groups — noted in the deferred-work closure so it is not mistaken for swept.

## Suggested Review Order

**The interface collapse (entry point)**

- The one surviving `GraphFilterOptions` — three phantom fields gone, two live fields kept
  [`useExpandCollapseGraph.ts:120`](../../src/renderer/src/hooks/domain/useExpandCollapseGraph.ts#L120)

- `areRenderFiltersActive` keeps only its two reachable guards — "filters on" can no longer lie
  [`useGraphDeclutterDisclosure.ts:98`](../../src/renderer/src/hooks/domain/useGraphDeclutterDisclosure.ts#L98)

**The dead module**

- `graphFilters.ts` + its 27-test suite deleted whole; zero production importers verified
  [`graphModeRelations.ts:17`](../../src/renderer/src/hooks/domain/graphModeRelations.ts#L17)

**The half-retired filter panel**

- `toggleGraphFilter`/`filterPanelOpen` gone from the contract
  [`types.ts:28`](../../src/renderer/src/stores/ui/types.ts#L28)

- `closeAllGraphOverlays` no longer resets a panel that had no UI
  [`graphSlice.ts:107`](../../src/renderer/src/stores/ui/graphSlice.ts#L107)

- `switchToClassic`'s reset site trimmed the same way
  [`viewModeSlice.ts:4`](../../src/renderer/src/stores/ui/viewModeSlice.ts#L4)

**Preserved domain knowledge**

- The tagged-Company trap and the seed-only guarantee now live on the surviving allowlist
  [`useExpandCollapseGraph.seedEdges.ts:212`](../../src/renderer/src/hooks/domain/useExpandCollapseGraph.seedEdges.ts#L212)

**Peripherals — tests, i18n, tracking**

- Escape/Backspace proofs re-based on live canaries (`searchOverlayOpen`, `nodeDetailOpen`), 24→15
  [`useGraphModeKeyboard.test.ts:340`](../../src/renderer/src/graph-mode/hooks/__tests__/useGraphModeKeyboard.test.ts#L340)

- Restored empty-input false probe for the disclosure guard
  [`useGraphDeclutterDisclosure.test.ts:73`](../../tests/unit/hooks/useGraphDeclutterDisclosure.test.ts#L73)

- Dead `data-testid` prop dropped; the container's own testid stays
  [`NetworkGraphContainer.tsx:36`](../../src/renderer/src/pages/Network/NetworkGraphContainer.tsx#L36)

- `graphMode.keyboard` deleted in both locales; `commandPalette.keyboard` untouched
  [`en.json:1`](../../src/renderer/src/i18n/locales/en.json#L1)

- Ledger closures (append-only), the new open entry for the helpers orphan set, and the owed-e2e defer
  [`deferred-work.md:1`](deferred-work.md#L1)

**Implementation commit:** `225183714569fef9511d1d6a2e9e423510c235aa` — the revision all Auto Run Result verification claims, AC greps, and ledger resolutions describe (working-tree state at commit time; baseline_commit dd4dc7d66 is the pre-change parent).
