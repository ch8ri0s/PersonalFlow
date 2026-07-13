# ADR-015: Employment temporality becomes indexed generated columns; two dead temporal columns are dropped

**Status:** Accepted
**Date:** 2026-07-13
**Decision Makers:** Project owner (Olivier), AI development agent (Story 56.1)
**Context:** Epic 56 "Queryable Career History" — Story 56.1 is the schema-honesty + indexing foundation for Story 56.2's `asOf(date)` employment queries (FR-AR39, NFR-AR5).

---

## Context

Two problems, flagged by the 2026-07-02 architecture review (UU-7, O-6, §5 item 10):

1. **Dead temporal columns.** The review claimed `valid_from`/`valid_to` are dead on both `entities` and `relations`.
2. **Un-indexed employment temporality.** `works_at` start/end dates live only in the `properties` JSON blob, so a point-in-time query ("who worked here in 2024?") is a full-table scan with per-row `json_extract` — there is no index a range predicate can seek. Story 56.2 (NFR-AR5) cannot be built on that.

The story mandated re-deriving the write-state from live code rather than trusting the review. That empirical audit **partially superseded the review** (see the audit table) and also surfaced a data-consistency wrinkle the review never mentioned (divergent JSON vocabularies). Both are recorded below.

## Per-column write-state audit (AC1)

For each temporal column, whether any production path writes a non-default value, with the live write site:

| Column | Writer (file:line) | Verdict | Note |
| --- | --- | --- | --- |
| `entities.valid_from` | none found | **DEAD → DROP** | Absent from every `INSERT` (`EntityCRUDRepository.ts:67`, `EntityCreateService.ts:226`) and every `UPDATE`. Stays `NULL` forever. |
| `entities.valid_to` | `EntityLifecycleService.ts:74` (`UPDATE entities SET ... valid_to = ? ...` on soft-delete), reset on restore `:217`; also `EntityBatchService.ts:380` | **LIVE → KEEP** | **Supersedes the review and this story's own draft, which both called it dead.** The draft cited only `EntityCRUDRepository.softDelete`; the live delete path runs through `EntityLifecycleService`, which does write `valid_to`. |
| `relations.valid_from` | none found | **DEAD → DROP** | `RelationDatabaseHelper.insertRelationToDatabase:18` binds literal `null`; no `UPDATE ... SET valid_from` exists anywhere in `src/`. |
| `relations.valid_to` | `RelationDatabaseHelper.ts:72,115` (`updateRelation`/`endRelation`), `RelationshipCRUDService.ts:272`, `RelationCRUDRepository.ts:305` | **LIVE → KEEP** | Generic relation soft-delete/supersede lifecycle, distinct from employment dates. |
| `relations.is_current` | `RelationDatabaseHelper.ts:40,116`, `RelationCRUDRepository.ts:143,305` | **LIVE → KEEP** | Generic lifecycle column; unrelated to the `properties.is_current` JSON key used for employment status. |

**Net dishonesty is narrower than the review implied:** only two genuinely-dead columns (`entities.valid_from`, `relations.valid_from`). Everything the review called dead on `relations` (and `entities.valid_to`) is live.

### Employment-vocabulary split (discovered during the audit)

Employment temporality lives in `properties` JSON, not columns — but three write paths use **different keys**:

- `CompanyRelationManager.createWorksAtRelation` / `closePreviousEmployment` → `properties.start_date` / `end_date` / `is_current`.
- `linkedinCaptureReconcile.ts:173` and `linkedinTabDiffRelationApply.ts:101` → `properties.valid_from` / `is_current`.

A generated column reading only `$.start_date` would make every LinkedIn-captured job invisible to Story 56.2's queries. The chosen representation therefore **COALESCEs both vocabularies** (`start_date` then `valid_from`). Normalizing the three writers to one vocabulary is out of scope here (a Story 56.3 / follow-up concern, tracked as Open Question 1 below).

## Options considered (indexed employment representation)

- **A — STORED generated columns from `properties` JSON.** Rejected: SQLite **rejects adding a STORED generated column via `ALTER TABLE ADD COLUMN`** (only VIRTUAL is allowed via ALTER; STORED would force a full table rebuild). No upside over VIRTUAL for our access pattern.
- **B — VIRTUAL generated columns from `properties` JSON + partial range index. → CHOSEN.** Zero write-path change, no data backfill (they derive from JSON live), `properties` stays the single source of truth. A VIRTUAL generated column indexes and seeks identically to a stored one (verified: `EXPLAIN QUERY PLAN` → `SEARCH ... USING INDEX idx_relations_employment_dates`).
- **C — Real `start_date`/`end_date` columns + backfill + dual-write.** Rejected: adds a dual-write surface (`CompanyRelationManager`, the two LinkedIn paths) that can drift, for no query-planner advantage over B. B keeps exactly one writer (the JSON).
- **D — Expression index on `json_extract(properties, …)`, no columns.** Rejected: FR-AR39 asks for indexed employment temporal *columns*, and B gives named columns Story 56.2 can select without repeating a brittle `json_extract` expression.

