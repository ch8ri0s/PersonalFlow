# Contract — Story 40.2: Emit `field_update` Observations

> Beat 2 output for slice `40-2-field-update-observations`. Source: Story 40.2 ACs, amended by ADR-0048 (frame.md gaps 1-6).

## Shape (the only thing negotiated up front)

```ts
// src/services/kg/audit/EntityAuditWriter.ts
export type FieldUpdateSource =
  | 'user' | 'system'
  | `import:${string}` | `sync:${string}` | `merge:${string}` | `agent:${string}`;

export interface FieldUpdateData {          // observations.data (ADR-0048)
  field: string;                           // built-in property key
  list_id: string | null;                  // always null for built-in fields
  old_value: unknown | null;               // null = was absent
  new_value: unknown | null;               // null = cleared
  source: FieldUpdateSource;
}

export interface EntityAuditWrite {
  entityId: string;
  entityType: string;                      // audited: Contact, Company
  before: Record<string, unknown>;
  after: Record<string, unknown>;
  source: FieldUpdateSource;
  update: { sql: string; params: unknown[] }; // the entity UPDATE, run by the helper
}

/** Runs inside the caller's transaction; never opens one. Returns changed fields. */
export function writeEntityWithAudit(txn: IDatabaseAccess, write: EntityAuditWrite): string[];
```

Row: `observer_type = 'system'`, `observation_type = 'field_update'`, `observed_at = created_at = write time (ISO UTC)`, `confidence = 1`, `data = FieldUpdateData`.

Index: migration `20261018200000-add-observations-entity-type-observed-index.ts` creates `idx_observations_entity_type_observed ON observations(entity_id, observation_type, observed_at DESC)`.

## Acceptance criteria

- **AC-001** Both inventory "Y" sites (`EntityUpdateService.performUpdate`, `EntityBatchService.updateSingleEntity`) write through `writeEntityWithAudit`, and the helper opens no transaction. Verify: inventory guard asserts every Y-row file calls `writeEntityWithAudit`; unit test asserts `beginTransaction`/`withTransaction` are not called by the helper.
- **AC-002** Changing N fields on an audited entity inserts exactly N `field_update` rows whose `data` deep-equals `{ field, list_id: null, old_value, new_value, source }`. Verify: unit test (real SQLite).
- **AC-003** If an observation insert fails, the entity update rolls back; if the entity update fails after observations were inserted, those rows roll back. Verify: unit tests (real SQLite + `TransactionManager.withTransactionSync`).
- **AC-004** After the migration, `idx_observations_entity_type_observed` exists on `(entity_id, observation_type, observed_at DESC)`, and `EXPLAIN QUERY PLAN` of the history query uses it without a temp B-tree. Verify: migration unit test.
- **AC-005** The audited path's p95 on the 40.1 harness is ≤ `NFR1_P95_BUDGET_MS` (5 ms), and the harness proves audit ran (one observation per measured call). Verify: performance gate.
- **AC-006** The migration backfills nothing: the observation count is unchanged by `up()`. Verify: migration unit test.
- **AC-007** A no-op change (normalised old equals new, including key order inside objects and absent vs `null`) emits zero rows. Verify: unit test.
- **AC-008** Only `Contact` and `Company` entities are audited; an `Integration` update writes zero observations. Verify: unit test.
- **AC-009** `source` defaults to `'system'`; `EntityServiceFacade.updateEntity({ id, data, source })` passes it through; `kg:entity:update` and `kg:workflow:updateContact` pass `'user'`. Verify: unit tests (facade/service, handler).
- **AC-010** `dedupe_keys` changes emit no row. Verify: unit test.
- **AC-011** The epic file's Story 40.2 AC text and the story file match this contract, link the 40.1 inventory and cite `5 ms`. Verify: inventory guard asserts the epic section contains the doc path and the budget (40.1 AC-006).
