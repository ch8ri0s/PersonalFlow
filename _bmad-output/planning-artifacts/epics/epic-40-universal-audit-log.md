---
epicNumber: 40
title: 'Universal Audit Log for Contact Changes'
status: 'in-progress'
dependencies: []
sourceFile: 'epics-observation-sourced.md'
---

## Epic 40: Universal Audit Log for Contact Changes

Every change to any contact field — sync, merge, manual edit, or import — leaves a queryable trail in the `observations` table. An operator can answer "what changed on this contact, when, and from which source?" with one query. Unlocks future replay-based undo and dedup re-runs.

**FRs covered:** FR-OS3, FR-OS4

### Story 40.1: Call-Site Inventory & Latency Baseline for Entity Writes

As a PersonalFLOW maintainer planning the observation-emission wrapper,
I want a complete inventory of every code path that writes to `entities.properties` and a measured baseline latency for `EntityLifecycleService.update` on a real-size DB,
So that I can correctly scope Story 40.2 and set a defensible NFR1 budget before touching production code.

**Acceptance Criteria:**

**Given** a clean working directory at the `feature/epic-40-audit-log` branch
**When** a maintainer runs `rg -n "UPDATE entities SET" src/`, `rg -n "properties\s*=" src/repositories src/services`, and `rg -n "entities\.properties" src/`
**Then** the union of matches is captured in a new doc at `.scratch/2026-04-XX-entity-write-callsite-inventory.md` with one row per match: `file:line | enclosing function | called-by chain (top 2 levels) | expected to emit observation? (Y/N)`

**Given** the call-site inventory doc
**When** every row is classified Y or N
**Then** the "N" rows have a one-line justification (e.g. "test fixture", "migration script", "read-only projection")

**Given** a dev DB seeded to ≥ 16,000 entities (use `npm run seed:large` or equivalent; create the script as part of this story if missing)
**When** a benchmark harness invokes `EntityLifecycleService.update` 1,000 times on randomly sampled entities, measuring p50/p95/p99 wall-clock latency
**Then** the results are captured in the inventory doc with the columns `p50_ms`, `p95_ms`, `p99_ms`, `sample_size`, `db_entity_count`

**Given** the measured baseline
**When** the maintainer proposes an NFR1 budget
**Then** the budget is written to the inventory doc as `NFR1 budget = <N> ms p95` with a one-sentence rationale (e.g. "2× baseline p95 allows one extra write + transaction overhead without degrading sync throughput")

**Given** the inventory doc and the NFR1 budget
**When** Story 40.2 is opened
**Then** it links to this doc and cites the budget number

**Requirements covered:** FR4, NFR1 (budget-setting), NFR7 (baseline)

### Story 40.2: Emit Observations on Entity Property Writes

As a PersonalFLOW operator,
I want every change to a contact's properties to leave a row in the `observations` table, in the same transaction as the entity write,
So that I have a complete audit trail and no write path can silently bypass the log.

