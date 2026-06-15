# Story 48.3: Gate the Inference Tier on Structural Coverage

Status: ready-for-dev

## Story

As a developer,
I want the inference tier to run only for relations the structural tier could not establish, and never to overwrite a structural relation,
so that the AI infers only what is genuinely ambiguous and authoritative facts are protected.

## Acceptance Criteria

1. **AC1 — Inference skips structurally-covered relation types.**
   Before persisting an inferred relation, `RelationshipInferenceService` (or its `promoteInferred` path) checks whether a structural relation of the same `(from_entity_id, to_entity_id, relation_type)` already exists with `tier = 'structural'`.
   If it does, the inferred relation is discarded (not persisted) and a `debug`-level log entry is written: `"Inference skipped: structural relation already covers (from, to, type)"`.

2. **AC2 — Inference never overwrites a structural relation via `updateRelation`.**
   The relation-persistence path (called from `promoteInferred`) guards against updating a `tier = 'structural'` relation's `confidence`, `source`, or `tier` to a lower-trust value.
   If `promoteInferred` resolves to an existing `structural` relation (idempotent re-confirm path per `PromoteInferredResult.already_existed`), it returns `already_existed: true` and makes no writes. The structural relation is unchanged.

3. **AC3 — Inferred relations that pass the guard are persisted with `tier = 'inferred'`.**
   When `promoteInferred` creates a new `met_at` relation (the current slice's only promoted type), it passes `tier: 'inferred'` to `createRelation`.
   The existing `PROMOTED_RELATION_SOURCE = 'inferred'` constant is preserved as the `source` field; `tier` is the new, orthogonal discriminator.

4. **AC4 — Inference tier gate does not block import success.**
   The gate check (a DB read via `relationExists`) is added inside the inference code path, not the structural path. If the gate check itself throws (e.g., DB busy), inference is deferred/skipped with a single `warn` log — the import or background job that triggered inference reports success.

5. **AC5 — AI provider unavailability still leaves structural relations intact.**
   A degradation test: mock the AI provider as unavailable → structural relations created by Story 48.2 remain present in the DB → inference is deferred/skipped → import result is success. (This test may already be partially covered by Story 48.2's AC6; extend or reuse it here with the gate logic in place.)

6. **AC6 — Unit tests.**
   - Structural-covered type: inference returns without persisting a new relation.
   - Uncovered type (e.g., `reports_to`): inference proceeds and persists with `tier: 'inferred'`.
   - Overwrite guard: `promoteInferred` called for a pair that already has a structural `works_at` → returns `already_existed: true`, no writes.
   - `npm run typecheck` and `npm run lint` pass clean.

## Tasks / Subtasks

- [ ] Task 1: Add the structural-coverage guard to the inference promotion path (AC1, AC2)
  - [ ] 1.1: Read `src/services/kg/relationship/RelationshipInferenceService.ts` fully before editing
  - [ ] 1.2: In `promoteInferred`: before the `createRelation` call, query `RelationshipServiceFacade.queryRelations({ from_entity_id, to_entity_id, relation_type })` and check `tier === 'structural'` on any result
  - [ ] 1.3: If structural match found: log at `debug` level, return `{ already_existed: true }` without writing

- [ ] Task 2: Persist `tier: 'inferred'` on promoted relations (AC3)
  - [ ] 2.1: In `promoteInferred` → `createRelation` call: add `tier: 'inferred'` to `CreateRelationOptions`
  - [ ] 2.2: Verify `PROMOTED_RELATION_SOURCE = 'inferred'` is still passed as `source` (no change to existing constant)

- [ ] Task 3: Tests (AC1, AC2, AC3, AC4, AC5, AC6)
  - [ ] 3.1: `src/services/kg/relationship/__tests__/RelationshipInferenceService.gate.test.ts`
    - Mock `queryRelations` to return a structural `works_at` → assert `promoteInferred` returns `already_existed: true` with no `createRelation` call
    - Mock `queryRelations` to return empty → assert `promoteInferred` calls `createRelation` with `tier: 'inferred'`
    - Mock `queryRelations` to throw → assert `promoteInferred` fails gracefully (no unhandled rejection)
  - [ ] 3.2: Extend Story 48.2's degradation test: with gate logic in place, structural relations still survive AI unavailability
  - [ ] 3.3: Run full test suite for inference-related files: `npm run test:unit -- --grep "inference"`

## Dev Notes

### Dependency

This story requires Stories 48.1 and 48.2 to be `done`. The `tier` column must exist in the DB and structural relations must be written by imports.

### Inference Service Location

```
src/services/kg/relationship/RelationshipInferenceService.ts   ← main impl (read first)
src/services/kg/intelligence/RelationshipInferenceService.ts   ← may be a re-export or second location
src/services/kg/IntelligenceServiceFacade.ts                   ← the facade that wraps it
```

Both files exist. Verify which one the IPC handlers invoke (via `src/electron/handlers/migrated/relation-inference-services.types.ts`). The `IRelationshipInferenceService` interface is the contract; find its concrete implementation.

### Current `promoteInferred` Contract

From `RelationshipInferenceService.types.ts`:
```typescript
interface PromoteInferredResult {
  relation_id: string;
  already_existed: boolean; // True when an identical relation already existed (idempotent re-confirm)
}
```
The `already_existed: true` path is already supported — the guard uses it for the structural-block case.

### Only `met_at` Is Promoted (Current Slice)

The inference service (slice 1) only creates `met_at` relations. The structural registry maps `company → works_at`, `email → has_email`, `phone → has_phone`, `linkedin_url → has_social_profile`. There is currently NO overlap (no structural rule maps to `met_at`). The guard is implemented for correctness and future-proofing — today it will never fire on a `met_at` promotion.

The guard becomes meaningful when future inference slices introduce employment/reporting signals that could overlap with structural `works_at` / `reports_to`. The guard must cover all `relation_type` values, not just `met_at`.

### Guard Implementation (Performance Note)

`RelationshipServiceFacade.queryRelations({ from_entity_id, to_entity_id, relation_type })` is a targeted indexed query (index `idx_relations_type_confidence` exists on `(relation_type, confidence)` plus `from_entity_id` / `to_entity_id` indexes from the baseline schema). The gate check is < 5ms on a 500K-relation graph.

Alternatively, use `batchCheckRelationExists` if the inference service processes multiple candidates in a batch.

### `tier` on Existing `met_at` Relations

Relations promoted before this story shipped will have `tier = 'unknown'` (the migration default). Story 48.5 backfills these. The gate checks `tier === 'structural'` — existing `'unknown'` tier relations will NOT block inference (correct — they were inferred, not structural).

### References

- [Source: `src/services/kg/relationship/RelationshipInferenceService.types.ts`] — `PromoteInferredRequest`, `PromoteInferredResult`, `PROMOTED_RELATION_SOURCE`
- [Source: `src/services/kg/RelationshipServiceFacade.ts`] — `queryRelations`, `batchCheckRelationExists`
- [Source: Story 48.1] — `tier` column, `'structural'` value
- [Source: Epic 48, Story 48.3] — FR-RT4, FR-RT5 coverage

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

### Completion Notes List

### File List