## Decision

1. **Drop the two dead columns** — `entities.valid_from`, `relations.valid_from` — using `ALTER TABLE DROP COLUMN` (SQLite ≥ 3.35; the bundled build is 3.53). `idx_entities_temporal` keys on `(valid_from, valid_to)`, so it is dropped first and **not** recreated (nothing range-queries these columns). No 12-step table rebuild is needed — this avoids recreating ~28 indexes and 19 `contact_list_cache` triggers, the highest-risk part of the original plan.
2. **Keep** `entities.valid_to`, `relations.valid_to`, `relations.is_current` — all live per the audit.
3. **Add the indexed employment representation** (Option B): two VIRTUAL generated columns on `relations` —
   - `employment_start_date` = `CASE WHEN relation_type='works_at' THEN COALESCE(json_extract(properties,'$.start_date'), json_extract(properties,'$.valid_from')) END`
   - `employment_end_date` = `CASE WHEN relation_type='works_at' THEN COALESCE(json_extract(properties,'$.end_date'), json_extract(properties,'$.valid_to')) END`
   - Partial index `idx_relations_employment_dates ON relations(employment_start_date, employment_end_date) WHERE relation_type='works_at' AND deleted_at IS NULL`, mirroring the `idx_relations_employment_current` partial-index precedent. `ANALYZE relations` refreshes planner stats.
4. **Canonical source of employment dates:** `properties` JSON remains the single source of truth (one writer). The generated columns are a derived, indexed *read* surface. Story 56.2 reads the columns (indexed) and treats them as authoritative for querying.
5. **`relations.valid_from` fate (Open Question resolved):** dropped, not repurposed. It was always `null`; employment start already lives in `properties`, and unifying generic relation temporality with employment temporality is not needed for Epic 56.

## Rollback

`down()` reverses in opposite order: drop `idx_relations_employment_dates` and the two generated columns, re-add `valid_from` columns (shape only — they held no live data, so nothing is lost), and recreate `idx_entities_temporal` (its other key column `entities.valid_to` was never dropped). Both directions are covered by the migration test against a seeded DB.

## Guardrail (AC7) — "no column no code writes"

`tests/unit/database/no-dead-columns.test.ts` builds the **real** schema via the app's `createMigrator` chain (not the drifted `KG_SCHEMA` fixture) and asserts every live `entities`/`relations` column is classified in a committed manifest as `written` (writer cited in the audit table above), `db-managed`, or `generated`. A new column with no writer cannot be honestly classified `written`, so it fails the gate. This is the AC7 option-(a) architecture test, implemented as a mutation-proof manifest.

**Re-audit cadence:** update both the test manifest and this ADR's audit table whenever a migration adds, drops, or repurposes an `entities`/`relations` column. The guard fails loudly on any un-manifested schema change, which is the trigger.

## Consequences

- **+** Story 56.2's `asOf(date)` queries are index-backed (NFR-AR5 satisfiable). Verified `EXPLAIN QUERY PLAN` uses the partial index.
- **+** Zero employment write-path change; `properties` stays canonical; no backfill/dual-write drift risk.
- **+** The schema tells the truth (two dead columns gone) at far lower risk than a table rebuild.
- **−** Two representations of employment dates coexist (JSON + derived columns). Mitigated: columns are generated (cannot diverge from JSON).
- **−/known:** the three-vocabulary JSON split (`start_date` vs `valid_from`) is COALESCE'd, not normalized — tracked below.

## Open questions (for follow-up, not blocking 56.1)

1. **Normalize the employment JSON vocabulary.** The two LinkedIn-capture paths write `properties.valid_from` where `CompanyRelationManager` writes `properties.start_date`. COALESCE covers reads today; a Story 56.3 / cleanup should converge the writers on one key so the fallback can eventually be removed.
2. **`is_current` duplication.** Employment "currently here" is a `properties.is_current` JSON key AND partially implied by `employment_end_date IS NULL`. Story 56.2 should pick one signal for "current employer" and document it.

## Validation

- `EXPLAIN QUERY PLAN` for the `asOf` predicate → `SEARCH relations USING INDEX idx_relations_employment_dates` (not `SCAN`).
- `DROP COLUMN` after dropping the referencing index verified against SQLite 3.53.2.
- COALESCE generated column returns `start_date` when present, else `valid_from`, else `NULL`; `NULL` for non-`works_at` relations.
- Migration up/down round-trip and idempotency verified on fresh and seeded in-memory DBs.
