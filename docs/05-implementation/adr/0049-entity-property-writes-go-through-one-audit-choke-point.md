# ADR-0049: Entity property writes go through one audit choke point that joins the caller's transaction and audits only record types

**Status:** Accepted
**Date:** 2026-10-18
**PR:** #981

## Context

ADR-0048 fixed the shape of `field_update` observations (payload, index, same-transaction rule). It did not say where in the code they are written, or which entities produce them. Story 40.1's inventory found seven `src/` writers of `entities.properties`, two of them live ("Y"): `EntityUpdateService` (single update) and `EntityBatchService.updateSingleEntity` (batch). The same choke point also writes Integration, Consent, Setting and UserSession entities, whose `properties` hold OAuth tokens and session state. Copying those values into an append-only log would breach the privacy no-go. The NFR1 budget for the audited path is 5 ms p95.

## Decision

1. **One write function.** `writeEntityWithAudit(txn, write)` in `src/services/kg/audit/EntityAuditWriter.ts` runs the entity UPDATE and inserts one `field_update` observation per changed property. Every live property writer routes through it, and `tests/unit/architecture/entity-write-inventory.test.ts` re-scans `src/` so a new writer cannot bypass it unnoticed.
2. **It opens no transaction.** It runs on the caller's connection and inside the caller's transaction. A failure of either statement throws, and the ambient transaction rolls both back. An UPDATE that matches no row (`changes !== 1`) also throws.
3. **Batch items run in a savepoint each.** `batchUpdate` wraps each item in a nested `withTransaction`, so a failing item rolls back its own observations while the rest of the batch still commits.
4. **Only record types are audited.** The allowlist is `contact` and `company`. Every other type is still written, but produces no observation. The derived `dedupe_keys` property is never audited.
5. **The diff is normalised.** Values are compared as canonical JSON with sorted object keys (code-unit order, not locale), and an absent key equals `null`. A normalised no-op emits nothing.
6. **`source` defaults to `'system'`.** It is an optional field on `updateEntity`, `batchUpdate` and `updateContact`. The two user-edit IPC entry points (`kg:entity:update`, `kg:workflow:updateContact`) pass `'user'`.

## Consequences

- "What changed on this contact, when and from where" is one indexed query on `observations`.
- A new entity type that holds user-facing data must be added to the allowlist on purpose. The default is not audited, which fails safe for privacy but can silently miss history.
- Sync, import and merge writers record `'system'` until they pass their own `sync:<connector>`, `import:<id>` or `merge:<merge_id>` source. That attribution is follow-up work.
- An edited contact now has observations, so it matches the `has_observations` filter (consistent with ADR-0048 point 7).
- Any future writer of `entities.properties` must call `writeEntityWithAudit` inside a transaction, never a bare UPDATE.
- Measured audited p95 is 0.62–0.95 ms on the 40.1 harness, well under the 5 ms budget.

## Alternatives considered

- **Audit every entity type:** rejected, because Integration, Consent, Setting and UserSession `properties` would leak OAuth and session state into an append-only log.
- **Let the writer open its own transaction:** rejected. Callers such as the batch service and workflows already hold one, and a writer-owned transaction would either nest unexpectedly or commit the observation apart from the caller's other writes.
