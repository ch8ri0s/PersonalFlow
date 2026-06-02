# Story 41.2: Refactor GoldenRecordBuilder to Dispatch Through Registry

Status: ready-for-dev

## Story

As a PersonalFLOW maintainer,
I want `GoldenRecordBuilder.build` to dispatch every per-field merge decision through the `FieldStrategyRegistry`,
so that the 530-line `GoldenRecordBuilder` becomes a thin orchestrator and changing a merge rule is a one-file change.

## Acceptance Criteria

1. **[FR6]** `GoldenRecordBuilder.build` calls `registry.resolve(fieldName).merge(candidates)` instead of inline source-priority/recency/completeness logic.

2. **[FR6]** `MergeResult` is extended with `unresolvedFields: Array<{ field: string, candidates: FieldCandidate[] }>` — populated for every field where `MergeOutcome.needs_manual === true`.

3. **[NFR4]** All pre-existing `GoldenRecordBuilder` unit tests pass without modification for `single` and `multi` strategy fields.

4. **[FR6]** A new end-to-end test merges two entities with mixed single/multi/manual field conflicts — `unresolvedFields` is populated for every `manual` field with a real conflict and empty for all others.

5. **[FR6]** After refactoring, `wc -l src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts` returns < 200 lines (currently 530 — target confirms inline logic was truly extracted, not just indirected).

6. **[NFR4]** The `build` method signature is unchanged: `build(candidates: MergeCandidate[]): MergeResult` — no callers need to update.

## Tasks / Subtasks

- [ ] Task 1: Extend `MergeResult` type (AC: #2)
  - [ ] Add `unresolvedFields: Array<{ field: string; candidates: FieldCandidate[] }>` to `MergeResult` interface in `GoldenRecordBuilder.ts`
  - [ ] Initialize as empty array on every path; populate when `needs_manual: true`

- [ ] Task 2: Inject `FieldStrategyRegistry` into `GoldenRecordBuilder` (AC: #1)
  - [ ] Add `private registry: FieldStrategyRegistry` constructor param (optional, default to `new FieldStrategyRegistry()`)
  - [ ] Replace `selectBestValue` inline logic with `this.registry.resolve(field).merge(candidates)`

- [ ] Task 3: Delete extracted private methods (AC: #5)
  - [ ] Remove: `sortByPriority`, `selectBestValue`, `isEmpty`, `valuesEqual`, `calculateFieldConfidence`, `isArrayField`, `isNestedObject`, `mergeArrayField`, `mergeNestedObject`, `mergeObjectProperties` — these all move to the strategies
  - [ ] Keep: `build`, `buildSingleFieldSources`, `buildSingleFieldConfidence`, `collectAllFields`

- [ ] Task 4: Verify line count and run tests (AC: #3, #4, #5)
  - [ ] `wc -l src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts` → must be < 200
  - [ ] `npm run test:unit` → all existing tests pass
  - [ ] Add new integration test for `unresolvedFields`

## Dev Notes

### Architecture Constraints

- **`MergeCandidate` → `FieldCandidate` mapping**: `GoldenRecordBuilder` uses `MergeCandidate = { id, properties, source, updatedAt }`. The strategies use `FieldCandidate = { value, source, observedAt, confidence }`. The bridge: for each field in candidate.properties, create `FieldCandidate { value: candidate.properties[field], source: toRecordSource(candidate.source), observedAt: candidate.updatedAt, confidence: 1.0 }`.
- **`MultiValueStrategy` output → fieldSources**: `MultiValueStrategy` returns `winner: null`. Map this to `fieldSources[field] = runners_up[0]?.source ?? ''` and `fieldConfidence[field] = 1.0` for backward compat.
- **Incremental approach**: First pass — just extract `selectBestValue` to call the registry. Second pass — delete the now-dead private methods once tests green.
- **No callers of `unresolvedFields` yet** — Story 41.4 will consume it. The field must be present in `MergeResult` but nothing breaks if it's empty.

### `MergeResult` Extension

```typescript
// Before (in GoldenRecordBuilder.ts):
export interface MergeResult {
  goldenRecord: { id: string; properties: Record<string, unknown> };
  mergedIds: string[];
  fieldSources: Record<string, string>;
  fieldConfidence: Record<string, number>;
}

// After:
export interface MergeResult {
  goldenRecord: { id: string; properties: Record<string, unknown> };
  mergedIds: string[];
  fieldSources: Record<string, string>;
  fieldConfidence: Record<string, number>;
  unresolvedFields: Array<{ field: string; candidates: FieldCandidate[] }>;
}
```

### References

- Epic spec: `_bmad-output/planning-artifacts/epics/epic-41-field-strategy-registry.md`
- `GoldenRecordBuilder.ts`: `src/services/kg/workflows/deduplication/merge/GoldenRecordBuilder.ts` (530 lines — target < 200)
- Strategy registry (from Story 41.1): `src/services/kg/workflows/deduplication/merge/strategies/`
- Existing tests: `tests/unit/services/kg/workflows/deduplication/`

## Dev Agent Record

### Agent Model Used

claude-opus-4-7

### Debug Log References

### Completion Notes List

### File List