> Amended 2026-10-18 to ADR-0048 (`field_update` observations are the single value history; PR #975, status Proposed) and to the Story 40.1 inventory `docs/05-implementation/40-1-entity-write-inventory/inventory.md`. Slice docs: `docs/05-implementation/40-2-field-update-observations/`.

**Acceptance Criteria:**

**Given** the call-site inventory from Story 40.1 (`docs/05-implementation/40-1-entity-write-inventory/inventory.md`) lists the "Y" write paths (`EntityUpdateService.performUpdate`, `EntityBatchService.updateSingleEntity`)
**When** Story 40.2 ships
**Then** every "Y" call site writes through `writeEntityWithAudit(txn, write)` in `src/services/kg/audit/EntityAuditWriter.ts`, which runs on the active transaction and opens none

**Given** a call to `writeEntityWithAudit` changes N properties on a `Contact` or `Company` entity
**When** the call returns successfully
**Then** exactly N rows are inserted into `observations` with `observer_type = 'system'`, `observation_type = 'field_update'`, and `data = { field, list_id: null, old_value, new_value, source }` (`observations` has no `source` column, so `source` lives in `data`; values are `'user' | 'system' | 'import:<id>' | 'sync:<connector>' | 'merge:<id>' | 'agent:<host_id>'`, default `'system'`)

**Given** an update whose normalised old and new values are equal (object key order ignored, absent equals `null`), or that only changes the derived `dedupe_keys`, or that targets any other entity type (Integration, Consent, Setting, UserSession: their properties hold OAuth and session state)
**When** it is written
**Then** it emits no observation

**Given** the helper is called inside a SQL transaction
**When** either the entity `UPDATE` or any observation `INSERT` fails
**Then** the entire transaction rolls back and neither the entity nor any observation row is persisted; in a batch, a failing item rolls back only its own rows (savepoint per item)

**Given** the story's migration (`20261018200000-add-observations-entity-type-observed-index`)
**When** it is applied
**Then** `idx_observations_entity_type_observed` exists on `observations(entity_id, observation_type, observed_at DESC)`, replacing the narrower `(entity_id, observed_at)` index this story first specified, and `SELECT * FROM observations WHERE entity_id = ? AND observation_type = 'field_update' ORDER BY observed_at DESC` uses it without a temp B-tree (verifiable via `EXPLAIN QUERY PLAN`)

**Given** the NFR1 budget from Story 40.1 (`NFR1 budget = 5 ms p95`)
**When** the audited path is benchmarked with the same 1,000-call harness (`tests/performance/entity-update-latency.perf.test.ts`)
**Then** the p95 latency is ≤ 5 ms p95 and the harness proves one observation per measured call; if it exceeds, the story is blocked and the maintainer escalates rather than merging

**Given** a fresh-start backfill policy
**When** Story 40.2 ships
**Then** existing entities have no backfilled observations — the log begins at the migration timestamp (consistent with the ADR's "fresh start" default)

**Given** the user-edit IPC entry points `kg:entity:update` and `kg:workflow:updateContact`
**When** they write
**Then** they pass `source: 'user'`; other callers keep the `'system'` default until they are attributed (follow-up)

**Given** unit tests for `writeEntityWithAudit`
**When** the test suite runs
**Then** there are tests for: single-field change emits one observation, multi-field change emits N observations, no-op change emits zero observations, transaction rollback on observation insert failure, and transaction rollback on entity update failure after observations are queued

**Requirements covered:** FR3, FR4, NFR1, NFR2, NFR4

### Story 40.3: Observability for Entity Write Latency

As a PersonalFLOW operator running the app in production,
I want write latency for `EntityLifecycleService.update` to be visible in the existing logging pipeline,
So that I can verify the NFR1 budget is holding after Story 40.2 ships and spot regressions.

**Acceptance Criteria:**

**Given** the existing logger infrastructure at `src/utils/logger.ts`
**When** `writeEntityWithAudit` runs
**Then** it emits a `debug`-level log entry `{ op: 'writeEntityWithAudit', entity_id, field_count, duration_ms }` on every successful call

**Given** the log entry is emitted
**When** `duration_ms` exceeds the NFR1 budget
**Then** the log level is upgraded to `warn` and the entry includes `{ budget_ms, overrun_ms }`

**Given** a developer wants to verify the NFR1 budget is holding
**When** they query recent logs or tail a dev session
**Then** they can compute p50/p95 from the emitted `duration_ms` values without needing a separate profiling run

**Given** unit tests for the logging instrumentation
**When** the test suite runs
**Then** there is a test that simulates a slow call and asserts the `warn`-level log is emitted with the correct overrun field

**Requirements covered:** NFR7

### Story 40.4: Observation Storage Growth Guard

As a PersonalFLOW operator,
I want the `observations` table size to be measurable and bounded relative to total DB size,
So that NFR3 (≤ 10% of DB after 12 months) can be verified and the ADR's re-open trigger is automatically detected.

**Acceptance Criteria:**

**Given** a new admin-facing IPC handler `kg:system:storageStats` under `src/electron/handlers/migrated/`
**When** called
**Then** it returns `{ total_db_bytes: number, observations_bytes: number, observations_ratio: number, observations_row_count: number }` computed from SQLite's `dbstat` virtual table (or `pragma page_count * page_size` fallback for the DB total)

**Given** the handler is registered
**When** a maintainer calls it via DevTools console `await window.kg.system.storageStats()`
**Then** it returns a valid result object with numeric fields

**Given** `observations_ratio > 0.10`
**When** the handler is called
**Then** the response also includes `{ warning: 'NFR3_BREACH', message: 'Observations exceed 10% of DB size — ADR should be re-opened per decision matrix' }`

**Given** the handler exists
**When** a future settings page or admin panel needs the data
**Then** it can consume the handler directly — this story does not add any UI, only the data access point

**Given** unit tests for the handler
**When** the test suite runs
**Then** there are tests for each of: normal case (ratio < 10%), breach case (ratio > 10% with warning present), and empty observations table

**Requirements covered:** NFR3

---
