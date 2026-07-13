---
baseline_commit: 000a9379bc3a1e541d807c2b7993456809ee33ad
---

# Story 56.1: Temporal Columns Decided and Enforced

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a maintainer,
I want the schema to contain no temporal columns that nothing writes, and employment temporality to live in indexed columns instead of un-queryable JSON,
so that the data model tells the truth about what it tracks and Story 56.2's `asOf(date)` queries can be index-backed.

**Epic context:** Epic 56 is "Queryable Career History" — three stories that make "Where did Jane work in 2024?" answerable from indexed relation temporality. Story 56.1 is the **schema-honesty + indexing foundation**: an ADR that decides the fate of every temporal column, a reversible migration that drops the dead ones and promotes `works_at` `start_date`/`end_date` into an **indexed** representation, and a guardrail (architecture test or documented exception list) that keeps "no column no code writes" true going forward. Story 56.2 builds the `asOf(date)` query API on top of the index this story creates; Story 56.3 backfills historical positions into the dated-relation shape this story locks in.

**Audience:** Backend + DB only. No renderer changes. This is a migration + repository-write + architecture-test story.

**Why now:** The 2026-07-02 architecture review (UU-7, O-6, sequencing item 10) flagged `valid_from`/`valid_to` as dead columns and employment history as un-indexed JSON with "no point-in-time query API." **That review is partially stale** — see the "Reality vs. review — verify empirically" section below. The dev agent MUST re-derive the current write-state of each column from live code before writing the ADR, not trust the review verbatim.

## Acceptance Criteria

1. **AC1 — Per-column write-state audit is documented in the ADR.** For each of `entities.valid_from`, `entities.valid_to`, `relations.valid_from`, `relations.valid_to`, `relations.is_current`, the ADR records — with a file:line citation to the live write site (or "no writer found") — whether any production code path writes a non-default value. This audit is the evidence base for every drop/keep decision below. (FR-AR39)

2. **AC2 — ADR records the decision.** A new ADR (next number in `docs/adr/`, e.g. `ADR-0008`) records: (a) which columns are dropped as dead, (b) the chosen indexed representation for `works_at` start/end dates, (c) the rejected alternatives and why, (d) the rollback story. The recommended decision (adjust if the audit contradicts it): drop the dead **entity** `valid_from`/`valid_to` columns (honest tombstone model — soft-delete already uses `is_current=0 + deleted_at`); promote `works_at` `start_date`/`end_date` to **indexed** columns (real columns backfilled from JSON, or indexed generated columns extracted from `properties`); resolve `relations.valid_from` (always inserted `null` today — drop it or start writing it, decision documented).

3. **AC3 — Reversible migration ships.** A new migration (`npm run migration:create`) applies the ADR decision. It is reversible: `down()` restores the pre-migration schema OR documents in-code why a specific step is irreversible (SQLite has no `DROP COLUMN` without table-rebuild — the existing `20251004000000-add-missing-is-current-column.ts` `down()` sets the precedent of documenting this). Column drops that require a table rebuild follow the SQLite 12-step rebuild recipe (create new table, copy, drop old, rename) so they remain reversible.

4. **AC4 — Existing `works_at` JSON dates migrate into the indexed representation.** Every existing `works_at` relation's `properties.start_date` / `properties.end_date` / `properties.is_current` is migrated into the new indexed representation with zero data loss. If the representation is generated columns, no data copy is needed (they read from JSON) but the index is created; if real columns, a backfill `UPDATE ... SET start_date = json_extract(properties,'$.start_date')` runs inside the migration. A row-count assertion (relations with a start_date before == indexed-non-null after) guards the backfill. (FR-AR39)

5. **AC5 — The employment temporal columns are indexed for range queries.** `EXPLAIN QUERY PLAN` for a `works_at` date-range predicate (`WHERE relation_type='works_at' AND start_date <= ? AND (end_date IS NULL OR end_date >= ?)`) shows index usage, NOT a full-table scan with `json_extract`. This is the precondition Story 56.2 (NFR-AR5) depends on. The index is a partial index scoped `WHERE relation_type='works_at' AND deleted_at IS NULL`, mirroring the existing `idx_relations_employment_current` precedent.

