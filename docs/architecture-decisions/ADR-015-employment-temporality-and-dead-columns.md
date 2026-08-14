# ADR-015: Employment temporality indexed columns; drop the genuinely-dead temporal columns

**Status:** Accepted
**Date:** 2026-07-12
**Decision Makers:** Project owner (Olivier), AI pipeline assistant
**Story:** 56.1 — Temporal Columns Decided and Enforced (Epic 56 "Queryable Career History")
**Supersedes (in part):** the 2026-07-02 architecture review (UU-7, O-6) — see "Correcting the review" below.

---

## Context

Epic 56 makes "Where did Jane work in 2024?" answerable from **indexed** relation
temporality. Story 56.2 will build an `asOf(date)` query API; it needs a range
predicate on employment start/end dates that hits an index rather than scanning
every `works_at` row and calling `json_extract` per row.

The 2026-07-02 architecture review flagged two problems:

1. **Dead temporal columns.** `valid_from`/`valid_to` on `entities` and
   `relations` were described as columns nothing writes.
2. **Un-indexed employment history.** `works_at` start/end dates live only inside
   `properties` JSON (`$.start_date`, `$.end_date`, `$.is_current`), so
   point-in-time range queries have no index to use.

That review is **partially stale**. Before deciding anything, Story 56.1 requires
an **empirical per-column write-state audit** from live code (AC1). The audit
below is the evidence base for every drop/keep decision.

## AC1 — Per-column write-state audit (empirical, from live code)

Each verdict is backed by a grep of `src/` (excluding tests) for INSERT column
lists and `SET <col> = ` writes at story-implementation time.

| Column                | Written by (file:line)                                                                                                                                                                                    | Verdict                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `entities.valid_from` | **No writer found.** Every `INSERT INTO entities` omits it (`EntityCRUDRepository.ts:67`, `EntityCreateService.ts:226`, `EntityBatchService.ts:166`). No `SET valid_from = ` anywhere. Only read/transformed. | **DROP** (genuinely dead)      |
| `entities.valid_to`   | **LIVE.** `EntityLifecycleService.softDelete` (`EntityLifecycleService.ts:74`) writes `valid_to = <deletedAt>`; `EntityBatchService.ts:380,393` writes it on batch soft-delete; `EntityLifecycleService.restore` (`:217`) sets it back to NULL **and matches on it** in the `WHERE ... AND valid_to = ?` restore predicate (`:218`, `:232`). | **KEEP** (review was wrong here) |
| `relations.valid_from`| **No writer found.** `RelationDatabaseHelper.insertRelationToDatabase` binds literal `null` (`RelationDatabaseHelper.ts:41`). No UPDATE sets it non-null. Only read/transformed.                            | **DROP** (genuinely dead)      |
| `relations.valid_to`  | **LIVE.** `RelationshipCRUDService.endRelation` sets `valid_to = asOfDate, is_current = 0`; `deleteRelation`/`updateRelation` via `RelationDatabaseHelper.executeRelationUpdate`/`endRelation` (`RelationDatabaseHelper.ts:72,115`); `EntityLifecycleService` cascade (`:87`) and restore (`:229`). | **KEEP** (generic relation lifecycle) |
| `relations.is_current`| **LIVE.** `RelationDatabaseHelper` (insert `1`, `endRelation` → `0`), `RelationCRUDRepository.ts:305`, `RelationSearchHelper.ts:238`, `EntityLifecycleService` cascade/restore. Distinct from employment-current, which lives in `works_at` `properties.is_current` JSON. | **KEEP**                       |

### Correcting the review

- **CONFIRMED:** `entities.valid_from` and `relations.valid_from` are dead.
- **SUPERSEDED:** the review claimed `valid_to` and `is_current` are dead on both
  tables. In live code **`entities.valid_to`, `relations.valid_to`, and
  `relations.is_current` are all written** — by the generic soft-delete /
  supersede lifecycle. Dropping `entities.valid_to` would break
  `EntityLifecycleService.restore`, whose `WHERE ... AND valid_to = ?` predicate
  is the undo-matching key. **We keep all three.**

So the schema dishonesty is narrower than the review implied: exactly **two**
genuinely-dead columns (`entities.valid_from`, `relations.valid_from`), plus a
**representation split** — generic relation lifecycle uses temporal _columns_,
while employment lifecycle uses `properties` JSON _keys_ that are un-indexed for
range queries.

## Decision

1. **Drop the two dead columns** `entities.valid_from` and `relations.valid_from`
   via `ALTER TABLE ... DROP COLUMN` (SQLite 3.35+; the bundled
   `better-sqlite3-multiple-ciphers` reports **3.51.3**, verified at
   implementation time). Drop the now-orphaned `idx_entities_temporal` index
   first (it keys on `valid_from, valid_to`).

2. **Add VIRTUAL generated columns for employment temporality** on `relations`:
   - `works_at_start_date TEXT GENERATED ALWAYS AS (json_extract(properties,'$.start_date')) VIRTUAL`
   - `works_at_end_date   TEXT GENERATED ALWAYS AS (json_extract(properties,'$.end_date'))   VIRTUAL`

   These derive automatically from the existing `properties` JSON — **JSON stays
   the single source of truth and single writer**; the columns are a derived,
   indexable projection. No write-path change, no data backfill (the generated
   columns compute themselves from every row, existing and new; the range index
   materializes the computed value).

   **SQLite constraint (verified at implementation time):** `ALTER TABLE ... ADD
   COLUMN ... STORED` is rejected by SQLite ("cannot add a STORED column") — a
   STORED generated column can only be declared at `CREATE TABLE` time. `VIRTUAL`
   is addable via `ALTER`, is indexable, and is the established repo precedent
   (`entities.email_extracted`/`phone_extracted` in
   `20251026000000-add-advanced-performance-indexes.ts` are VIRTUAL). A VIRTUAL
   column plus an index on it gives the exact same query-planner behavior for
   range scans as STORED would — the index stores the computed values.

