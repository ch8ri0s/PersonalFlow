# ADR-0022: `last_verified_at` is a dedicated verification timestamp, written only by a dedicated path

**Status:** Accepted
**Date:** 2026-07-12
**PR:** #624

## Context

Freshness/staleness in PersonalFLOW keyed off `entities.updated_at` — but `updated_at` moves on any write, so a trivial edit (a tag change, an inline field fix) resets it. That makes "stale" mean "not touched recently," not "not verified recently," which is the wrong signal for a CRM whose value is trusting that a contact's data still reflects reality.

Epic 55 (Freshness Cockpit) needs a timestamp that means *last verified against a source* — moved by real verification events (LinkedIn embedded-tab checks/applies, capture applies, an explicit "mark verified" action) and by nothing else. Every later Epic 55 story reads it: the reconnect ranker (55.2) and staleness sort/tile/re-check queue (55.3). If a generic edit could bump this column, the entire epic's signal would be corrupted at the source.

## Decision

Add a `last_verified_at DATETIME` column to the core `entities` table, written **only** through a dedicated write path — never by the generic entity-update SET clause.

- **Dedicated writer, structurally isolated:** `EntityUpdateService.markVerified(id, at)` is the sole runtime writer of the column (`UPDATE entities SET last_verified_at = ? WHERE id = ? AND deleted_at IS NULL`). It is deliberately kept out of `performUpdate` (the generic update allowlist that stamps `updated_at`). The write path is `EntityUpdateService.markVerified` → `EntityCRUDFacade.markVerified` → `EntityServiceFacade.markVerified` (+ `EntityService` interface). `last_verified_at` is intentionally **not** a member of `EntityUpdateData`, so the generic path cannot address it even by accident.
- **The load-bearing invariant:** `last_verified_at` and `updated_at` move independently. This is enforced structurally (separate SET clauses, separate call paths) rather than by convention, and proven by an independence regression test (AC6): a property edit moves `updated_at` only; a verify moves `last_verified_at` only.
- **Verification is not an edit:** `markVerified` emits no edit event and writes no audit observation of a field change; it broadcasts `kg:change` (success only) so open views refresh freshness.
- **Backfill from existing evidence:** the migration seeds `last_verified_at` from `MAX(observed_at)` of `linkedin_diff_checked` / `linkedin_diff_applied` observations; entities with no such observation stay `NULL` — correctly "never verified."
- **LinkedIn stamp at the chokepoint:** the embedded-tab check/apply and capture-reconcile all funnel through `applyProfileDiff`/`runApplyDiff`, so a single in-transaction `markVerified(contactId, now)` covers both the no-change "checked" path and the applied path.
- **No index on `entities(last_verified_at)`:** Story 55.3 denormalizes the column into `contact_list_cache` and indexes it there, where the list sort/filter runs. An index on `entities` would be unused by that path.

## Consequences

- "Stale" now means "not verified recently," independent of edit churn — the signal Epic 55 is built on. Downstream stories (55.2 ranker, 55.3 staleness surfaces) read one authoritative column.
- A new invariant to honor: any future "this data was confirmed against a source" event must call `markVerified`, and must NOT be routed through `updateEntity` (which would conflate verification with a touch). Adding the column to the generic update allowlist would silently break the whole epic.
- Because `mapRowToEntity` is a whitelisted mapper, the column also had to be added there and to the Contact projection to become visible to the renderer — a passthrough assumption would have left the field permanently `undefined` despite `SELECT *`.
- `down()` drops the column on-convention; the column is nullable, so the migration is non-destructive to existing rows.

## Alternatives considered

- **Keep using `updated_at` for staleness** — rejected: any trivial edit resets it, so staleness would measure edit recency, not verification recency.
- **Route `last_verified_at` through the generic update path** (add it to `EntityUpdateData`/`performUpdate`) — rejected: it would ride the same SET clause as `updated_at`, destroying the independence invariant and letting an ordinary edit masquerade as a verification.
- **Derive "last verified" on read from observations** (e.g. `MAX(observed_at)` of diff observations at query time) — rejected for the hot path: it couples every freshness read to an observations scan and can't represent an explicit user "mark verified" that isn't a diff observation; the observation query is used once, for backfill, not at read time.
