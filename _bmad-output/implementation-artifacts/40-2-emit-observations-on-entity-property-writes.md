# Story 40.2: Emit Observations on Entity Property Writes

Status: ready-for-dev

## Story

As a PersonalFLOW operator,
I want every change to a contact's properties to leave a row in the `observations` table, in the same transaction as the entity write,
so that I have a complete audit trail and no write path can silently bypass the log.

## Acceptance Criteria

1. **[FR3/FR4]** All "Y" call sites from the Story 40.1 inventory are rerouted through a new `writeEntityWithAudit(entityId, changes, source, txn)` helper in `src/services/kg/audit/EntityAuditWriter.ts` that accepts the active transaction as a parameter (no new transactions opened inside the helper).

2. **[FR3]** When `writeEntityWithAudit` changes N fields on an entity, exactly N rows are inserted into `observations` with `observer_type = 'system'`, `observation_type = 'field_update'`, `source = <passed source>`, and `data` containing `{ field, old_value, new_value }`.

3. **[NFR2]** When either the entity `UPDATE` or any observation `INSERT` fails, the entire ambient transaction rolls back — no partial state (entity updated but observations missing or vice versa).

4. **[FR3]** A new SQLite migration adds `idx_observations_entity_observed` on `observations(entity_id, observed_at)` — verifiable via `EXPLAIN QUERY PLAN SELECT * FROM observations WHERE entity_id = ? ORDER BY observed_at DESC`.

5. **[NFR1]** The p95 latency of the wrapped update path (benchmarked with the same 1,000-call harness from Story 40.1) is ≤ the NFR1 budget set in Story 40.1. If it exceeds, the story is blocked and the maintainer escalates rather than merging.

6. **[FR3]** Existing entities have zero backfilled observations — the log begins at the migration timestamp ("fresh start" per ADR).

7. **[NFR4]** Unit tests cover: single-field change emits one observation, multi-field change emits N observations, no-op change (same value) emits zero observations, transaction rollback on observation INSERT failure, transaction rollback on entity UPDATE failure after observations are queued.

## Tasks / Subtasks

- [ ] Task 1: Create `EntityAuditWriter` helper (AC: #1, #2, #3)
  - [ ] Create `src/services/kg/audit/EntityAuditWriter.ts`
  - [ ] Implement `writeEntityWithAudit(entityId: string, changes: Record<string, unknown>, source: string, txn: IDatabaseAccess): void`
  - [ ] Fetch current property values before write (for old_value)
  - [ ] Execute entity UPDATE via existing repository (pass txn)
  - [ ] For each changed field, INSERT into `observations` (same txn)
  - [ ] No-op: if `old_value === new_value`, skip that field's observation

- [ ] Task 2: Add migration for observations index (AC: #4)
  - [ ] Create `src/database/migrations/20260517000000-add-entity-field-observations-index.ts`
  - [ ] `up()`: `CREATE INDEX IF NOT EXISTS idx_observations_entity_observed ON observations(entity_id, observed_at)`
  - [ ] `down()`: `DROP INDEX IF EXISTS idx_observations_entity_observed`
  - [ ] Run `npm run migration:up` to verify

- [ ] Task 3: Route "Y" call sites through the helper (AC: #1)
  - [ ] Per inventory from Story 40.1: update each "Y" call site to use `writeEntityWithAudit` instead of direct SQL or repository call
  - [ ] Inject `EntityAuditWriter` into each affected service via constructor (narrow interface pattern)
  - [ ] Confirm the ambient transaction is correctly threaded through

- [ ] Task 4: Re-run NFR1 benchmark (AC: #5)
  - [ ] Run `npm run bench:entity-update` from Story 40.1
  - [ ] Record wrapped-path p50/p95/p99 in `.scratch/` inventory doc from Story 40.1
  - [ ] If p95 > NFR1 budget: HALT and report; do NOT merge

- [ ] Task 5: Write unit tests (AC: #7)
  - [ ] Create `tests/unit/services/kg/audit/EntityAuditWriter.test.ts`
  - [ ] Use in-memory SQLite with `entities` + `observations` tables
  - [ ] Test: single-field change → 1 observation row
  - [ ] Test: multi-field change → N observation rows
  - [ ] Test: no-op change (same value) → 0 observation rows
  - [ ] Test: observation INSERT failure → entity UPDATE rolled back
  - [ ] Test: entity UPDATE failure → no observation rows

## Dev Notes

### Architecture Constraints

- **No new transactions in the helper**: `writeEntityWithAudit` must receive the ambient `IDatabaseAccess` transaction context. It must NOT call `beginTransaction()` internally — that would create a nested transaction that SQLite handles via SAVEPOINTs; the risk is a partial commit on the outer transaction if the savepoint is released early.
- **Narrow interface**: `EntityAuditWriter` should accept `IDatabaseAccess` (not the full `Services` aggregate).
- **`source` literals**: Use `MergeSource` union from `src/types/merge-source.ts` for the source field — or define a new `EntityWriteSource` union if the set of sources is wider.
- **"Fresh start" policy**: Do NOT backfill observations for existing entities. The migration only adds the index; no data backfill.
- **`EUPL-1.2` header**: All new files must have `// SPDX-License-Identifier: EUPL-1.2`.

### EntityAuditWriter Interface

```typescript
// src/services/kg/audit/EntityAuditWriter.ts
export class EntityAuditWriter {
  constructor(private db: IDatabaseAccess) {}

  writeEntityWithAudit(
    entityId: string,
    changes: Record<string, unknown>, // field → new value
    source: string
    // db is the same connection (already in a transaction)
  ): void {
    // 1. Fetch current properties for old_value comparison
    // 2. Filter to fields that actually changed
    // 3. UPDATE entities SET properties = ... WHERE id = ?
    // 4. INSERT INTO observations (...) for each changed field
  }
}
```

### Observations Table Schema (Reference)

```sql
CREATE TABLE observations (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  observer_type TEXT NOT NULL,   -- 'system' for audit writes
  observation_type TEXT NOT NULL, -- 'field_update' for property changes
  source TEXT NOT NULL,
  data TEXT NOT NULL,            -- JSON: { field, old_value, new_value }
  observed_at TEXT NOT NULL      -- ISO 8601
);
```

### Testing Pattern (In-Memory SQLite)

```typescript
// Create both tables in beforeEach, enable FK, call writeEntityWithAudit, assert
import Database from 'better-sqlite3';
const db = new Database(':memory:');
db.pragma('foreign_keys = ON');
db.exec(`CREATE TABLE entities (...); CREATE TABLE observations (...);`);
```

### NFR1 Budget Reference

The NFR1 budget is set in `.scratch/2026-05-XX-entity-write-callsite-inventory.md` from Story 40.1. The benchmark must be run before merging this story.

### References

- Epic spec: `_bmad-output/planning-artifacts/epics/epic-40-universal-audit-log.md` §"Story 40.2"
- Story 40.1 inventory: `.scratch/2026-05-XX-entity-write-callsite-inventory.md`
- Benchmark harness: `scripts/bench-entity-update.ts` (from Story 40.1)
- Observations repo: `src/repositories/ObservationRepository.ts`
- IDatabaseAccess: `src/types/IDatabaseAccess.ts`
- MergeSource union: `src/types/merge-source.ts`
- Migration example: `src/database/migrations/20260514000000-create-entity-field-provenance.ts`

## Dev Agent Record

### Agent Model Used

claude-opus-4-7

### Debug Log References

### Completion Notes List

### File List
