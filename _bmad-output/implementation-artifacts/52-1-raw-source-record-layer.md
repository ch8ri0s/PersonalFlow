# Story 52.1: Raw Source-Record Layer (foundation)

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user with contacts arriving from several sources,
I want each source's version of a person kept as its own record,
so that no import ever overwrites what another source knew.

**Epic context:** Epic 52 — "One Person, Many Sources — Non-Destructive Identity" — rebuilds identity/dedup/merge as a non-destructive model: every source keeps its own record, matching is explainable per field, merge is a reversible rule, and displayed values are decided by per-field survivorship computed at read. Story 52.1 is the **first foundation story**. Together with 52.2 (aggregation-exceptions link store) it is the exact surface Epic 53 (Shared Sync Core) depends on — and nothing else in this epic. Per ADR-E4, these two MUST be built first and MUST be self-contained: downstream sync connectors write raw source records and read the aggregate, but never reach into matcher, survivorship, or review internals.

**Audience:** Backend only. No renderer changes in this story. This is a data-model + write-path + read-path story with a solution-design doc gate.

**The non-negotiable property:** a write from one connector NEVER mutates another connector's stored record. Today the extension/import path writes straight onto the single `entities` row (`ContactCreationWorkflow.ts:469` spread-merges, stale-wins — see Architecture Review UU-2/UU-3). After this story, each connector owns an append/upsert lane keyed by `(connector, remote_id)`, and the `entities` Contact row becomes the **aggregate view** over those source records. The aggregate is still what every existing read path returns — this story must not break a single existing consumer of `kg.entity.get` / contact list / graph.

## Acceptance Criteria

1. **AC1 — Solution-design doc precedes code (Epic 45 precedent).** A short design doc lands in `docs/05-implementation/` (e.g. `2026-07-06-source-record-layer-design.md`) and is reviewed before implementation. It MUST decide and justify: (a) source-record **representation within the existing 3-table KG** — a dedicated `contact_source_records` table is the recommended default (rationale below), with the alternatives (observations-as-source-records; `properties.source_records[]` JSON) explicitly rejected with reasons; (b) the **read-path strategy** — how the aggregate `entities` Contact row is derived/kept consistent with its source records so existing reads keep working unchanged; (c) how a `manual` source record is represented and why it will outrank connectors in survivorship (Story 52.5). No implementation is merged before this doc is approved.

2. **AC2 — Source-record store shipped as a migration.** A new migration created via `npm run migration:create` adds a `contact_source_records` table carrying at least: `id` (PK), `entity_id` (FK → `entities.id`, the aggregate person), `connector` (TEXT — `'linkedin' | 'gmail' | 'apple' | 'manual'`, extensible), `remote_id` (TEXT, the connector's own stable id for the person; NULL allowed only for `manual`), `payload` (JSON — the connector's own version of the person), `provenance` (JSON/TEXT — how this landed), `observed_at` (INTEGER epoch ms — when the source last saw this), `created_at`, `updated_at`. A **UNIQUE constraint on `(connector, remote_id)`** is present so upserts are `ON CONFLICT`-safe (SQLite requires the UNIQUE constraint for `ON CONFLICT(col)` — MEMORY.md). Indexes on `entity_id` and `(connector, remote_id)`. `down()` drops the table cleanly.

3. **AC3 — Per-connector upsert write path.** A new repository (`ContactSourceRecordRepository`, `src/repositories/`) exposes an upsert that writes/updates exactly the row for `(connector, remote_id)` — carrying `payload`, `provenance`, `observed_at` — and touches no other connector's rows. A capture/import from LinkedIn, Gmail, Apple, or a manual edit routes through this upsert (FR-AR15). Upsert is idempotent: re-observing the same `(connector, remote_id)` updates payload/observed_at in place, never inserts a duplicate.

