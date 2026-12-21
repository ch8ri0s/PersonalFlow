# Story 40.2: Emit Observations on Entity Property Writes

---
final_revision: ef6534e9faa5910e395f2c7d7fd6ab56f56ab0e6
---

Status: done

## Story

As a PersonalFLOW operator,
I want every change to a contact's properties to leave a row in the `observations` table, in the same transaction as the entity write,
so that I have a complete audit trail and no write path can silently bypass the log.

> Amended 2026-10-18 (drift-sync with the code and ADR-0048, PR #975, status Proposed). The earlier draft of this file described an `observations.source` column that does not exist, an `(entity_id, observed_at)` index, a class-based writer injected into services, and `.scratch/` / `scripts/bench-entity-update.ts` artefacts. All of these are superseded by the ACs below. Contract with fact ids: `docs/05-implementation/40-2-field-update-observations/contract.md`.

## Acceptance Criteria

1. **[FR3/FR4]** Both "Y" call sites from the Story 40.1 inventory (`docs/05-implementation/40-1-entity-write-inventory/inventory.md`), `EntityUpdateService.performUpdate` and `EntityBatchService.updateSingleEntity`, write through `writeEntityWithAudit(txn, write)` in `src/services/kg/audit/EntityAuditWriter.ts`. The helper runs on the active transaction and opens none.
2. **[FR3]** Changing N properties of a `Contact` or `Company` inserts exactly N rows with `observer_type = 'system'`, `observation_type = 'field_update'`, `data = { field, list_id: null, old_value, new_value, source }` (ADR-0048). `source` defaults to `'system'`.
3. **[NFR2]** If either the entity `UPDATE` or any observation `INSERT` fails, the ambient transaction rolls back. In a batch, each item runs in a savepoint, so a failing item drops only its own rows.
4. **[FR3]** Migration `20261018200000-add-observations-entity-type-observed-index` creates `idx_observations_entity_type_observed` on `observations(entity_id, observation_type, observed_at DESC)`. `EXPLAIN QUERY PLAN` of the field-history query (`WHERE entity_id = ? AND observation_type = 'field_update' ORDER BY observed_at DESC`) uses it with no temp B-tree.
5. **[NFR1]** The audited path's p95 on the Story 40.1 harness (`tests/performance/entity-update-latency.perf.test.ts`) is ≤ `NFR1 budget = 5 ms p95`, and the harness proves one observation per measured call.
6. **[FR3]** No backfill: the log begins at the migration ("fresh start").
7. **[NFR4]** Unit tests cover: single-field change, multi-field change, no-op change (normalised), rollback on observation INSERT failure, and rollback on entity UPDATE failure after observations are queued.
8. Non-record entity types (Integration, Consent, Setting, UserSession, …) and the derived `dedupe_keys` emit nothing. Their properties hold OAuth and session state, which must not enter an append-only log.
9. `kg:entity:update` and `kg:workflow:updateContact` pass `source: 'user'`.

## Tasks / Subtasks

- [x] Task 1: `writeEntityWithAudit` helper plus `FieldUpdateSource` / `FieldUpdateData` types (`src/types/kg/fieldUpdate.types.ts`) (AC: 1, 2, 3, 8)
- [x] Task 2: Index migration (AC: 4, 6)
- [x] Task 3: Route both Y sites; per-item savepoint in `batchUpdate`; `source` option on `EntityUpdateOptions`, `UpdateEntityOptions`, `ContactUpdateOptions` and `EntityServiceFacade.updateEntity` (AC: 1, 3, 9)
- [x] Task 4: Re-run the Story 40.1 harness against the budget (AC: 5)
- [x] Task 5: Tests (AC: 7)

## Dev Agent Record

### Agent Model Used

claude-opus-5-5 (2026-10-18)

### Completion Notes List

- First failing test: `tests/unit/services/kg/audit/EntityAuditWriter.test.ts`. The run errored first because the module did not exist; with a no-op stub, 8 tests failed on assertions (no rows written, no rollback throw).
- Harness, audited path: p95 0.62 / 0.95 / 0.69 ms over 3 runs (budget 5 ms), with 1,050 `field_update` rows per run (50 warmup + 1,000 measured).
- Two existing unit fixtures used a pre-canonical `observations` shape, or none at all (`EntityServiceFacade.test.ts`, `EntityBatchService.test.ts`). They now use the canonical columns from `20251001000000-create-kg-core-tables`.
- Follow-ups: attribute sync, import and merge callers (`sync:<connector>`, `import:<id>`, `merge:<id>`); decide on auditing Email/Phone entities; delete or route the dead `EntityCRUDRepository.update`.

### File List

- src/services/kg/audit/EntityAuditWriter.ts (new)
- src/types/kg/fieldUpdate.types.ts (new)
- src/database/migrations/20261018200000-add-observations-entity-type-observed-index.ts (new)
- src/services/kg/crud/EntityUpdateService.ts
- src/services/kg/batch/EntityBatchService.ts
- src/services/kg/EntityServiceFacade.ts
- src/types/kg/entity.types.ts
- src/services/kg/workflows/contactWorkflow/ContactWorkflowFacade.types.ts
- src/services/kg/workflows/contactWorkflow/update/ContactUpdateWorkflow.ts
- src/electron/handlers/migrated/entityHandlers.ts
- src/electron/handlers/migrated/contact/contactCRUDHandlers.ts
- tests (see PR)
