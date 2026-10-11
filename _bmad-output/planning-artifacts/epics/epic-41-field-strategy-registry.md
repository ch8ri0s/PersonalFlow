---
epicNumber: 41
title: 'Field-Strategy Registry Refactor'
status: 'superseded' # retired 2026-07-06 — absorbed into Epic 52.5 (per-field survivorship computed at read; 52.5 explicitly absorbs story 41.1 if unbuilt, which it is). Story 41.4's manual-resolve UI concern carries into Epic 52.6.
dependencies: []
sourceFile: 'epics-observation-sourced.md'
---

## Epic 41: Field-Strategy Registry Refactor

When two sources disagree on a field, the rule that decides who wins is one place in the codebase, named after what it does (`single` / `multi` / `manual`), and unit-tested per strategy. A maintainer changing how `emails` merge does it in one file, not by tracing through 447 lines of `GoldenRecordBuilder`.

**FRs covered:** FR-OS5, FR-OS6

### Story 41.1: Define Field-Strategy Registry & Three Built-in Strategies

As a PersonalFLOW maintainer,
I want a field-strategy registry with three built-in strategies (`single`, `multi`, `manual`),
So that merge logic has a single dispatch point and adding or changing a strategy is a one-file change.

**Acceptance Criteria:**

**Given** a new module `src/services/kg/workflows/deduplication/merge/strategies/` exists
**When** the story ships
**Then** it contains: `FieldStrategy.types.ts`, `SingleValueStrategy.ts`, `MultiValueStrategy.ts`, `ManualResolveStrategy.ts`, `FieldStrategyRegistry.ts`, and an `index.ts` barrel

**Given** the `FieldStrategy` interface
**When** implemented by a concrete strategy
**Then** it exposes exactly: `name: 'single' | 'multi' | 'manual'` and `merge(candidates: FieldCandidate[]): MergeOutcome`, where `FieldCandidate = { value, source, observedAt, confidence }` and `MergeOutcome = { winner: FieldCandidate | null, runners_up: FieldCandidate[], needs_manual: boolean }`

**Given** `SingleValueStrategy.merge` is called with N candidates
**When** it picks a winner
**Then** it applies the existing `GoldenRecordBuilder` rules: source priority (`manual > import > api > sync`) → recency (newer `observedAt` wins) → completeness (non-null wins), producing the same output as the current inline logic for the same inputs

**Given** `MultiValueStrategy.merge` is called with N candidates
**When** it returns
**Then** `winner` is null and `runners_up` contains the de-duplicated union of all candidate values keyed by `(value, source)` — every source contribution is preserved

**Given** `ManualResolveStrategy.merge` is called with 2+ candidates that disagree
**When** it returns
**Then** `needs_manual` is `true`, `winner` is null, and `runners_up` contains all candidates in source-priority order

**Given** `ManualResolveStrategy.merge` is called with 1 candidate or with N candidates that all agree
**When** it returns
**Then** `needs_manual` is `false` and `winner` is set

**Given** a `FieldStrategyRegistry` instance
**When** `.resolve(fieldName)` is called
**Then** it returns the strategy mapped to that field from a static lookup table: `first_name/last_name/birthday/title/company → single`, `emails/phones/tags/urls → multi`, `bio/notes → manual`, unknown fields default to `single`

**Given** unit tests for each of the three strategies
**When** the test suite runs
**Then** each strategy has tests for: single-source case, two-source agreement case, two-source conflict case, missing-value case

**Requirements covered:** FR5, NFR6

### Story 41.2: Refactor GoldenRecordBuilder to Dispatch Through Registry

As a PersonalFLOW maintainer,
I want `GoldenRecordBuilder.build` to dispatch every per-field merge decision through the `FieldStrategyRegistry`,
So that the 447-line `GoldenRecordBuilder` becomes a thin orchestrator and changing a merge rule is a one-file change instead of a trace through inline branches.

**Acceptance Criteria:**

**Given** `GoldenRecordBuilder.build` is called with a set of merge candidates
**When** it decides each field's winner
**Then** it calls `registry.resolve(fieldName).merge(candidates)` instead of using inline source-priority/recency/completeness logic

**Given** a `MergeOutcome` with `needs_manual: true`
**When** `GoldenRecordBuilder` processes it
**Then** the field is flagged in the `MergeResult` (extend the existing type with `unresolvedFields: Array<{ field: string, candidates: FieldCandidate[] }>`) so downstream consumers can surface it

**Given** the pre-existing `GoldenRecordBuilder` test suite
**When** run against the refactored implementation
**Then** every existing test passes without modification for `single` and `multi` strategy fields