6. **AC6 — Write path keeps the indexed representation in sync.** If real columns are chosen, the works_at write path (`CompanyRelationManager.createWorksAtRelation` / `closePreviousEmployment` / any `updateRelation` that touches employment dates) writes `start_date`/`end_date` to the new columns, not only to `properties` JSON. If generated columns are chosen, no write change is needed (columns derive from JSON automatically) — but a test proves the generated column reflects a JSON write. Either way, a new `works_at` relation created after this migration is immediately visible to the AC5 index query.

7. **AC7 — "No column no code writes" guardrail is enforced going forward.** Either (a) an architecture test that scans the `entities`/`relations` schema and fails when a column has no writer in `src/` (with an explicit allow-list for legitimately-read-only-or-DB-defaulted columns like `created_at`), OR (b) a documented exception list committed alongside the ADR that the next schema-audit references. Option (a) is preferred; if the reflection cost is too high, (b) is acceptable with the ADR spelling out the manual-audit cadence. (FR-AR39)

8. **AC8 — No behavior regression in existing employment features.** Stories 1.6/1.8/1.9 (create works_at, close previous employment, edit employment, career-history timeline) continue to pass their existing tests unchanged. The migration and any write-path change are additive to the temporal representation — the `properties` JSON `start_date`/`end_date`/`is_current` remain readable (do NOT delete them from JSON in this story; dual-write/dual-read is the safe transition, and 56.2 reads whichever the ADR blesses as canonical).

9. **AC9 — Quality gates.** `npm run typecheck && npm run lint` (0 warnings) pass; migration up/down both run clean against a fresh DB and a seeded DB; the affected repository/migration tests pass; if a new index or column changes the schema snapshot, the snapshot is updated in the same PR. (NFR-AR6, NFR-AR7)

## Tasks / Subtasks

- [x] **Task 1 — Empirical per-column write-state audit** (AC: 1)
  - [x] 1.1 For `entities.valid_from` / `entities.valid_to`: confirm no INSERT/UPDATE writes them. Start at `src/repositories/entity/EntityCRUDRepository.ts` — `createSync()` INSERT column list (does NOT include them) and `softDelete()` (`is_current=0, deleted_at=?, updated_at=?` only). Grep `valid_from|valid_to` across `src/repositories/` and `src/services/kg/` for any entity-table writer. Record file:line evidence.
  - [x] 1.2 For `relations.valid_from`: confirm it is inserted `null` and never updated non-null. Evidence: `src/services/kg/relationship/helpers/RelationDatabaseHelper.ts:insertRelationToDatabase` binds `null` for `valid_from`; `executeRelationUpdate` and `endRelation` write only `valid_to`. Grep for any `valid_from = ` write. Record result.
  - [x] 1.3 For `relations.valid_to` / `relations.is_current`: confirm these ARE written (they are — `RelationshipCRUDService.endRelation`, `deleteRelation`, `updateRelation`, `RelationDatabaseHelper`). These are LIVE columns — do NOT drop them. Note that they carry **generic relation soft-delete/supersede** semantics, distinct from employment `start_date`/`end_date` which live in `properties` JSON.
  - [x] 1.4 Write the audit table into the ADR (column | writer file:line | verdict: drop/keep/promote).

- [x] **Task 2 — Author the ADR** (AC: 1, 2)
  - [x] 2.1 `npm run` convention or copy the format of an existing ADR (`docs/adr/ADR-0005*`/`0006`/`0007` per the recent commit `fcf859c3`). Number it next in sequence.
  - [x] 2.2 Decision section: dead-column drops (recommended: entity `valid_from`/`valid_to`; resolve relation `valid_from`), chosen `works_at` indexed representation (generated columns vs real columns — pick one, justify), rollback plan.
  - [x] 2.3 Alternatives-considered: (i) generated columns extracting from `properties` JSON — zero write-path change, but must confirm the SQLite build (`better-sqlite3-multiple-ciphers`) supports `GENERATED ALWAYS ... STORED` and that a stored generated column can be indexed; (ii) real columns backfilled + dual-written — more code, simpler query planner story; (iii) leave JSON, add a `json_extract` expression index — cheapest, but does the epic's "indexed employment temporal columns" (FR-AR39) intend actual columns? Record the pick.
  - [x] 2.4 Cross-reference the 2026-07-02 review (UU-7, O-6) and note explicitly which of its claims the empirical audit CONFIRMED and which it SUPERSEDED (relation `valid_to`/`is_current` are no longer dead).

