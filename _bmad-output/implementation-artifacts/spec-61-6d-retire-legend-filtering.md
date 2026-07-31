---
title: 'Story 61.6d — Retire legend-click filtering + dead filter paths (kill 2 import cycles)'
type: 'refactor'
created: '2026-07-30'
baseline_revision: '69a12be1b' # re-located after 61-6a/b/c merged; original draft cited 3aeb8e112
parent_spec: 'spec-61-6-retire-the-old-graph.md'
split_of: '61-6-retire-the-old-graph'
split_order: 'd of a→b→c→d→e'
status: 'done'
final_revision: 'e2e8c805c'
review_loop_iteration: 0
followup_review_recommended: false # 8 localized patches (5 in one new test file, 2 docblocks, 1 type simplification), 0 intent_gap, 0 bad_spec, no production behaviour changed by the review pass; the one medium finding was a coverage ADDITION, verified mutation-proof
context: ['{project-root}/_bmad-output/project-context.md']
warnings: ['split-from-oversized-parent', 'oversized']
---

<intent-contract>

## Intent

**Problem:** The legend still filters on click (a `<button>` with `aria-pressed` and active styling), `KnowledgeGraphView` still carries never-passed `filterByJobTitle`/`filterByCompany`/`filterByTag` props, and `graphFilters.ts` still ships the dead branches and exports (`removeInsignificantHubs`, `removeOrphanedNodes`) those props fed. Removing the legend's props also breaks two madge import cycles that route through `GraphLegend.tsx`.

**Approach:** Make the legend informational, delete the dead filter props/paths, and take the near-free import-cycle win (5 → 3 cycles) that lives in the same file.

## Boundaries & Constraints

**Always:**

- `GraphLegend` stays and keeps exporting `ENTITY_COLORS` (5 consumers). Only its click-to-filter behaviour goes.
- `applyGraphFilters` and `applyGraphFiltersWithCenter` stay live — they never call the deleted helpers.
- **Keep `showOnlyCurrentEmployment`** on `KnowledgeGraphView` (`:116-118`) — it is live, derived from the past-employment toggle.
- In `KnowledgeGraphView`, **collapse the filter memo to its else-branch — do not delete it**: it still feeds `activeFilterOptions` and the whole live filter pipeline.
- Every deletion is a deletion. No shims.

**Never:**

- Do not delete `applyGraphFilters`, `showOnlyCurrentEmployment`, or `countVisible*`.
- Do not chase unrelated `check:components` violations. Do not fix the three backend cycles (apple-contacts, sync, linkedin) — out of scope.

## I/O & Edge-Case Matrix

| Scenario               | Input / State                             | Expected Output / Behavior                                                   | Error Handling    |
| ---------------------- | ----------------------------------------- | ---------------------------------------------------------------------------- | ----------------- |
| Legend edge-type click | User clicks a legend entry in either mode | Nothing filters; no `aria-pressed`, no active styling — purely informational | No error expected |

</intent-contract>

## Code Map

Every line number **verified by reading the file at `69a12be1b`**. Apply deletions **bottom-up within each file**.

**Four contract claims falsified by investigation** (corrected here; contract preserved verbatim — evidence in Design Notes):

1. **"`applyGraphFilters` and `applyGraphFiltersWithCenter` stay live"** — they are **not live**. `graphFilters.ts` has **zero production importers** at HEAD; its last one (`useExpandCollapseGraph.ts:15`) died in 61.6a-ii. Repo-wide, the string `graphFilters` has 4 hits in 2 files, both tests. The boundary is still honored (both functions survive this story), but this is cost-removal from an already-dead module.
2. **"the filter memo … feeds the whole live filter pipeline"** — the memo _is_ live, but the pipeline it feeds is `SigmaGraphCanvas`'s `nodeReducer` (`:477-558`) / `edgeReducer` (`:559-570`), which read **only** `filterByRelationType` and `showOnlyCurrentEmployment`. `filterByJobTitle`/`filterByCompany`/`filterByTag` have **zero live effect anywhere in the running app**.
3. **`showOnlyCurrentEmployment` is not at `:116-118`.** Prop `:69`, destructured `:93` as `showOnlyCurrentEmploymentProp = false`, and the value everything else uses is **derived** at `:118` (`= !showPastEmployment`). Keep all three.
4. **The two cycles need two independent edits**, not one. Cycle 4 dies with the `GraphFilterOptions` type-import (`GraphLegend.tsx:12`); cycle 5 dies with the barrel→leaf `useTranslation` swap (`:11`). Doing only one leaves the other cycle standing.

**Group D — legend-click filtering (kills both cycles)**