3. **Add a partial range index** scoped to active employment:
   `CREATE INDEX idx_relations_employment_dates ON relations(works_at_start_date, works_at_end_date) WHERE relation_type='works_at' AND deleted_at IS NULL`,
   mirroring the existing `idx_relations_employment_current` precedent. Run
   `ANALYZE relations` after.

4. **`relations.valid_from` fate (Open Question #2): DROP.** It is always `null`
   today and 56.2/56.3 model employment temporality on the new `works_at_*`
   columns, not on a generic relation "valid since". `created_at` already records
   row birth. Reintroducing a relation-level valid-since later is a clean additive
   migration if a future story needs it.

5. **Canonical source after this story (Open Question #4): `properties` JSON.**
   The generated columns are derived and read-only; there is exactly one writer
   (the JSON). Story 56.2 reads the columns for indexed range scans but treats
   JSON as authoritative for display.

## Null/dateless `start_date` handling (referenced by 56.2 and 56.3)

Neither the audit nor the numbered decisions above state this explicitly, so
recording it here since 56.2's query code and 56.3 AC7 both cite "the 56.1
null-start_date rule":

- **Point-in-time (`asOf(date)`) queries exclude dateless rows.** A `works_at`
  relation with a NULL `works_at_start_date` fails the `start_date <= date`
  range predicate by construction — there is no special-case filter for it;
  the same generated-column comparison from Decision item 3 excludes it
  naturally. A position with no known start date is treated as "cannot be
  proven active at `date`," not as "always active."
- **Dateless backfilled experiences store an explicit NULL, not a fabricated
  date.** When Story 56.3 backfills `experiences[]` extracted from a LinkedIn
  profile and a position has no start date, the inserted `works_at` row omits
  `properties.start_date` (NULL through to the generated
  `works_at_start_date` column) rather than substituting a placeholder or
  inferred date. JSON stays honest about what was actually observed (per the
  "JSON is canonical" decision above), and NULL keeps its single meaning
  everywhere: "not written."

## Options considered (indexed employment representation)

- **Option 1 — VIRTUAL generated columns from JSON (CHOSEN).** Zero write-path
  change, no backfill, JSON stays canonical, columns are derived + indexed.
  **Verified**: this repo already ships VIRTUAL generated columns
  (`entities.email_extracted`/`phone_extracted` in
  `20251026000000-add-advanced-performance-indexes.ts`, with a passing test), and
  a live probe on 3.51.3 confirmed `EXPLAIN QUERY PLAN` uses the index on a
  generated column (`SEARCH ... USING INDEX`) for a selective range. STORED was
  rejected because SQLite cannot ADD a STORED column via ALTER (see the SQLite
  constraint note above); VIRTUAL + index is equivalent for the planner.
- **Option 2 — Real columns + backfill + dual-write.** No dependency on
  generated-column support, but adds a dual-write surface in
  `CompanyRelationManager` / `RelationDatabaseHelper`; a future writer that
  forgets the column drifts. Rejected because Option 1 is available and removes
  the drift risk entirely (there is no second writer to forget).
- **Option 3 — Expression index on `json_extract` only.** Cheapest, no columns,
  but FR-AR39 asks for indexed employment temporal **columns**, and 56.2 would
  have to spell the exact `json_extract` expression to hit the index. Rejected —
  Option 1 satisfies both the "columns" and the "indexed" halves of FR-AR39.

## Rollback

Fully reversible; `down()` restores the pre-migration schema:

- Drop `idx_relations_employment_dates`; drop the two generated columns
  (`ALTER TABLE relations DROP COLUMN works_at_start_date` / `works_at_end_date`).
- Re-add the dead columns as plain nullable columns
  (`ALTER TABLE relations ADD COLUMN valid_from DATETIME`,
  `ALTER TABLE entities ADD COLUMN valid_from DATETIME`) and recreate
  `idx_entities_temporal`. They were always `NULL`, so no data is lost by the
  round-trip. `down()` restores the exact prior structure.

No table rebuild is needed in either direction: SQLite 3.35+ `DROP COLUMN`
handles the drops directly, which is far less error-prone than the 12-step
rebuild recipe (which would have to enumerate and recreate ~30 entities indexes,
3 generated columns, and cache triggers accumulated across later migrations).

## AC7 — "No dead column, no code writes" guardrail

Enforced by an **architecture test** (`tests/unit/database/no-dead-columns.test.ts`,
preferred Option (a)): it builds the canonical `entities`/`relations` schema from
the migration chain, and for every column asserts either (i) a writer exists in
`src/` (INSERT column list or `SET <col> =`), or (ii) the column is on an
explicit, commented allow-list of DB-defaulted / read-only / generated columns.
The test fails when a new column has no writer and is not allow-listed — catching
the next accidental dead column at CI time. The allow-list documents *why* each
exempt column needs no writer.

## Consequences

- Schema tells the truth: no column exists that nothing writes (dead ones dropped;
  live ones documented; new derived ones are self-writing generated columns).
- Story 56.2 has an index-backed range predicate on `works_at_start_date` /
  `works_at_end_date` (AC5).
- `properties.start_date`/`end_date`/`is_current` remain in JSON untouched (AC8) —
  dual representation, JSON canonical.
- The guardrail test keeps the invariant true going forward.