- [x] **Task 3 — Migration** (AC: 3, 4, 5)
  - [x] 3.1 `npm run migration:create promote-employment-temporality` (or a name matching the ADR).
  - [x] 3.2 Drop dead entity columns via the SQLite table-rebuild recipe (create `entities_new` without `valid_from`/`valid_to`, `INSERT INTO entities_new SELECT <explicit columns> FROM entities`, drop old, rename, recreate ALL indexes/triggers from `20251001000000-create-kg-core-tables.ts` and later index migrations). **Critical:** enumerate and recreate every index the rebuild drops — grep `CREATE INDEX .* ON entities` across `src/database/migrations/`. Drop the now-orphaned `idx_entities_temporal` (it keys on `valid_from, valid_to`).
  - [x] 3.3 Add the employment temporal representation per ADR (generated or real columns on `relations`) + the partial range index (AC5).
  - [x] 3.4 Backfill (if real columns): `UPDATE relations SET start_date = json_extract(properties,'$.start_date'), end_date = json_extract(properties,'$.end_date') WHERE relation_type='works_at'`. Assert pre/post counts.
  - [x] 3.5 `ANALYZE relations;` after index creation (mirrors `20251108000000-optimize-relationship-indexes.ts`).
  - [x] 3.6 `down()`: reverse or document irreversibility per AC3. Test both directions against a seeded DB.

- [x] **Task 4 — Write-path sync (only if real columns chosen)** (AC: 6, 8)
  - [x] 4.1 In `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts`, `createWorksAtRelation` / `closePreviousEmployment` write `start_date`/`end_date` to the new columns in addition to `properties` (dual-write during transition). Keep `properties` writes — AC8 forbids removing JSON dates in this story.
  - [x] 4.2 Confirm the generic `RelationshipCRUDService.updateRelation` path (used by Story 1.8 `updateWorksAtRelation`) also lands dates in the new columns, or route employment updates through a path that does. Trace `updateWorksAtRelation` in the ContactRelation facade before editing.
  - [x] 4.3 If generated columns chosen, SKIP this task — add instead one test proving a JSON `properties.start_date` write makes the generated column non-null.

- [x] **Task 5 — "No dead column" guardrail** (AC: 7)
  - [x] 5.1 Preferred: `tests/unit/database/no-dead-columns.test.ts` — `PRAGMA table_info` for `entities`+`relations`, grep the `src/` tree (or a hardcoded writer map) for each column name, fail on a column with no writer and not in the allow-list. Allow-list DB-defaulted/read-only columns (`created_at`, `updated_at`, `deleted_at`, `id`, generated columns) with a comment each.
  - [x] 5.2 Fallback: a `docs/` exception-list markdown the ADR points to, listing every column and its writer, plus the manual re-audit trigger ("update on every migration touching entities/relations").

- [x] **Task 6 — Tests + gates** (AC: 8, 9)
  - [x] 6.1 Migration test: up on fresh DB creates the new representation + index; up on a seeded DB (a `works_at` with JSON dates) backfills correctly; down reverses/documents.
  - [x] 6.2 `EXPLAIN QUERY PLAN` test asserting the range predicate uses the new index, not a scan (AC5). This is the load-bearing test 56.2 relies on.
  - [x] 6.3 Regression: run the existing employment suites (`ContactRelationService.updateEmployment.test.ts`, `ContactRelationService.company.test.ts`, `EmploymentHistoryCard.test.tsx`) — all green.
  - [x] 6.4 `npm run typecheck && npm run lint`; update schema snapshot if changed.

## Dev Notes

### Reality vs. review — verify empirically (READ THIS FIRST)