**Given** a new end-to-end test that merges two entities with mixed single/multi/manual field conflicts
**When** the test runs
**Then** `unresolvedFields` is populated for every `manual` field with a real conflict and empty for all other fields

**Given** the refactor is complete
**When** a maintainer runs `wc -l src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts`
**Then** the file is meaningfully shorter than its starting 447 lines (target: < 200 lines; smoke check that dispatch actually replaced inline logic)

**Given** no production read path depends on `GoldenRecordBuilder` being synchronous
**When** the refactor lands
**Then** the method signature is unchanged (still returns `MergeResult` synchronously) — no caller is forced to update

**Requirements covered:** FR6, NFR4

### Story 41.3: Lock Down Strategy Behavior with Golden-Master Tests

As a PersonalFLOW maintainer,
I want a golden-master test suite that captures the current merge behavior as fixtures,
So that future changes to the strategy registry cannot silently alter merge semantics without a failing test.

**Acceptance Criteria:**

**Given** a new test fixture directory at `tests/fixtures/merge-golden-master/`
**When** the fixtures are generated
**Then** each fixture file is a JSON document with `{ candidates: FieldCandidate[], fieldName: string, expectedOutcome: MergeOutcome }` and there are at least 15 fixtures covering: all three strategies, every source priority pair, recency tiebreakers, completeness tiebreakers, single-candidate inputs, empty inputs, and any known-production-bug regression cases from git history

**Given** the golden-master test file
**When** the test suite runs
**Then** it loads every fixture, runs it through the registry, and asserts deep equality with `expectedOutcome`

**Given** a fixture's expected outcome changes
**When** a maintainer updates it
**Then** the update is a visible, reviewable diff in git — not hidden behind dynamic generation

**Given** the golden-master tests exist
**When** a future PR changes any strategy
**Then** any semantic change fails at least one fixture, forcing an explicit decision to update the fixture

**Given** the test suite is run as part of CI
**When** the golden-master tests execute
**Then** they complete in < 500ms total (pure-function tests with no I/O)

**Requirements covered:** NFR6

### Story 41.4: Manual-Resolve UI for Conflicting Fields

As a PersonalFLOW user merging two contacts where `bio` or `notes` differ in ways the system can't auto-resolve,
I want to see both candidate values side-by-side and pick one (or edit a combined value),
So that no free-form text content is ever silently discarded during a merge.

**Acceptance Criteria:**

**Given** a merge produces a `MergeResult` with a non-empty `unresolvedFields` array
**When** the Merge Field Comparison UI (`src/renderer/src/components/ContactIntelligence/components/MergeFieldComparison.tsx`) renders
**Then** each unresolved field displays both candidate values in a side-by-side panel with radio buttons to select which to keep, plus an "Edit combined" affordance opening a textarea seeded with both values joined by a separator

**Given** the user selects a candidate or submits an edited combined value
**When** they confirm the merge
**Then** the chosen value is written to the entity and a provenance row is upserted to `entity_field_provenance` with `source = 'manual'` and `set_at = Date.now()` (consistent with Story 39.1)

**Given** the user has not resolved every field in `unresolvedFields`
**When** they click the confirm button
**Then** the button is disabled and a clear inline message lists which fields still need resolution (via translation keys)

**Given** the merge is confirmed with manual resolutions
**When** an observation is emitted for the merge (per Epic 40)
**Then** the observation for each manually-resolved field carries `source = 'manual'` — not the original source of either candidate

**Given** the UI is keyboard-accessible
**When** a user navigates with Tab and selects candidates with Space
**Then** focus moves through unresolved fields in document order and the selected radio is announced by the screen reader

**Given** the UI uses i18n
**When** any user-facing string is rendered
**Then** it comes from a translation key via `useTranslation()` — no hardcoded literals

**Given** unit and integration tests for the manual-resolve flow
**When** the test suite runs
**Then** there are tests for: (a) rendering with one unresolved field, (b) rendering with multiple unresolved fields, (c) confirm button disabled until all resolved, (d) selecting a candidate writes the correct provenance row, (e) editing a combined value writes `source = 'manual'`, (f) keyboard navigation

**Requirements covered:** FR6 (UI side of the `needs_manual` signal from Story 41.2), UX-DR1 (source badge for manually-resolved fields shows `Manual`)
**Depends on:** Story 39.1 (provenance persistence) and Story 41.2 (`unresolvedFields` in `MergeResult`). Without either, this story cannot ship.

---