- `src/renderer/src/components/RelationshipGraph/GraphLegend.tsx`
  - `:11` — change `import { useTranslation } from '../../hooks';` → `'../../hooks/app/useTranslation'` (verified: named + default export present, and `tGraphMode` — the only member used, `:90` — is returned there). **Kills madge cycle 5.**
  - `:12` — DELETE `import type { GraphFilterOptions } from '../../hooks/domain/useExpandCollapseGraph';`. **Kills madge cycle 4.**
  - `:32-37` `EDGE_TYPE_FILTER`, `:76` `filterOptions`, `:78` `onFilterChange` (in `GraphLegendProps` `:71-79`), `:92` `activeRelationTypes`, `:94-98` `isEdgeTypeActive`, `:100-104` `handleEdgeTypeClick` — DELETE.
  - `:131-157` — replace the `<button>` with a plain non-interactive `<div>`: drop `type`, `onClick`, `aria-pressed`, the `active`/`onFilterChange` conditional classes **and the now-redundant `aria-label`** (it duplicated the adjacent visible `<span>`; `aria-label` on a non-interactive element with no role is ignored). **Keep the `<svg>` line and the `<span>` label verbatim**, and keep `key={key}` plus the layout classes `flex items-center gap-1.5`.
  - **Keep** the `ENTITY_COLORS` export (`:14-23`) and every `graphMode.legend.*` label call — all 9 are live.
