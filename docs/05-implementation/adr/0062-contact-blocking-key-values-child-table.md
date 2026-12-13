# ADR-0062: Every email and phone of a contact is a blocking key, via the `contact_blocking_key_values` child table

**Status:** Accepted
**Date:** 2026-11-26
**PR:** #1105

## Context

`contact_blocking_keys` holds one row per contact with a single `email_norm` and `phone_e164`. A merge survivor that already had an email was never keyed on the loser's address, so a new contact sharing only that address found no candidate (DW-340). Related keying gaps surfaced together:

- Properties beat the Email/Phone entities, so entity edits kept stale keys (DW-298).
- Tombstoned Apple source records still fed keys (DW-339).
- Contacts keyed before DW-282 were never re-keyed from stored state (DW-299).
- The full sweep blocked and scored on properties only, unlike the targeted check (DW-300).

## Decision

- Migration `20261125120000-add-contact-blocking-key-values` adds `contact_blocking_key_values` with PK `(entity_id, kind, value)`, an index on `(kind, value)` and an FK to `entities(id)` with `ON DELETE CASCADE`. The parent `email_norm`/`phone_e164` columns stay and hold the single precedence value.
- `BlockingKeyRepository.upsert` replaces a contact's child rows in the same transaction as the parent row. `deleteByEntity` clears both, because contacts are soft-deleted and CASCADE never fires.
- `getCandidates` adds one bound, index-backed UNION branch per value (capped at 200 per kind, to stay under SQLite's compound-SELECT limit), with no OR across columns. Candidates are ranked so email, phone and LinkedIn matches come before name-only or company-only ones, so the per-contact fan-out cap drops weak matches first.
- Single-value precedence in `BlockingKeyService.loadStoredFields` becomes: primary Email/Phone entity, else the only entity, else properties, else live source records. Several primaries resolve to the oldest relation, tie-broken by the lowest normalised value. Source-record reads for keys go through `ContactSourceRecordRepository.getLiveByEntity(ies)`, which reuses `NOT_TOMBSTONED`. `getByEntity` stays tombstone-blind for same-source checks (DW-348).
- A sealed, one-shot startup job (`dedup.blockingKeyRekey.v1`) re-keys every current contact in yielding chunks and purges key rows of non-current contacts. It seals even past a permanently failing contact at a failure threshold.
- The full sweep blocks and scores on stored state through batched `loadStoredFieldsBatch` reads. Its backfill also repairs rows missing child keys.
- The scoring gate is `corpus-migration-sweep` on the full stored-state key service (`autoMerged === 1`, `queued >= 2`, `truncatedCandidates === 0`), not `merge-sensitivity`.

## Consequences

- Any code that writes or removes a contact's blocking key must go through the repository so the parent and child rows stay in step.
- Sweep duration on the 5,006-contact corpus rose from about 210 ms to about 690 ms, because the backfill still re-keys one contact at a time (DW-345).
- A pair found only through a non-precedence child key is still scored on each side's precedence address (DW-347). Fixing it moves auto-merge scoring and needs the corpus gate plus a user decision.
- Company and LinkedIn keys are still not filled from source records (DW-346).

## Alternatives considered

- Pick one winning email/phone per contact: rejected, it still loses the loser's addresses after a merge.
- Widen `contact_blocking_keys` with more columns, or use a JSON column: rejected, neither is index-friendly and the lookup would need an OR across columns.
