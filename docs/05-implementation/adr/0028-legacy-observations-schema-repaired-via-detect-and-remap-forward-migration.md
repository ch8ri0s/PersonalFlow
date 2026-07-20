# ADR-0028: Legacy `observations` schema drift is repaired via a detect-and-remap forward migration, not fixed in place

**Status:** Accepted
**Date:** 2026-07-14
**PR:** #648

## Context

App startup failed at the 52.7 backfill migration (`20260711000000-backfill-source-records`) with `no such column: observed_at`. The root cause: the core migration `20251001000000-create-kg-core-tables` declares `observations` with the canonical shape (`observed_at`, `observer_type`, `observation_type`, `data`), but uses `CREATE TABLE IF NOT EXISTS`. Databases whose `observations` table already existed from an earlier, flat schema (`type`, `category`, `content`, `properties`, `source`, `inference_model`, `evidence`, `created_by`, `created_at`) silently kept that legacy shape forever — `IF NOT EXISTS` skipped the create, and no later migration ever detected or altered the mismatch. Every `ObservationRepository` write had been silently failing on affected databases, and the 52.7 and 55.1 backfills (both written against the canonical shape) would abort startup in sequence.

Umzug migrations are run-once and recorded; the original `20251001000000` migration could not simply be edited, since `IF NOT EXISTS` makes even a forced re-run of an edited version a no-op on databases that already have *some* `observations` table — canonical or not.

## Decision

Repair legacy core-table drift with a dedicated forward migration that:

- **Detects** the legacy shape via column presence (`observed_at` absent) rather than a version flag, so it works uniformly whether the DB is fresh, canonical, or legacy.
- **No-ops** on canonical databases (fresh installs and already-migrated DBs) — the detection check itself is the idempotency guarantee, not a separate flag or guard table.
- **Remaps** legacy columns onto canonical ones only where the mapping is faithful (verified against real data): `observation_type <- type`, `observed_at <- created_at`, `observer_type <- COALESCE(created_by, source, 'system')`, remaining legacy fields folded into `data` as JSON, `confidence`/`created_at` copied as-is.
- **Is FK-safe**: only rows whose `entity_id` still resolves are copied; orphaned rows are logged and dropped rather than aborting the migration.
- **Is ordered before every consumer that assumes canonical shape** — timestamped `20260710120000`, ahead of the `20260711000000` backfill that first depends on `observed_at`.
- **Ships a non-reversible `down()`** by design — reverting would reintroduce the defect and is lossy (the legacy columns this repair drops are not preserved).

## Consequences

- Establishes the standard remedy for `CREATE TABLE IF NOT EXISTS` drift on any core KG table going forward: a detect-via-column-presence, remap-in-place, no-op-if-canonical forward migration ordered ahead of the first canonical-shape consumer — not an edit to the original migration.
- Any future core table (`entities`, `relations`, or a new satellite table) that ships with `CREATE TABLE IF NOT EXISTS` inherits the same risk: a database with a pre-existing, differently-shaped table for that name will never be upgraded automatically. New foundational-table migrations should either drop the `IF NOT EXISTS` guard or be paired with an explicit repair path from day one.
- `ObservationRepository` and all migrations from `20260711000000` onward can continue to assume the canonical `observations` shape unconditionally; this repair is the one place that shape is validated defensively.

## Alternatives considered

- **Edit `20251001000000-create-kg-core-tables` in place.** Rejected: already-run migrations are skipped by Umzug's bookkeeping, and even a forced re-run would no-op under `IF NOT EXISTS` on any DB with an existing `observations` table — fresh installs would pick up the fix, real user databases would not.
- **Drop and recreate `observations` unconditionally.** Rejected: destroys existing observation history with no remap, unacceptable for a data-safety-critical table.
- **Guard with a settings/version flag instead of column-presence detection.** Rejected: column presence is self-verifying (works correctly even if the flag were ever unset or missing) and needs no additional state to keep in sync with the actual schema.