4. **AC4 — Manual edits write a dedicated `manual` source record.** A manual field edit writes to a `connector='manual'` source record for that person (which Story 52.5 will rank above connector records in survivorship). The manual record is keyed to the `entity_id` (its `remote_id` may be the `entity_id` itself or NULL — decided in AC1's doc). Manual edits never overwrite a connector's raw record.

5. **AC5 — Cross-connector write guard (enforced in code + tested).** A connector attempting to write outside its own records (e.g. the Gmail path trying to upsert a `connector='linkedin'` row, or any writer passing a `connector` that doesn't match its declared identity) **fails a guard** — thrown/rejected, not silently coerced. The guard is unit-tested with a red case (wrong connector → guard fires) and a green case (matching connector → write succeeds).

6. **AC6 — The `entities` Contact row remains the aggregate view; existing reads keep working.** After a source-record write, the aggregate `entities` Contact row reflects the person as before. This story keeps the existing aggregation behavior working (values may still be decided the current way — real per-field survivorship arrives in 52.5); the requirement here is **zero regression** to `kg.entity.get`, contact list, graph, and search. An integration test proves an existing read path returns the same shape before/after a source-record write.

7. **AC7 — Provenance captured at write, not inferred later.** Every source-record write records its `provenance` (at minimum: `source`/connector, and enough to reconstruct "who wrote this and when" — e.g. `observed_at`, capture method). This is the substrate Story 52.7's migration will backfill for historical rows and Story 52.5 will read; it must be written on live writes from day one, not bolted on.

8. **AC8 — No destructive rewrite of existing merge/undo.** This story is additive. It does NOT change `MergeHistoryRepository`, `contact_snapshots`, `GoldenRecordBuilder`, or the current merge value logic. Those are touched by 52.2 (reversible rules) and 52.5 (survivorship). 52.1 only introduces the raw layer and routes writes into it.

## Tasks / Subtasks

- [ ] **Task 1 — Solution-design doc (AC: 1)** — GATE before any code
  - [ ] 1.1 Write `docs/05-implementation/2026-07-06-source-record-layer-design.md`: representation decision (`contact_source_records` table recommended), read-path/aggregate strategy, `manual` record shape, and the 52.5 survivorship-priority hook. Include the rejected alternatives with reasons.
  - [ ] 1.2 Get the doc reviewed/approved. Do not merge implementation before approval (Epic 45 design-spec precedent).

- [ ] **Task 2 — Migration for `contact_source_records` (AC: 2)**
  - [ ] 2.1 `npm run migration:create add-contact-source-records`. Author `up()` with the table + UNIQUE `(connector, remote_id)` + indexes; `down()` drops it. Follow the existing migration style (see `src/database/migrations/20251117000000-add-dedup-merge-tables.ts`).
  - [ ] 2.2 Add the row type to `src/types/` (mirror `src/types/merge-source.ts` for the connector union — reuse or extend `MergeSource` rather than duplicating).
  - [ ] 2.3 `npm run migration:up` then `npm run migration:down` locally to prove reversibility.

- [ ] **Task 3 — `ContactSourceRecordRepository` (AC: 3, 5, 7)**
  - [ ] 3.1 Create `src/repositories/ContactSourceRecordRepository.ts` taking `IDatabaseAccess` (constructor pattern of `FieldProvenanceRepository.ts`). Methods: `upsert({ entityId, connector, remoteId, payload, provenance, observedAt })`, `getByEntity(entityId)`, `getByConnectorRemoteId(connector, remoteId)`, `deleteByEntity(entityId)`.
  - [ ] 3.2 Upsert uses `INSERT … ON CONFLICT(connector, remote_id) DO UPDATE` (the UNIQUE constraint from AC2 backs it).
  - [ ] 3.3 Cross-connector write guard: the upsert (or a thin service wrapping it) validates the caller's declared connector identity against the `connector` being written. Wrong connector throws. Repos that participate in a transaction omit their own try/catch (MEMORY.md) — surface the guard error to the caller.
  - [ ] 3.4 Register in `RepositoryManager` alongside the other repos.

- [ ] **Task 4 — Route live writes into the raw layer (AC: 3, 4, 6, 8)**
  - [ ] 4.1 Identify the connector/import write sites (LinkedIn extension import, Gmail contact discovery, Apple contacts, manual edit). Add a source-record upsert at each, tagged with the correct connector. Read each write site first and document current behavior in Dev Notes (do NOT change existing aggregate-write behavior yet — additive only).
  - [ ] 4.2 Manual field edit path writes a `connector='manual'` source record (AC4).
  - [ ] 4.3 Confirm the aggregate `entities` Contact row still reflects the person (AC6) — no change to what reads return.

- [ ] **Task 5 — Tests (AC: 2–8)**
  - [ ] 5.1 Repository unit tests (native-module-free: mock `{ prepare }` handle per Testing Rules): upsert insert-then-update idempotency; `getByEntity`/`getByConnectorRemoteId`; delete.
  - [ ] 5.2 Guard tests: wrong-connector write fires the guard (red), matching connector succeeds (green) (AC5).
  - [ ] 5.3 Non-mutation test: writing connector A's record does not alter connector B's row (AC3/FR-AR15).
  - [ ] 5.4 Integration test: an existing read path (`kg.entity.get` or contact list) returns the same shape before and after a source-record write (AC6 — regression guard).
  - [ ] 5.5 Migration up/down test on a seeded fixture (AC2).

## Dev Notes

### Why a dedicated table (recommended representation)

The 3-table KG (`entities`, `relations`, `observations`) has no natural home for "N raw per-source versions of one person that never overwrite each other":

- **Observations-as-source-records** — observations are immutable and CASCADE-delete (CLAUDE.md soft-delete section). Re-observing a person would append endlessly; there's no upsert-by-`(connector, remote_id)` semantics, and querying "latest LinkedIn version" becomes a scan. Rejected.
- **`properties.source_records[]` JSON on the entity** — reintroduces the single-row contention this epic exists to kill; concurrent connector writes race on one JSON blob; no UNIQUE constraint, no index. This is the very shape UU-2/UU-3 warn against. Rejected.
- **`contact_source_records` table** — gives per-`(connector, remote_id)` upsert, a UNIQUE constraint for safe `ON CONFLICT`, indexes for read-path aggregation, and a clean FK to the aggregate `entities` row. Recommended; confirm in AC1's doc.

The AC1 doc is a real gate (Epic 45 precedent), not a formality — the read-path/aggregate strategy is the risky part and must be reviewed before code.

### The aggregate contract (do not break reads)

The `entities` Contact row stays the aggregate view. Story 52.1 does **not** yet change how values are chosen (that's 52.5's survivorship-at-read). Here, the aggregate can keep being produced the way it is today; the only new fact is that the raw per-source truth now also lives in `contact_source_records`. Every existing consumer — `kg.entity.get` (returns flat camelCase Contact per MEMORY.md), contact list cache, graph, search — must return the same shape. Pin this with an integration regression test (AC6). The transformation boundary (snake_case DB ↔ camelCase renderer) is unchanged; source records are backend-only in this story.

### Files to read before writing (current state)

- `src/repositories/FieldProvenanceRepository.ts` — the exact constructor/`IDatabaseAccess` + `prepare` pattern to mirror for the new repo.
- `src/types/merge-source.ts` — existing `MergeSource` union (`apple_contacts | gmail | linkedin | csv | manual | import | api | sync`) and `toMergeSource()`. Reuse/extend this for the `connector` column rather than inventing a parallel union.
- `src/database/migrations/20251117000000-add-dedup-merge-tables.ts` — migration authoring style (`db.exec`, CHECK constraints, indexes, symmetric `down`).
- `src/services/kg/workflows/ContactCreationWorkflow.ts` — the current contact create/merge write path (spread-merge stale-wins at ~`:469`). This is the primary write site to additively tap. **Do not fix the stale-wins bug here** — that is the job of the survivorship/reconciliation work in 52.5; 52.1 only adds the raw lane.
- `src/repositories/RepositoryManager.ts` — where to register the new repository.

### Naming conventions

Backend snake_case for all DB columns (`entity_id`, `remote_id`, `observed_at`); camelCase for TS method params/fields. Row types in `src/types/` use snake_case field names (they mirror SQL and validate IPC payloads) — see `FieldProvenanceRow` in `merge-source.ts`.

### What this story does NOT do

- ❌ No per-field survivorship / value re-decision (Story 52.5).
- ❌ No reversible merge rules / aggregation-exceptions store (Story 52.2).
- ❌ No matcher / blocking-key changes (Story 52.3).
- ❌ No historical backfill of existing contacts into source records (Story 52.7 — this story handles live writes only; the design doc should note the backfill hook).
- ❌ No renderer/IPC changes.

### Project Structure Notes

Files to CREATE:

- `docs/05-implementation/2026-07-06-source-record-layer-design.md`
- `src/database/migrations/<timestamp>-add-contact-source-records.ts`
- `src/repositories/ContactSourceRecordRepository.ts`
- `src/types/` — source-record row type (extend `merge-source.ts` or a new `contact-source-record.ts`)
- Tests under `tests/` mirroring repo + integration locations.

Files to UPDATE:

- `src/repositories/RepositoryManager.ts` — register the repo.
- Connector/import write sites + manual-edit path (Task 4) — additive upsert calls only.

### References

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Epic 52 … Story 52.1: Raw Source-Record Layer" (lines ~496–511) — FR-AR15; foundation-pair note ADR-E4.
- Architecture Review (authoritative for this remediation epic): `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` → UU-2 (import manufactures duplicates), UU-3 (stale-wins spread `ContactCreationWorkflow.ts:469`), UU-5 (provenance ≠ values), O-2/O-5 (one reconciliation contract).
- Project context: `_bmad-output/project-context.md` → "NEVER spread-merge contact data", soft-delete = `is_current=0`+`deleted_at`, snake_case DB / camelCase renderer, `kg.entity.get` returns flat camelCase Contact.
- MEMORY.md → "ON CONFLICT(col) needs a UNIQUE constraint", "Transaction-participating repos omit try/catch", "IDatabaseAccess `this.db.prepare` already LRU-caches", "Test-setup CREATE TABLE masks missing prod migrations" (make the real migration authoritative, not just test setup).
- Existing schema truth: `src/database/migrations/` (never the dead root `knowledge-graph-schema.sql`).

## Open Questions for Architect (resolve in the AC1 design doc)

1. **`manual` record keying.** Should the `manual` source record use `remote_id = entity_id`, or `remote_id = NULL` with `entity_id`-scoped uniqueness? Affects the UNIQUE constraint shape. Decide in the doc.
2. **One aggregate row vs. materialized-at-read.** 52.1 keeps the current aggregate behavior. Confirm the aggregate `entities` row stays the canonical read target now, with 52.5 turning value-selection into read-time survivorship — i.e. 52.1 must not paint us into a corner where 52.5 needs a schema change to the aggregate.
3. **Which live write sites are in scope now vs. deferred.** LinkedIn + manual are certain. Confirm whether Gmail/Apple source-record taps land here or are added when their sync stories (Epic 53) arrive — the raw layer must be ready either way.

## Dev Agent Record

### Agent Model Used

(populate when implementing)

### Debug Log References

### Completion Notes List

### File List
