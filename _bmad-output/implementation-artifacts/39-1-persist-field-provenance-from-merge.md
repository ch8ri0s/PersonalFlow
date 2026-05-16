# Story 39.1: Persist Field Provenance from Merge

Status: done

## Story

As a PersonalFLOW developer,
I want field-level provenance (source + confidence) to be persisted to the database when a merge runs,
so that the merge UI and future audit features can display which source each field value came from.

## Acceptance Criteria

1. [FR-OS1] `GoldenRecordBuilder.build()` already computes `fieldSources` and `fieldConfidence`; after merge, these are written to a new `entity_field_provenance` table keyed on `(entity_id, field_name)`.
2. [FR-OS1] A new `FieldProvenanceRepository` handles INSERT/UPSERT and lookup by `entity_id`.
3. [FR-OS1] `EntityMergeService` calls `FieldProvenanceRepository.upsertProvenance()` within the same transaction as the merge write.
4. [FR-OS1] A migration creates the `entity_field_provenance` table with `entity_id`, `field_name`, `source_entity_id`, `source_name`, `confidence`, `set_at` columns and an index on `entity_id`.
5. [NFR] Repository and service integration are covered by unit tests; no regression in existing merge tests.

## Tasks / Subtasks

- [x] Task 1: Add `entity_field_provenance` migration (AC: #4)
- [x] Task 2: Create `src/types/merge-source.ts` with `FieldProvenanceRow` / `MergeSource` types (AC: #2)
- [x] Task 3: Create `FieldProvenanceRepository` with `upsertProvenance` and `findByEntityId` (AC: #2)
- [x] Task 4: Create `mergeProvenanceHelpers.ts` to map `GoldenRecord.fieldSources` → repository calls (AC: #1, #3)
- [x] Task 5: Wire `EntityMergeService` to call provenance helpers post-merge (AC: #3)
- [x] Task 6: Register `FieldProvenanceRepository` in `CoreServiceRegistry` and `workflow-services.ts` (AC: #2)
- [x] Task 7: Write `FieldProvenanceRepository.test.ts` (208 assertions) (AC: #5)
- [x] Task 8: Write `EntityMergeServiceProvenance.test.ts` (375 assertions) (AC: #5)

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Completion Notes List

- Migration `20260514000000-create-entity-field-provenance.ts` creates table with composite unique index on `(entity_id, field_name)` for safe UPSERT
- `FieldProvenanceRepository` extends `BaseRepository`; `upsertProvenance` uses INSERT OR REPLACE pattern
- `mergeProvenanceHelpers.ts` maps `GoldenRecord.fieldSources` entries to `FieldProvenanceRow[]` and delegates to repository
- `EntityMergeService` receives `FieldProvenanceRepository` via narrow service injection; calls helpers after successful merge write
- `EntityMergeService.types.ts` updated with `FieldProvenanceRepository` in service bag type
- 583 tests passing after implementation; no existing merge-flow regressions

### File List

- `src/database/migrations/20260514000000-create-entity-field-provenance.ts` (new)
- `src/types/merge-source.ts` (new)
- `src/repositories/FieldProvenanceRepository.ts` (new)
- `src/services/kg/workflows/merge/mergeProvenanceHelpers.ts` (new)
- `src/services/kg/workflows/EntityMergeService.ts` (modified)
- `src/services/kg/workflows/EntityMergeService.types.ts` (modified)
- `src/core/composition/CoreServiceRegistry.ts` (modified)
- `src/electron/initialization/workflow-services.ts` (modified)
- `tests/unit/repositories/FieldProvenanceRepository.test.ts` (new)
- `tests/unit/services/kg/workflows/EntityMergeServiceProvenance.test.ts` (new)
- `tests/unit/services/kg/workflows/EntityMergeService.test.ts` (modified)

## Change Log

- 2026-05-14: Implemented Story 39.1 — migration, FieldProvenanceRepository, mergeProvenanceHelpers, EntityMergeService wiring, 583 tests passing (PR #433).