- `src/renderer/src/components/RelationshipGraph/KnowledgeGraphView.tsx`
  - `:156-157` `legendFilterOverride` state and `:159-166` `handleLegendFilterChange` — DELETE (`setLegendFilterOverride`'s only call site is `:160`).
  - `:169-195` the `filterOptions` memo — **collapse to its else-branch** (`:180-186`), dependency array to `[filterByRelationType, showOnlyCurrentEmployment]`. Do not delete the memo: `activeFilterOptions` (`:200`) is a real consumer via `SigmaGraphCanvas` (`:417`), `useGraphDeclutterDisclosure` (`:319`) and the revision effect (`:300`).
  - `:450-454` — render `<GraphLegend standalone />`; drop `filterOptions` and `onFilterChange`. (`standalone` is an inert prop — out of scope, leave it.)

**Group C — job-title / company / tag filter props (never passed)**

- `KnowledgeGraphView.tsx` — DELETE props `:66-68` and their destructures `:90-92`. Verified never passed: both production mount sites (`GraphModeCanvas.tsx:85`, `NetworkGraphContainer.tsx:36`) omit them, and `grep -rn "filterByJobTitle=\|filterByCompany=\|filterByTag=" src/ tests/` returns **zero** hits. **Keep `filterByRelationType` (`:64`, `:89`) and `showOnlyCurrentEmployment` (`:69`, `:93`, `:118`).**
- `src/renderer/src/components/RelationshipGraph/graphFilters.ts`
  - `:16-18` — delete the three fields from this file's local `GraphFilterOptions`.
  - `:44`, `:45-49`, `:51-59` — delete the job-title / company / tag call sites in `applyGraphFilters`.
  - `:69` `removeInsignificantHubs` and `:110` `removeOrphanedNodes` — DELETE both, **with their preceding docblocks**. Neither is called from inside `applyGraphFilters`/`applyGraphFiltersWithCenter` (verified) — the deletion is surgical.
  - `:183-198` `applyJobTitleFilter`, `:200-220` `applyCompanyFilter`, `:222-258` `applyTagFilter` — DELETE (private, no other callers).
  - `:264-304` `applyGraphFiltersWithCenter` — **collapse to `return applyGraphFilters(nodes, edges, options);` and drop the 4th parameter `centerNodeId`**, replacing its now-false docblock (`:260-263`, "Apply tag filter with additional preserved node IDs"). ⚠️ **This is required, not cosmetic** — see Design Notes: leaving the parameter fails `npm run lint`.

**Group G — i18n** (line numbers **identical in `en.json` and `fr.json`**; delete from BOTH — `locale-parity.test.ts` compares flattened leaf-key sets). All verified **zero consumers** by call-shape grep (`t(`, `tGraphMode(`, `tNetwork(`).

- `graphMode.filter` — delete the **whole block `:3093-3099`** (`title`, `degrees`, `relationTypes`, `allRelations`, `close`). Handed to this story explicitly by 61.6c. Self-contained between `nodeDetail`'s closing `},` (`:3092`) and `keyboard` (`:3100`) — no trailing-comma hazard.
- `graphMode.sidebar` — `controls` `:3115`, `relationTypes` `:3124`, `allRelations` `:3125`, `tags` `:3126`, `allTags` `:3127`, `tagFilterActive` `:3128`. All mid-object (`expand` `:3130` stays last) — no comma hazard.
- `network` — `workedAt` `:1876`, `inferred` `:1877`, `interactedWith` `:1878`. Mid-object (`searchPlaceholder` `:1879` follows).
- ⚠️ **Near-miss traps — delete by exact key, then re-read the region and check the survivors:** `sidebar.allRelations` (dead) sits beside `sidebar.allRelationships` / `allRelationshipsDesc` (**LIVE**, `GraphSidebar.tsx:93,97`); `sidebar.tags` (dead) beside `sidebar.tagLinked`/`tagLinkedDesc` (**LIVE**); `network.workedAt` (dead) is a different key from `graphMode.entityDetails.workedAt` (**LIVE**, `EntityDetailsModal.tsx:107`).
- `tests/setup/i18n-setup.ts` — delete the `filter` block `:995-1001` and the sidebar entries `controls` `:1010`, `relationTypes` `:1011`, `allRelations` `:1012`, `tags` `:1013`, `allTags` `:1014`, `tagFilterActive` `:1015`. **Do not touch `sidebar.collapse`/`expand`** below them.

**Group K — tests**

- `src/renderer/src/components/RelationshipGraph/__tests__/graphFilters.test.ts` (578 lines) — bottom-up: DELETE `:455-463` (`filterByCompany`), `:445-453` (`filterByJobTitle`), `:368-397`, `:321-366`, `:215-319` (`removeInsignificantHubs`), `:193-201` (center-preservation via `filterByTag`), `:160-190` (`removeOrphanedNodes`). REWRITE `:203-212` — drop the 4th argument from the `applyGraphFiltersWithCenter` call. RENAME the `:403` describe (`'employment / jobTitle / company filters'` → employment only); its `nodes`/`edges` fixtures stay — the surviving `showOnlyCurrentEmployment` test (`:435-443`) uses them. Trim the import list `:11-16` and the file docblock `:1-8` (it names `removeOrphanedNodes`).
- `tests/unit/renderer/KnowledgeGraphView.sigma.test.tsx` — DELETE the `vi.mock('…/graphFilters')` block `:165-182`. It stubs four exports of a module `KnowledgeGraphView.tsx` **does not import at all** (verified: no `./graphFilters` import in that file), and two of the four stubbed names cease to exist in this change. See **Block If** for the fallback.
- `src/renderer/src/components/RelationshipGraph/__tests__/GraphLegend.test.tsx` — **NEW.** No test file for `GraphLegend` exists today; its click behaviour has never been covered. Assert the legend renders **no** element with `role="button"` and **no** `[aria-pressed]`, that clicking an edge-type row is inert, and that the nine `graphMode.legend.*` labels still render. This is the only test that proves the story's headline AC.

**Group F — ledger** (`_bmad-output/implementation-artifacts/deferred-work.md`, append-only: add `status:`/`resolution:` lines, never rewrite `summary:`/`evidence:`)

- `:396` (`legendFilterOverride` never resets) — **CLOSE**: the mechanism is deleted outright.
- `:401` (8 orphaned i18n keys) — **CLOSE**: all 8 taken, plus `graphMode.filter.*` (5) and `sidebar.tags` (1).
- `:346` (14-symbol orphan set) — **stays OPEN**; append that 61.6d took `removeInsignificantHubs` + `removeOrphanedNodes` (2 of 14) and that a `61-6f` still owns the rest, now **widened** by three findings from this pass (see Design Notes).

## Tasks & Acceptance

**Execution:**

- [x] `GraphLegend.tsx` -- strip click-to-filter, swap the barrel import for the leaf -- informational legend **and** both madge cycles; the two import edits are independent, so both are required.
- [x] `KnowledgeGraphView.tsx` -- delete `legendFilterOverride`/`handleLegendFilterChange` and the three never-passed props; collapse the filter memo to its else-branch; drop the two legend props at the render site -- one atomic cut, or the render site fails typecheck against the trimmed `GraphLegendProps`.
- [x] `graphFilters.ts` -- delete the two dead exports, the three private filter helpers and their call sites; collapse `applyGraphFiltersWithCenter` to a delegation **and drop its now-unused 4th parameter** -- keeping the parameter fails `lint` at `--max-warnings=0`.
- [x] `en.json` + `fr.json` + `tests/setup/i18n-setup.ts` -- delete the 14 zero-consumer keys from both locales and the matching test-setup mock entries -- a leftover key is an unreferenced translation; an asymmetric delete fails `locale-parity`.
- [x] `graphFilters.test.ts` + `KnowledgeGraphView.sigma.test.tsx` -- delete what tested the removed code, rewrite the one surviving `applyGraphFiltersWithCenter` call, drop the inert `vi.mock` -- deleting the whole `:403` describe would silently drop the live `showOnlyCurrentEmployment` coverage.
- [x] `__tests__/GraphLegend.test.tsx` (**NEW**) -- cover the I/O matrix row -- without it "the legend no longer filters" ships unverified, since the component has no test at all today.
- [x] `deferred-work.md` -- close `:396` and `:401`, append to `:346` -- otherwise the next sweep re-verifies resolved claims and `61-6f` inherits an understated scope.

**Acceptance Criteria:**

- Given `grep -rnE '\b(removeInsignificantHubs|removeOrphanedNodes|EDGE_TYPE_FILTER|handleEdgeTypeClick|legendFilterOverride|handleLegendFilterChange|applyJobTitleFilter|applyCompanyFilter|applyTagFilter)\b' src/ tests/`, when the change is complete, then **zero hits** — no definitions, no callers, no test references.
- Given `grep -rnE '\b(filterByJobTitle|filterByCompany|filterByTag)\b' src/renderer/src/components/RelationshipGraph/`, when the change is complete, then zero hits in that directory. (Hits remain in `hooks/domain/` — the shared `GraphFilterOptions` and `useGraphDeclutterDisclosure` — and are **deliberately out of scope**; see Design Notes.)
- Given `npm run check:circular`, when it runs, then it reports **3** cycles — exactly the three backend survivors (`MacContactsBridge → change-history`, `SyncEngine → syncDecisionTable`, `linkedinApiHandlers → linkedinImportRouting`) — **down from 5**, and none of the three names `GraphLegend.tsx` or any other file this story touches.
- Given the i18n keys deleted in Group G, when `grep -n` runs over both locale files, then each deleted key is absent from **both**, while `sidebar.allRelationships`, `sidebar.allRelationshipsDesc`, `sidebar.tagLinked`, `sidebar.tagLinkedDesc`, `sidebar.expand`, `sidebar.collapse`, `network.searchPlaceholder` and `graphMode.entityDetails.workedAt` are **still present**.
- Given `npm run typecheck` and `npm run lint`, when both run, then both are clean at zero warnings with no new entry in either suppression file.
- Given `npm run check:components`, when it runs, then no **new** entry appears for `GraphLegend.tsx`, `KnowledgeGraphView.tsx` or `graphFilters.ts` (the command already exits non-zero on 57 unrelated pre-existing offenders).

## Spec Change Log

### 2026-07-31 — Planning pass (step-02), against baseline `69a12be1b`

Triggered by re-locating every line number after 61.6a-i/ii/iii, 61.6b and 61.6c landed. The `<intent-contract>` is preserved verbatim; four of its factual claims were falsified by investigation and are corrected in the Code Map (dead-not-live `graphFilters.ts`; the real live filter path; the wrong `showOnlyCurrentEmployment` line range; one cycle-breaking edit that is actually two).

Three scope additions, all evidence-backed:

1. **14 zero-consumer i18n keys × 2 locales + the test-setup mock.** `graphMode.filter.*` was handed to this story by name in 61.6c's Code Map ("that is the filter panel, 61.6d's"); the 8 `network.*`/`graphMode.sidebar.*` keys were ledgered to 61.6d/e by 61.6c's review (`deferred-work.md:401`); `sidebar.tags` was found adjacent and equally orphaned. Every key re-verified by call-shape grep, not filename pattern.
2. **`applyGraphFiltersWithCenter` collapses to a delegation and loses its 4th parameter.** Not discretionary: `centerNodeId` was read only by `applyTagFilter`, and an unused **last** parameter is a `@typescript-eslint/no-unused-vars` warning, which `--max-warnings=0` turns into a lint failure.
3. **A new `GraphLegend.test.tsx`.** The original spec said "a test asserting a legend click changes no filter state", which presumes a `GraphLegend` suite exists. None does — the component is entirely untested, so the file is new and the assertion has to be on rendered output (no `role="button"`, no `[aria-pressed]`) rather than on a spy.

Deliberately **not** taken, and ledgered instead: the shared `GraphFilterOptions` fields (`useExpandCollapseGraph.ts:118-124`) and the three dead branches they feed in `useGraphDeclutterDisclosure.ts:113-115`. Two test files set those fields at runtime, so removing them is a behaviour-visible test rewrite — a second, independently shippable goal that belongs with the whole-module retirement in `61-6f`.

### 2026-07-31 — Implementation pass (step-03)

Executed against `69a12be1b`. Every line number in the Code Map resolved as written — the planning pass's re-location was accurate. Four things the plan did not model, all corrected in place:

1. **`KnowledgeGraphView.tsx:36-39` — the `GraphFilterOptions` type-import becomes unused and must go.** The Code Map names `KnowledgeGraphView.tsx:38` only in Design Notes, as evidence that the _shared_ copy is the one everybody imports. But `GraphFilterOptions` had exactly one use in that file: the `useState<GraphFilterOptions | null>` for `legendFilterOverride`. Deleting the state per Group D orphans the import, and `@typescript-eslint/no-unused-vars` at `--max-warnings=0` fails the build. Collapsed the two-name `import type { GraphMirrorState, GraphFilterOptions }` to `import type { GraphMirrorState }`. Same class of defect the plan already caught for `applyGraphFiltersWithCenter`'s 4th parameter — an unused binding left behind by a deletion — just in a second file.
2. **`graphFilters.ts:6` docblock names filters that no longer exist.** "Handles relation type, employment status, job title, company, and tag filters" → "Handles relation type and employment status filters." Not in the Code Map; the plan called out the _function_ docblocks (`:69`, `:110`, `:260-263`) but not the file header.
3. **`graphFilters.test.ts:11-16` import trim is larger than "trim the import list".** Beyond dropping `removeOrphanedNodes` and `removeInsignificantHubs`, `isContact` also becomes unused — its only readers were the three tests in the `removeOrphanedNodes — relationship filter interaction` describe (`:321-366`), which the plan deletes. Import collapsed to `import { isCompany, isTag }`.
4. **The surviving `applyGraphFiltersWithCenter` test title was stale, not just its arguments.** The plan says "REWRITE `:203-212` — drop the 4th argument". The title `'applies relation type filter with center node'` describes a center node the signature no longer accepts, so it was renamed to `'applies relation type filter'` in the same edit.

**Block If outcomes:**

- _`vi.mock('…/graphFilters')` deletion turns a test red_ — **not triggered.** All 22 tests in `KnowledgeGraphView.sigma.test.tsx` stayed green after the block was removed. The plan's inertness claim held.
- _Collapsing `applyGraphFiltersWithCenter` produces a new `check:components` entry_ — **not triggered.** `npm run check:components 2>&1 | grep -E 'GraphLegend|KnowledgeGraphView|graphFilters'` produced no output. The `_centerNodeId` fallback was not needed.
- _An i18n key in Group G turns out to have a consumer_ — **not triggered, no HALT.** All 14 keys re-verified zero-consumer by two independent greps (bare-key call-shape and fully-qualified `graphMode.filter.` / `network.workedAt` forms) before any deletion. The only near-hit was `PROMOTED_RELATION_SOURCE = 'inferred'` in `RelationshipInferenceService.types.ts:38` — a backend constant, not a translation key.
- _`check:circular` does not drop to exactly 3_ — **not triggered, no HALT.** 5 → 3, and the three survivors are exactly the named backend cycles. Both `GraphLegend.tsx` import edits were required as the plan predicted.

**Near-miss survivor verification (the plan's highest-risk item).** Deletions in `en.json` / `fr.json` were applied by a script that asserts the expected key name is present on every line before removing it, then the regions were re-read and the survivors checked structurally (`node -e` path lookup, not grep) in both locales. All eight named survivors intact, plus one the plan did not name: **`graphMode.keyboard.filter`** ("Toggle filters", `:3102` pre-edit) sits immediately below the deleted `graphMode.filter` block and is a different key — it survives. `graphMode.entityDetails.workedAt` survives at `:3171`; `network.workedAt` is gone.

**Test-count reconciliation.** Baseline 39 files / 527 tests → 40 files / 516 tests. 16 tests deleted (3 `removeOrphanedNodes`, 1 center-preservation, 6 `removeInsignificantHubs`, 3 relationship-filter interaction, 1 targetEntityId cleanup, 1 `filterByJobTitle`, 1 `filterByCompany`), 5 added by the new `GraphLegend.test.tsx`. 527 − 16 + 5 = 516. ✓

**On the new `GraphLegend.test.tsx`.** `graphMode.legend.*` is absent from `tests/setup/i18n-setup.ts`, so an unmocked render would assert against i18next's missing-key fallback. The test therefore `vi.mock`s the leaf `../../../hooks/app/useTranslation` with an identity `tGraphMode`, which both keeps the assertions deterministic and proves each of the nine i18n keys is still requested by name. Inertness is proved structurally — zero `role="button"`, zero `<button>`, zero `[aria-pressed]` — plus a behavioural check that clicking all four edge-type rows leaves `container.innerHTML` byte-identical.

**No scope widening.** `useExpandCollapseGraph.ts:118-124` and `useGraphDeclutterDisclosure.ts:113-115` untouched, as ledgered for `61-6f`.

**One post-hoc correction during orchestrator verification.** `GraphLegend.test.tsx` opened with `import React from 'react';`, which is unused under the automatic JSX runtime and which none of the five comparable colocated component tests (`ViewModeToggle`, `EditableCell`, `GraphSidebar`, `CompanyInfoTab`, `EntityInfoField`) carry. Removed. It is invisible to CI — colocated tests are excluded from both `tsconfig` and ESLint — so the IDE diagnostic was the only signal. Left in place, and confirmed pre-existing repo-wide rather than introduced here: `toBeInTheDocument` reports as an unknown matcher in the same IDE pass. It is registered at runtime by `tests/setup/vitest.setup.happydom.ts` (`import '@testing-library/jest-dom/vitest'`) and used by those same five sibling suites with no extra type import, so the gap is in the IDE's tsconfig coverage of colocated tests, not in this file.

## Review Triage Log

### 2026-07-31 — Review pass

- intent_gap: 0
- bad_spec: 0
- patch: 8: (high 0, medium 1, low 7)
- defer: 2: (high 0, medium 1, low 1)
- reject: 1
- addressed_findings:
  - `[medium]` `[patch]` **Nothing in the repo proved the nine `graphMode.legend.*` keys exist — in a story whose headline risk is deleting the wrong key.** The new suite `vi.mock`s `tGraphMode` to the identity function, so `getByText('legend.contact')` asserts the key _name_, not its existence; and no other gate covers it (`tests/setup/i18n-setup.ts` has no `graphMode.legend` block at all, `locale-parity.test.ts` compares en↔fr rather than source↔locale, and `validate-i18n --scan-source` is not in CI and already carries 72 pre-existing misses). A future story could delete `graphMode.legend.contact` from both locales with every gate green and the legend rendering the literal string. Added an `it.each` block resolving all nine keys against the real `en.json` and `fr.json`. **Verified mutation-proof rather than assumed:** deleting `graphMode.legend.contact` from `en.json` makes exactly that test fail (`1 failed | 14 passed`); restoring returns the suite to 15 passed.
  - `[low]` `[patch]` **The test presented as the headline-AC proof could not fail for the regression it named.** Both the change log and the test docblock called the byte-identical-`innerHTML` click check a behavioural proof of inertness. It is not: every render passes no `onFilterChange`, and under exactly those props the _old_ component also produced identical HTML (`handleEdgeTypeClick` early-returns on `if (!onFilterChange)`, and `isEdgeTypeActive` is statically `false` when `activeRelationTypes` is empty). Demoted to an explicitly-labelled smoke test and replaced with a check that genuinely discriminates: the rows carry no `cursor-*` affordance class (the retired `<button>` always set `cursor-pointer` or `cursor-default`), no `role`, no `tabindex`. The docblock now states which assertions discriminate and which do not.
  - `[low]` `[patch]` **`applyGraphFiltersWithCenter`'s new docblock invented call sites.** "kept for call sites that used to pass a center node" — there are none, in this revision or any other; the module has had no production importer since 61.6a-ii, which the spec's own Design Notes state. Rewritten to say the module is production-dead, retained only because this story's contract forbids deleting it, and ledgered for `61-6f`.
  - `[low]` `[patch]` **`expect(Object.keys(ENTITY_COLORS)).toHaveLength(8)` pinned a non-contract.** All four consumers index with a fallback (`ENTITY_COLORS[x] || '#64748b'`) and are indifferent to cardinality, so adding a legitimate entity colour would have reddened a legend-_inertness_ suite for an unrelated reason. The title also promised something about "its five consumers" and asserted nothing of the sort. Replaced with an assertion that the three types the legend actually renders resolve to colours.
  - `[low]` `[patch]` **The click target was coupled to markup depth.** `getByText(label).parentElement` resolves the row only because the label sits exactly one level deep; wrapping the span would silently retarget the click. Switched to `.closest('div')`.
  - `[low]` `[patch]` **`LegendContent`'s prop type degenerated to `{}`.** After the two prop deletions, `Omit<GraphLegendProps, 'standalone' | 'className'>` evaluated to the empty object on a component that already takes no arguments — a leftover of this diff, and against the contract's own "every deletion is a deletion, no shims". Collapsed to `React.FC`.
  - `[low]` `[patch]` **The rewritten test header pointed readers at a symbol they cannot import.** It listed `applyEmploymentStatusFilter` as a unit under test; that function is module-private and is reached only through `applyGraphFilters`. Corrected, with an explicit note that the private helpers are exercised through the exports.
  - `[low]` `[patch]` **A deletion left its inputs behind.** The `employmentDetails: { jobTitle: … }` fields in the surviving `employment filter` fixtures had exactly one reader — the `filterByJobTitle` test this story deletes. Removed; the surviving assertion reads only `data.isCurrent`. (`co2`/`Logitech` is retained — edge `e2` still targets it.)

**Deferred (2).** Both appended to `deferred-work.md`. (1) The **shared** `GraphFilterOptions` (`useExpandCollapseGraph.ts:118-124`) still advertises `filterByJobTitle`/`filterByCompany`/`filterByTag`, and `useGraphDeclutterDisclosure` still returns `true` for them — found independently by both reviewers, who supplied a concrete failure scenario the planning pass had not: a caller passing `filterByTag` typechecks, flips `filtersActive`, and makes the hidden-count chip tell the user to adjust a filter that filters nothing. Deliberately scoped out (removing the fields is a behaviour-visible rewrite of two test files) and already assigned to `61-6f`. (2) The filter panel is half-retired: this story deleted `graphMode.filter.*`, but `toggleGraphFilter`, `graphMode.filterPanelOpen` and the whole zero-consumer `graphMode.keyboard` block survive — including `keyboard.filter` ("Toggle filters"), advertising a shortcut for a panel whose labels just went. Pre-existing zero-caller surface, never assigned to 61.6d.

**Rejected (1).** "`applyGraphFilters` with a relation filter that is neither exactly `['works_at']` nor `['tagged_with']` now leaves edgeless hub nodes, because `removeOrphanedNodes` is gone." `removeOrphanedNodes` was never called from `applyGraphFilters` — it was a separate export — so deleting it changed that function's behaviour in no way, and the function itself has zero production callers. The finding describes pre-existing behaviour of dead code as a regression.

Also examined and found NOT to be findings of this diff: the removed `vi.mock('…/graphFilters')` (inert at both revisions — no production module imports `graphFilters`); en/fr parity after 14 deletions (exact, 0 keys on either side only); `graphMode.sidebar.allRelationships` and `graphMode.entityDetails.workedAt` surviving their near-miss neighbours; the `aria-pressed` at `tests/e2e/pages/GraphModePage.ts:158` (it targets the mode toggle, not the legend); and `filterOptions` memo churn (`relationsForMode` returns module-level arrays, so the narrowed memo cannot destabilise `graphRevision`).

## Design Notes

**Block If (execution guards — HALT with status `blocked` rather than improvising):**

- If deleting the `vi.mock('…/graphFilters')` block turns **any** test in `KnowledgeGraphView.sigma.test.tsx` red: do **not** halt — restore the block verbatim minus the two deleted exports, and record the reason. (It should be inert: nothing in that test's module graph imports `graphFilters`.)
- If collapsing `applyGraphFiltersWithCenter` to a delegation produces a **new** `check:components` or Sonar duplicate-block entry: do **not** halt — fall back to keeping the full body with the parameter renamed `_centerNodeId`, and record the reason.
- If any i18n key in Group G turns out to have a consumer this plan did not name, **HALT** — the grep evidence is then wrong and the deletion set needs re-deriving.
- If `check:circular` does not drop to exactly 3 after both `GraphLegend.tsx` import edits, **HALT** — a third path into the cycle exists that this plan did not model.

**The whole module is dead, and that changes what "success" means here.** `graphFilters.ts` (304 lines, 4 exports + 6 private helpers) has no production importer. Its only real consumer is its own 578-line unit test; the one other reference, the `vi.mock` in `KnowledgeGraphView.sigma.test.tsx`, stubs every export with a pass-through, so even that test never executes the real logic. Two independent facts confirm the module is not the live filter: `KnowledgeGraphView.tsx` has no `./graphFilters` import at all, and `applyMinConnectionsFilter`'s own doc comment (`useExpandCollapseGraph.helpers.ts:289-294`) states the relation-type filter "stays a **render-layer** lens applied by the Sigma `nodeReducer`". So this story removes cost, not behaviour — nothing a user can see changes in `graphFilters.ts`. The one **user-visible** change in the whole story is the legend becoming inert.

**Why the unused parameter is a build break, not a nit.** `eslint.config` sets `@typescript-eslint/no-unused-vars` to `warn` with `argsIgnorePattern: '^_'` and the default `args: 'after-used'`. `centerNodeId` is the **last** parameter of `applyGraphFiltersWithCenter`, so once `applyTagFilter` — its only reader — is gone, it is reported; `npm run lint` runs at `--max-warnings=0`. Delegating and dropping the parameter is also the honest signature: after the tag filter dies, the two functions' bodies are character-identical, so keeping both full bodies would ship a ~20-line duplicate block whose name promises behaviour it no longer has.

**Two cycles, two edges — do not stop after one.** madge reports 5 cycles at HEAD; `GraphLegend.tsx` is named in 4 and 5:

```
4) useGraphSeed.ts > GraphLegend.tsx > useExpandCollapseGraph.ts
5) hooks/index.ts > hooks/domain/index.ts > useGraphSeed.ts > GraphLegend.tsx
```

Both are entered through `useGraphSeed.ts:12`, which imports `ENTITY_COLORS` from `GraphLegend.tsx` — an edge that **stays** (the contract keeps that export). Cycle 4 closes through `GraphLegend.tsx:12` (`GraphFilterOptions` from `useExpandCollapseGraph`); cycle 5 closes through `GraphLegend.tsx:11` (the `'../../hooks'` barrel). Deleting the props removes only `:12`. The `:11` barrel→leaf swap is a separate, equally load-bearing edit — which is why the contract lists it as "additionally", and why an implementer who treats it as optional polish ships 4 cycles, not 3.

**`GraphFilterOptions` is defined twice, identically** — `graphFilters.ts:13-19` and `useExpandCollapseGraph.ts:118-124`. Every cross-file importer (`GraphLegend.tsx:12`, `KnowledgeGraphView.tsx:38`, `SigmaGraphCanvas.tsx:26`, `useGraphDeclutterDisclosure.ts:22`) uses the `useExpandCollapseGraph` copy; the `graphFilters.ts` copy is consumed only inside its own file. Trimming three fields from the local copy therefore affects nothing outside that file, and the shared copy is deliberately left intact for `61-6f`.

**What `61-6f` inherits, widened by this pass.** Beyond the 12 remaining orphaned symbols already at `deferred-work.md:346`: (a) the whole of `graphFilters.ts` and its 578-line test, now further reduced but still production-dead; (b) the three `GraphFilterOptions` fields in `useExpandCollapseGraph.ts:118-124`; (c) the three unreachable branches in `useGraphDeclutterDisclosure.ts:113-115` plus the two test files that set those fields. Taken together these are one coherent story — "retire the dead filter subsystem" — which is exactly why they are not split across 61.6d.

## Verification

**Commands:**

- `npm run typecheck` -- exit 0. ⚠️ `tsconfig` **excludes test files**, so this validates no test edit; the vitest runs below are the only gate for those.
- `npm run lint` -- exit 0 at `--max-warnings=0`; no new entry in `eslint-suppressions.json` or `eslint-suppressions.complexity.json` (neither names any file this story touches today). Do **not** run `lint:prune`.
- `node -e "JSON.parse(require('fs').readFileSync('src/renderer/src/i18n/locales/en.json'));JSON.parse(require('fs').readFileSync('src/renderer/src/i18n/locales/fr.json'))"` -- exit 0 (catches any comma damage).
- `npx vitest run tests/unit/architecture/locale-parity.test.ts` -- green (en/fr stay symmetric).
- `npx vitest run src/renderer/src/components/RelationshipGraph tests/unit/renderer tests/unit/components/RelationshipGraph` -- **baseline at `69a12be1b` is 39 files / 527 tests, all green** — must stay green, plus the new `GraphLegend.test.tsx`. (Do not pass `--reporter=basic`; it does not exist in vitest 4.1.8 and fails at startup.)
- `npm run check:circular` -- **3** cycles; neither names `GraphLegend.tsx`.
- `npm run check:components 2>&1 | grep -E 'GraphLegend|KnowledgeGraphView|graphFilters'` -- no output.
- The AC greps, verbatim.

**Known pre-existing red, not caused by this story:** `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` — 2 failed / 13 passed (`bumps layoutVersion and un-hides seeds without overwriting positions`, `takes the explicit viewMode over the relation-type filter`). Ledgered at `deferred-work.md:317-319` since 61.6b. That file is outside the run paths above; if it is run, expect exactly those two failures and no more.

**Manual checks (if no CLI):**

- Open `/network` and graph mode; click each legend edge-type row. Expect: no cursor change, no background highlight, no change to the rendered graph, and no `aria-pressed` attribute in the inspected DOM.

## Auto Run Result

Status: **done**

**Change.** The graph legend is now purely informational: each edge-type row is a plain `<div>` instead of a `<button>` with `onClick`/`aria-pressed`/active styling. The mechanism behind it is deleted, not disabled — `EDGE_TYPE_FILTER`, `isEdgeTypeActive`, `handleEdgeTypeClick`, the `filterOptions`/`onFilterChange` props, and `KnowledgeGraphView`'s `legendFilterOverride` state and its memo branch are gone. Alongside it, three never-passed filter props (`filterByJobTitle`/`filterByCompany`/`filterByTag`) and the dead paths they fed in `graphFilters.ts` are removed, and 14 zero-consumer i18n keys are deleted from both locales. Two `GraphLegend.tsx` import edits take the madge count from **5 cycles to 3**. The only user-visible change is the inert legend; everything else is cost removal from code no production path reached.

**Files changed**

- `GraphLegend.tsx` — click-to-filter stripped; barrel→leaf `useTranslation`; `GraphFilterOptions` type-import dropped (−67/+21)
- `KnowledgeGraphView.tsx` — legend override + 3 dead props deleted, filter memo collapsed to its unconditional branch (−52/+5)
- `graphFilters.ts` — 2 dead exports, 3 private helpers and their call sites deleted; `applyGraphFiltersWithCenter` collapsed to a delegation without its unused 4th parameter (304 → 110 lines)
- `en.json` / `fr.json` — 14 zero-consumer keys each (`graphMode.filter.*`, 6 × `graphMode.sidebar.*`, 3 × `network.*`)
- `tests/setup/i18n-setup.ts` — matching mock entries
- `__tests__/graphFilters.test.ts` — dead-code tests removed, one call rewritten, header and fixtures corrected (578 → 397 lines)
- `KnowledgeGraphView.sigma.test.tsx` — inert `vi.mock('…/graphFilters')` removed
- `__tests__/GraphLegend.test.tsx` — **NEW**, 15 tests; the component had no test at all before
- `deferred-work.md` — 2 entries closed, 1 updated, 2 appended

**Review.** 0 intent gaps, 0 spec defects. 8 patches applied (1 medium, 7 low), 2 deferred, 1 rejected. The medium was a real coverage hole: nothing in the repo proved the legend's nine i18n keys exist, in a story whose main risk is deleting the wrong key — closed with an `it.each` guard verified mutation-proof. Five of the eight patches were test-quality fixes in the new suite, including one test that was presented as behavioural proof but passed identically against the pre-change component.

**Verification.** `typecheck` exit 0 · `lint` exit 0 at `--max-warnings=0`, both suppression files unchanged · both locale files parse · `locale-parity` 9/9 · **`check:circular` 3 cycles, down from 5, none naming a touched file** · `check:components` no entry for any touched file · all AC greps zero hits · i18n verified structurally by path lookup (not grep): 14/14 keys absent from both locales, 19/19 named survivors present in both · targeted suites **40 files / 526 tests green** · broad sweep (`src/renderer/src`, `tests/unit/{stores,hooks,architecture}`) **143 files / 2580 tests green**.

**Residual risks.**

1. Two tests remain red in `src/renderer/src/hooks/domain/__tests__/useExpandCollapseGraph.test.ts` (`:320`, `:377`). Pre-existing since 61.6b, confirmed identical at baseline, ledgered at `deferred-work.md:317-319` — not touched by this story.
2. `graphFilters.ts` is now 110 lines of production-dead code retained only because this story's contract forbids deleting it. Its whole-module retirement, the shared `GraphFilterOptions` fields and the unreachable branches in `useGraphDeclutterDisclosure` are ledgered for a `61-6f`.
3. No e2e run. No e2e test references the legend (`grep -rn "legend" tests/e2e` → zero), so exposure is low, but Epic 61 as a whole still owes a `test:e2e` pass before merge.
4. Colocated test files are excluded from both `tsconfig` and ESLint, so the new suite is gated only by vitest. Its assertions were checked against IDE diagnostics by hand, and the i18n guard was mutation-tested.
