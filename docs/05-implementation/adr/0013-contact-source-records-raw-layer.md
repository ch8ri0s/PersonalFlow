# ADR-0013: Raw source-record layer (`contact_source_records`) for non-destructive identity

**Status:** Accepted
**Date:** 2026-07-07
**PR:** #604

## Context

Every connector (LinkedIn extension, Gmail discovery, Apple Contacts, manual edit) wrote straight onto the single `entities` Contact row, and the auto-merge path spread-merges stale-wins (`ContactCreationWorkflow.ts` `applyAutoMerge`: existing props spread last, overriding a fresh import). A write from one source could silently overwrite what another source knew (Architecture Review UU-2/UU-3). Epic 52 rebuilds identity/dedup/merge as non-destructive; Story 52.1 needed a foundation that adds a per-source lane without changing any existing read or write behavior.

## Decision

1. **Dedicated `contact_source_records` table** keyed by `UNIQUE(connector, remote_id)`, with `payload`/`provenance` as JSON TEXT, `INTEGER` epoch-ms timestamps, FK → `entities.id` `ON DELETE CASCADE`, and indexes on `entity_id` and `(connector, remote_id)`. Migration `20260707000000-add-contact-source-records.ts`.
2. **`ContactSourceRecordRepository`** (takes `IDatabaseAccess`, mirrors `FieldProvenanceRepository`) with an idempotent `INSERT … ON CONFLICT(connector, remote_id) DO UPDATE` upsert and a cross-connector write guard: `upsert(record, expectedConnector)` throws `CrossConnectorWriteError` when `record.connector !== expectedConnector` or the connector is unknown. The guard surfaces to the caller — no try/catch inside the repo.
3. **Additive, non-fatal live taps.** The `entities` Contact row stays the canonical aggregate and read target; each live write path also upserts a source record inside a try/catch→warn so a raw-layer failure can never break the primary write. Taps: `ContactWorkflowFacade.createContact` (central create path; LinkedIn route asserts `source:'linkedin'`) and the `kg:entity:update` handler for Contacts (`connector='manual'`, `remote_id = entity_id`).
4. **Repository wiring convention:** the repo is constructed from the already-available `db` handle at each tap site (facade constructor; `registerHandlers` → `EntityHandlerServices`). `RepositoryManager` stays limited to entity/relation/vector repos — the story's literal "register in RepositoryManager" was corrected against code.
5. **Scope:** Gmail/Apple live taps deferred to Epic 53 (their sync stories); the table and repository are ready for them. The stale-wins spread is deliberately untouched — per-field survivorship-at-read is Story 52.5 and needs no further schema change.

## Consequences

- Every source keeps its own immutable-per-source version of a person; re-imports upsert their own row instead of appending or overwriting another connector's data.
- 52.5 survivorship-at-read can derive aggregate field values from `contact_source_records` (manual > connectors) as a pure read-time change — no schema change to `entities`.
- New connectors must extend the `SourceConnector` union in `src/types/merge-source.ts` and pass their own identity as `expectedConnector`; the guard makes cross-connector writes a hard error.
- Hard-deleting an entity cascades its source records; soft delete (`is_current=0`) preserves them.
- Non-fatal taps mean raw-layer write failures only warn — monitoring/backfill gaps are possible until survivorship makes the layer load-bearing.

## Alternatives considered

- **Observations as source records** — rejected: observations are immutable + CASCADE-delete; no upsert-by-`(connector, remote_id)` semantics, and "latest LinkedIn version" becomes a scan.
- **`properties.source_records[]` JSON on the entity row** — rejected: reintroduces the single-row contention the epic exists to kill (concurrent connector writes racing on one JSON blob; no UNIQUE constraint or index).
