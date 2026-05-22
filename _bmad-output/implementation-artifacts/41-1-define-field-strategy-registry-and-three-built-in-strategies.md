# Story 41.1: Define Field-Strategy Registry & Three Built-in Strategies

Status: ready-for-dev

## Story

As a PersonalFLOW maintainer,
I want a field-strategy registry with three built-in strategies (`single`, `multi`, `manual`),
so that merge logic has a single dispatch point and adding or changing a strategy is a one-file change.

## Acceptance Criteria

1. **[FR5]** A new module `src/services/kg/workflows/deduplication/merge/strategies/` contains: `FieldStrategy.types.ts`, `SingleValueStrategy.ts`, `MultiValueStrategy.ts`, `ManualResolveStrategy.ts`, `FieldStrategyRegistry.ts`, and an `index.ts` barrel.

2. **[FR5]** The `FieldStrategy` interface exposes exactly: `name: 'single' | 'multi' | 'manual'` and `merge(candidates: FieldCandidate[]): MergeOutcome`, where `FieldCandidate = { value, source, observedAt, confidence }` and `MergeOutcome = { winner: FieldCandidate | null, runners_up: FieldCandidate[], needs_manual: boolean }`.

3. **[FR5]** `SingleValueStrategy.merge` applies source priority (`manual > import > api > sync`) → recency (`observedAt`) → completeness (non-null wins), producing the same output as current `GoldenRecordBuilder` inline logic for the same inputs.

4. **[FR5]** `MultiValueStrategy.merge` returns `winner: null` and `runners_up` containing the de-duplicated union of all candidate values keyed by `(value, source)`.

5. **[FR5]** `ManualResolveStrategy.merge` returns `needs_manual: true, winner: null, runners_up: all candidates in source-priority order` when called with 2+ candidates that disagree; returns `needs_manual: false, winner: <the candidate>` when called with 1 candidate or N candidates that all agree.

6. **[FR5]** `FieldStrategyRegistry.resolve(fieldName)` returns the mapped strategy: `first_name/last_name/birthday/title/company → single`, `emails/phones/tags/urls → multi`, `bio/notes → manual`, unknown fields default to `single`.

7. **[NFR6]** Each strategy has unit tests for: single-source case, two-source agreement case, two-source conflict case, missing-value/empty-array case.

## Tasks / Subtasks

- [ ] Task 1: Define types in `FieldStrategy.types.ts` (AC: #2)
  - [ ] `FieldCandidate` interface: `{ value: unknown; source: RecordSource; observedAt: Date; confidence: number }`
  - [ ] `MergeOutcome` interface: `{ winner: FieldCandidate | null; runners_up: FieldCandidate[]; needs_manual: boolean }`
  - [ ] `FieldStrategy` interface: `{ name: 'single' | 'multi' | 'manual'; merge(candidates: FieldCandidate[]): MergeOutcome }`
  - [ ] Import `RecordSource` from `GoldenRecordBuilder.ts` (re-export it from the barrel)

- [ ] Task 2: Implement `SingleValueStrategy` (AC: #3)
  - [ ] Source priority ordering: `manual=0, import=1, api=2, sync=3` (lower index = higher priority)
  - [ ] Tiebreaker 1: more recent `observedAt` wins
  - [ ] Tiebreaker 2: non-null/non-empty `value` wins
  - [ ] Returns `{ winner: <picked>, runners_up: <rest>, needs_manual: false }`

- [ ] Task 3: Implement `MultiValueStrategy` (AC: #4)
  - [ ] De-duplicate by `JSON.stringify(value) + source`
  - [ ] Returns `{ winner: null, runners_up: <deduped union>, needs_manual: false }`

- [ ] Task 4: Implement `ManualResolveStrategy` (AC: #5)
  - [ ] If 0 or 1 candidates: set `winner`, `needs_manual: false`
  - [ ] If all candidates agree (same `value`): set `winner` to highest-priority candidate, `needs_manual: false`
  - [ ] Otherwise: `needs_manual: true`, `winner: null`, `runners_up` sorted by source priority

- [ ] Task 5: Implement `FieldStrategyRegistry` (AC: #6)
  - [ ] Static field→strategy map (see field lists in AC)
  - [ ] `.resolve(fieldName: string): FieldStrategy` — returns the mapped strategy or `SingleValueStrategy` as default

- [ ] Task 6: Write unit tests (AC: #7)
  - [ ] `tests/unit/services/kg/workflows/deduplication/merge/strategies/SingleValueStrategy.test.ts`
  - [ ] `tests/unit/services/kg/workflows/deduplication/merge/strategies/MultiValueStrategy.test.ts`
  - [ ] `tests/unit/services/kg/workflows/deduplication/merge/strategies/ManualResolveStrategy.test.ts`

## Dev Notes

### Architecture Constraints

- **New directory only — no changes to `GoldenRecordBuilder.ts` in this story**: The registry is purely additive in Story 41.1. Story 41.2 wires it in.
- **`RecordSource` reuse**: Import from `GoldenRecordBuilder.ts` (it's already defined there as `'manual' | 'import' | 'api' | 'sync'`). Do not redefine it.
- **`MergeSource` vs `RecordSource`**: `MergeSource` (from `src/types/merge-source.ts`) includes `apple_contacts/gmail/linkedin/csv` — the strategy layer uses `RecordSource` only (the 4-value subset).
- **SPDX header on all new files**.
- **No ESLint `max-lines` issues**: each strategy file should be < 80 non-blank lines.

### File Layout

```
src/services/kg/workflows/deduplication/merge/strategies/
  FieldStrategy.types.ts
  SingleValueStrategy.ts
  MultiValueStrategy.ts
  ManualResolveStrategy.ts
  FieldStrategyRegistry.ts
  index.ts
```

### `SingleValueStrategy` Priority

Mirror the priority array from `DEFAULT_DEDUP_CONFIG.merge.sourcePriority` at `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts` — do NOT hardcode a separate array. Import and use it so both places stay in sync.

### References

- Epic spec: `_bmad-output/planning-artifacts/epics/epic-41-field-strategy-registry.md`
- `GoldenRecordBuilder.ts`: `src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts` (source priority logic to replicate)
- `DEFAULT_DEDUP_CONFIG`: `src/services/kg/workflows/deduplication/config/DeduplicationConfig.ts`
- Story 41.2 (wiring): depends on this story

## Dev Agent Record

### Agent Model Used

claude-opus-4-7

### Debug Log References

### Completion Notes List

### File List