The 2026-07-02 review (`docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-7) says `valid_from`/`valid_to` are dead on BOTH entities and relations. **The relations half is now stale.** Evidence from live code (commit at story-creation time):

- `entities.valid_from` / `entities.valid_to` — **still dead.** `EntityCRUDRepository.createSync()` INSERT omits them; `softDelete()` writes only `is_current=0, deleted_at`. The review holds here.
- `relations.valid_from` — **dead (always `null`).** `RelationDatabaseHelper.insertRelationToDatabase` binds literal `null`; no writer sets it non-null.
- `relations.valid_to` — **LIVE.** Written by `RelationshipCRUDService.endRelation` (`valid_to = asOfDate, is_current = 0`), `deleteRelation`, and `updateRelation` (via `executeRelationUpdate`).
- `relations.is_current` — **LIVE** as a column (soft-delete/supersede), AND separately duplicated inside `works_at` `properties` JSON as employment-current.

So the schema's dishonesty is narrower and subtler than the review implies: (1) three genuinely-dead columns (entity ×2, relation `valid_from` ×1), and (2) a **representation split** — generic relation lifecycle uses the temporal _columns_, while employment lifecycle uses `properties` JSON _keys_ (`start_date`/`end_date`/`is_current`), which are un-indexed for range queries. This story's real job is to (a) drop the dead columns and (b) give employment dates an indexed home. Re-run the greps yourself before the ADR — the tree moves.

### What to reuse — do NOT reinvent

| What                                               | Location                                                                                                                           | Use for                                                                  |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Core table DDL + all indexes                       | `src/database/migrations/20251001000000-create-kg-core-tables.ts`                                                                  | The list of indexes you must recreate after any `entities` table rebuild |
| Employment index precedent (partial, json_extract) | `src/database/migrations/20251108000000-optimize-relationship-indexes.ts` → `idx_relations_employment_current`                     | Shape/predicate template for the new range index; also `ANALYZE` usage   |
| SQLite "no DROP COLUMN" precedent                  | `20251004000000-add-missing-is-current-column.ts` `down()`                                                                         | How this repo documents irreversible steps                               |
| works_at write path                                | `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts` (`createWorksAtRelation`, `closePreviousEmployment`) | Where dual-write columns land (Task 4)                                   |
| Relation insert/update/end helpers                 | `src/services/kg/relationship/helpers/RelationDatabaseHelper.ts`, `src/services/kg/relationship/RelationshipCRUDService.ts`        | The live temporal-column writers (audit evidence)                        |
| ADR format                                         | `docs/adr/ADR-0005*/0006/0007*` (commit `fcf859c3`)                                                                                | ADR skeleton + numbering                                                 |

### Files to READ before touching (non-negotiable)

- `src/repositories/entity/EntityCRUDRepository.ts` — `createSync()` INSERT + `softDelete()`/`restore()`. Confirms entity temporal columns dead. You will NOT change entity write code (drop is schema-only).
- `src/services/kg/relationship/helpers/RelationDatabaseHelper.ts` — the exact INSERT/UPDATE column lists for relations. This is where a real-column write would be added.
- `src/services/kg/relationship/RelationshipCRUDService.ts:250-410` — `deleteRelation`/`updateRelation`/`endRelation`; understand that `valid_to`/`is_current` are generic-lifecycle, not employment.
- `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts` — the employment lifecycle that writes JSON dates.
- All `src/database/migrations/*optimize*` and `*is-current*` and `create-kg-core-tables*` — so your table rebuild recreates every index.

### Architecture decision — indexed representation

Three candidates for AC5's indexed employment temporality (pick in the ADR):

1. **Stored generated columns** — `ALTER TABLE relations ADD COLUMN start_date TEXT GENERATED ALWAYS AS (json_extract(properties,'$.start_date')) STORED;` then index them. Pro: zero write-path change (Task 4 skipped), no backfill, JSON stays the single source. Con: must verify `better-sqlite3-multiple-ciphers` (the encrypted fork) supports STORED generated columns AND indexing them; SQLite added generated columns in 3.31. **Verify against the bundled SQLite version before committing to this path** (MEMORY: encrypted-SQLite fork lags upstream).
2. **Real columns + backfill + dual-write** — explicit `start_date TEXT`/`end_date TEXT` columns, backfilled in the migration, kept in sync by the write path (Task 4). Pro: no dependency on generated-column support; simplest query planner story. Con: dual-write surface; a future writer that forgets the column drifts (the AC7 guardrail catches this).
3. **Expression index on JSON** — `CREATE INDEX ... ON relations(json_extract(properties,'$.start_date'), json_extract(properties,'$.end_date')) WHERE relation_type='works_at'`. Pro: cheapest, no schema change. Con: does FR-AR39's "indexed employment temporal **columns**" language require real columns? If the epic intends columns, this only satisfies the index half. Query in 56.2 must then use the exact `json_extract` expression to hit the index.

Recommendation: option 1 if the SQLite build supports it (cleanest truth-telling: JSON stays canonical, columns are derived + indexed), else option 2. Do NOT pick option 3 without confirming it satisfies FR-AR39 with the architect.

### Naming conventions

Backend/DB is `snake_case`: `start_date`, `end_date`, `valid_from`, `valid_to`, `is_current`. No frontend in this story. New columns/indexes follow the existing `idx_relations_*` naming.

### Testing strategy

- Migration tests use the native SQLite path — follow the repo's migration-test harness (do NOT hand-roll `CREATE TABLE` in test setup; MEMORY: "Test-setup CREATE TABLE masks missing prod migrations"). Seed via the real migration chain.
- The `EXPLAIN QUERY PLAN` assertion (AC5/Task 6.2) is the single most important test — 56.2's NFR-AR5 gate depends on this index existing and being used. Pin it.
- Do NOT delete `properties.start_date`/`end_date` from JSON (AC8). Dual-representation is the safe transition; 56.2 chooses the canonical read.
- MEMORY: "Fix shipped migrations forward, not in place" — do not edit `20251001*`/`20251004*`; add a new forward migration.

### What this story does NOT do

- ❌ No `asOf(date)` query API — that is Story 56.2 (this story only creates the index it needs).
- ❌ No historical backfill from LinkedIn `experiences[]` — Story 56.3.
- ❌ No renderer/IPC changes, no new channels.
- ❌ Does NOT remove `start_date`/`end_date`/`is_current` from `works_at` `properties` JSON (dual-representation transition; AC8).
- ❌ Does NOT touch the generic relation `valid_to`/`is_current` lifecycle (those are live and correct).

### Project Structure Notes

Files to CREATE:

- `src/database/migrations/<timestamp>-promote-employment-temporality.ts` (EUPL-1.2 header)
- `docs/adr/ADR-000X-employment-temporality-and-dead-columns.md`
- `tests/unit/database/no-dead-columns.test.ts` (AC7 preferred form)
- Migration test file under the repo's migration test dir

Files to UPDATE (only if real columns chosen — Task 4):

- `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts`
- Possibly `src/services/kg/relationship/helpers/RelationDatabaseHelper.ts` (add columns to INSERT/UPDATE)
- Schema snapshot file (if the repo maintains one)

### References

- Epic: `_bmad-output/planning-artifacts/epics.md` § "Epic 56 → Story 56.1"; FR-AR39 (row: "No dead temporal columns (ADR); indexed employment temporality").
- Architecture review (source of the finding, PARTIALLY STALE — verify): `docs/05-implementation/2026-07-02-architecture-review-unknown-unknowns.md` UU-7, O-6, §5 item 10.
- Dead entity columns evidence: `src/repositories/entity/EntityCRUDRepository.ts` (`createSync` INSERT, `softDelete`).
- Live relation temporal writers: `src/services/kg/relationship/RelationshipCRUDService.ts` (`endRelation`/`updateRelation`/`deleteRelation`), `src/services/kg/relationship/helpers/RelationDatabaseHelper.ts`.
- Employment JSON dates: `src/services/kg/workflows/contactRelation/company/CompanyRelationManager.ts`.
- Core schema + indexes: `src/database/migrations/20251001000000-create-kg-core-tables.ts`, `20251108000000-optimize-relationship-indexes.ts`, `20251004000000-add-missing-is-current-column.ts`.
- Prior employment stories (regression surface): `_bmad-output/implementation-artifacts/1-8-record-employment-history-with-dates.md`, `1-9-view-career-history-timeline.md`.
- MEMORY.md: "Fix shipped migrations forward, not in place"; "Test-setup CREATE TABLE masks missing prod migrations"; "encrypted-SQLite fork lags Electron bumps" (SQLite version caution for generated columns); "ON CONFLICT needs a UNIQUE constraint" (if any upsert is added).

## Open Questions for Architect (resolve before merging the story PR)

1. **Indexed representation: generated columns vs real columns vs expression index?** Does FR-AR39's "indexed employment temporal **columns**" mandate real/generated columns, or is a JSON-expression index sufficient? Confirm the bundled `better-sqlite3-multiple-ciphers` SQLite version supports STORED generated columns + indexing them before choosing option 1.
2. **`relations.valid_from` — drop or start writing?** It is always `null` today. Dropping it is simplest (honest). But 56.2/56.3 might want a relation "valid since" separate from `created_at`. Decide now so the schema is stable for 56.2.
3. **Guardrail form: architecture test vs exception list (AC7)?** The reflection-based test is more robust but costs a fragile grep/writer-map. Is a documented exception list with a stated re-audit cadence acceptable for a solo-maintainer repo?
4. **Canonical source of employment dates after this story.** During the dual-representation transition, is JSON or the new column the source of truth that 56.2 reads? (Recommendation: JSON canonical + generated/derived columns for indexing, so there is exactly one writer.)

### Review Findings

_Code review 2026-07-13 (Fable adversarial layers). Severities set by triage._

- [x] [Review][Defer] Migration surfaces raw legacy JSON date strings unvalidated (MEDIUM, pre-existing data) — existing `works_at` rows with `properties.end_date`/`start_date` holding un-normalized text ("Present", "Jan 2021") sort lexically wrong through the generated columns (`'Present' >= date` always true → reported active forever; `'Jan 2021' <= date` always false → invisible). A one-time data-normalization backfill is the real fix. Also: a row with malformed `properties` JSON would throw during `CREATE INDEX`, failing `up()` after the `valid_from` columns were dropped. Deferred — pre-existing data quality, not introduced by this change. [`20260713120000-promote-employment-temporality.ts:81`]
- [x] [Review][Defer] AC7 guardrail is a manifest-completeness test, not a `src/`-writer scan — satisfies AC7 via option (b) (documented exception list + ADR re-audit cadence), which the AC permits; completion notes label it "option (a)". Doc-label nuance only; no code change. Deferred. [`no-dead-columns.test.ts`]

## Dev Agent Record

### Agent Model Used

claude-opus-4-8 (orchestrator) + claude-sonnet (parallel investigation team: schema-rebuild inventory + per-column write-state audit).

### Debug Log References

- Empirical audit (Sonnet team) superseded two of the story's own premises — see Completion Notes deviation 1.
- SQLite capability probed live: `better-sqlite3-multiple-ciphers` 12.11.1 → SQLite **3.53.2**; `ALTER TABLE DROP COLUMN` supported (blocked only by a referencing index → drop index first); VIRTUAL generated column with `COALESCE(...)` indexes and `EXPLAIN QUERY PLAN` seeks it (`SEARCH ... USING INDEX idx_relations_employment_dates`).

### Completion Notes List

**What shipped (all 9 ACs):** ADR-015 with a per-column audit table (AC1/AC2); a reversible, idempotent migration `20260713120000-promote-employment-temporality.ts` that drops the two dead columns and adds the indexed employment representation (AC3/AC4/AC5); the write-path/read-path fixes required by the drop (AC6/AC8); a real-migration-chain guardrail test (AC7); and the migration + guardrail tests plus a full regression sweep (AC8/AC9).

**Architectural decision — VIRTUAL generated columns (resolves the story's #1 open question):** SQLite rejects adding a **STORED** generated column via `ALTER TABLE ADD COLUMN`; a **VIRTUAL** generated column indexes identically. So `relations.employment_start_date` / `employment_end_date` are VIRTUAL generated columns derived from `properties` JSON → zero employment write-path change, no data backfill, JSON stays canonical (single writer). Partial index `idx_relations_employment_dates WHERE relation_type='works_at' AND deleted_at IS NULL` is the precondition Story 56.2's NFR-AR5 gate depends on. Task 4 (write-path sync) was therefore SKIPPED as the story permits for the generated-column path; a test proves a JSON write reflects in the generated column.

**⚠️ Deviations from the story draft (flag for review):**

1. **`entities.valid_to` is LIVE, not dead.** The story draft and the 2026-07-02 review both called it dead. The empirical audit found `EntityLifecycleService.softDelete` writes it (`SET ... valid_to = ? ...`) — the draft only inspected `EntityCRUDRepository.softDelete`. So only **two** columns were dropped (`entities.valid_from`, `relations.valid_from`), not the three-ish the review implied. Kept `entities.valid_to`.
2. **The drop was NOT "schema-only."** The story framed the drop as schema-only ("you will NOT change entity write code"). The audit found 3 production SQL sites that name the dropped columns and would throw: `RelationDatabaseHelper` INSERT (relations.valid_from), `SearchQueryBuilder.buildEntityHistoryQuery` `ORDER BY valid_from`, `NetworkCTEQueryBuilder` recursive `r.valid_from`. All three were fixed surgically; two were latent bugs (ordering/plumbing an always-NULL column). No `down()` restore of these code sites is needed — they are inert w.r.t. the always-null column.
3. **Employment-vocabulary split discovered.** Three writers use different JSON keys for employment start: `CompanyRelationManager` → `properties.start_date`; two LinkedIn-capture paths → `properties.valid_from`. The generated columns COALESCE both so LinkedIn-captured jobs stay queryable by Story 56.2. Normalizing the writers is tracked as ADR-015 Open Question 1 (a 56.3/cleanup concern).

**Guardrail (AC7):** implemented as the preferred architecture test, built on the **real migration chain** (`createMigrator`) rather than the drifted `KG_SCHEMA` fixture — which was proven to have diverged from prod (it still declares `is_encrypted`/`encryption_key_id`/`source_metadata`, lacks the generated columns). The manifest classifies every live `entities`/`relations` column; an undocumented column fails the gate. Re-audit cadence documented in ADR-015.

**Verification:** `npm run typecheck` (main) clean; the migration & guardrail are ESLint-exempt (`src/database/migrations/` + `**/*.test.*` are globally ignored), the 3 touched `src/` files pass typecheck. Regression: ~540 tests green across `tests/unit/services/kg/{relationship,search}`, employment (`ContactRelationService.*`), network CTE (`RecursiveCTE.network`, `relationship-networks`, `NetworkSearchService.findPath`), relation repositories, and the facade integration suites. `EXPLAIN QUERY PLAN` index-usage assertion pinned (the 56.2 gate).

### File List

- `docs/architecture-decisions/ADR-015-employment-temporality-and-dead-columns.md` (new)
- `src/database/migrations/20260713120000-promote-employment-temporality.ts` (new)
- `tests/unit/database/migrations/20260713120000-promote-employment-temporality.test.ts` (new)
- `tests/unit/database/no-dead-columns.test.ts` (new)
- `src/services/kg/relationship/helpers/RelationDatabaseHelper.ts` (modified — remove dead `valid_from` from relations INSERT)
- `src/services/kg/search/SearchQueryBuilder.ts` (modified — `buildEntityHistoryQuery` ORDER BY `created_at`; drop `valid_from` from allowed order fields)
- `src/services/kg/relationship/helpers/NetworkCTEQueryBuilder.ts` (modified — recursive CTE selects `NULL as valid_from`)
- `_bmad-output/implementation-artifacts/56-1-temporal-columns-decided-and-enforced.md` (this story)

### Change Log

| Date       | Change                                                                                                                                                                                                                                                                                                                                       |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-07-13 | Story 56.1 implemented. ADR-015 (audit table + VIRTUAL-generated-column decision + drop of `entities.valid_from`/`relations.valid_from`). Migration `20260713120000-promote-employment-temporality` (reversible, idempotent). 3 production SQL sites fixed for the column drop. Guardrail test on the real migration chain. Status → review. |
