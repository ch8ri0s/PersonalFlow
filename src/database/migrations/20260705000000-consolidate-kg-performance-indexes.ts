// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Consolidate the "performance index" sprawl on entities/relations.
 *
 * AUDIT FINDINGS (see docs referenced in PR / task description for the full
 * inventory table):
 *
 * 1. PREDICATE MISMATCH: Several partial indexes created in
 *    20251001000000, 20251004192346, 20251023000000, 20251026000000 and
 *    20251108000000 are guarded by `WHERE is_current = 1 AND deleted_at IS
 *    NULL` (entities) or `WHERE deleted_at IS NULL` (relations), while the
 *    actual hot-path queries (RelationSearchHelper.executeSearch /
 *    findBetweenEntities / existsBetween / countByEntity,
 *    RelationQueryRepository.search / findByEntityId / relationExists,
 *    EntityQueryHelper.findByEmail / findByPhone / searchByName) filter on
 *    `is_current = 1` alone (a recent commit made every soft-delete writer
 *    stamp `is_current` and `deleted_at` together, so the two predicates are
 *    extensionally aligned going forward — but SQLite's partial-index
 *    matcher is syntactic: it only uses a partial index when the query's
 *    WHERE clause literally contains every term of the index predicate).
 *    A query with `is_current = 1` in its WHERE does NOT syntactically
 *    imply `deleted_at IS NULL`, so these indexes were never selected by
 *    the planner for the is_current-only callers — pure write overhead.
 *
 * 2. REDUNDANT DUPLICATES:
 *    - `idx_relations_covering` was (re)defined with two different column
 *      shapes across 20251001000000 (5 cols incl. created_at) and
 *      20251023000000 (4 cols). Because both use
 *      `CREATE INDEX IF NOT EXISTS`, the live shape on any given database
 *      depends on which migration happened to create it first for that
 *      install's history — this migration normalizes to a single shape.
 *    - `idx_entities_type_current_created` is defined verbatim in both
 *      20251001000000 and 20251023000000 (harmless no-op duplication, but
 *      still carries the broken predicate from finding #1).
 *    - `idx_entities_type_current` (20251004192346) is a redundant subset
 *      of `idx_entities_type_current_created` (same leading columns) and
 *      shares the same broken predicate.
 *    - Email lookup was indexed three different ways:
 *      `idx_entities_email_value` (20251001, `WHERE type = 'Email'`),
 *      `idx_entities_email_address` (20251023, `WHERE type = 'Email' AND
 *      is_current = 1`), and `idx_entities_email_extracted` (20251026, on
 *      the `email_extracted` generated column, `WHERE type = 'Email' AND
 *      is_current = 1 AND deleted_at IS NULL`). The actual query
 *      (EntityQueryHelper.findByEmail) filters
 *      `type = 'Email' AND json_extract(properties, '$.address') = ? AND
 *      is_current = 1` — this matches `idx_entities_email_address`
 *      exactly. It does NOT match `idx_entities_email_extracted` (different
 *      expression form — CASE-wrapped generated column vs raw
 *      `json_extract`, and an unmatched `deleted_at IS NULL` predicate
 *      term), and `email_extracted` has zero readers anywhere in
 *      src/**. Phone lookup has the identical three-way split
 *      (`idx_entities_phone_value` / `idx_entities_phone_number` /
 *      `idx_entities_phone_extracted`), same resolution.
 *    - `idx_relations_validation` and `idx_relations_stats_outgoing`
 *      (both 20251108000000) are byte-for-byte identical index
 *      definitions under different names.
 *    - `idx_relations_stats_incoming` (20251108000000) is a redundant
 *      subset of the re-keyed `idx_relations_to_type_current` below (a
 *      `to_entity_id`-only count query is served just as well by the wider
 *      `(to_entity_id, relation_type)` index).
 *    - Several "covering" indexes (`idx_relations_covering`,
 *      `idx_relations_from_covering`, `idx_relations_to_covering`,
 *      `idx_relations_covering_full`) embed the `properties` JSON blob to
 *      make the index "covering". This never pays off: every reader does
 *      `SELECT *` (RelationSearchHelper, RelationQueryRepository), which
 *      also needs `id`, `confidence`, `valid_from`, `valid_to`,
 *      `updated_at`, `created_by`, `updated_by` — columns NOT in the
 *      index — so SQLite still performs a table row lookup per match.
 *      Embedding `properties` therefore only adds write amplification
 *      (the JSON blob is duplicated into the B-tree on every insert/update)
 *      with no query-time benefit.
 *    - `idx_entities_validation` (20251108000000) indexes `entities(id, ...)`
 *      — `id` is already the table's PRIMARY KEY (automatic unique index),
 *      so this partial secondary index is dead weight for point lookups.
 *    - The Apple-Contacts `entities(type = 'SyncState', ...)` indexes
 *      (`idx_entities_sync_apple_id`, `idx_entities_sync_contact_id`,
 *      `idx_entities_sync_status`, `idx_entities_sync_direction`) and the
 *      Contact apple-identifier indexes (`idx_entities_contact_apple_id`,
 *      `idx_entities_contact_last_sync`) are dead: no reader in src/**
 *      ever queries `entities` with `type = 'SyncState'` or these JSON
 *      paths — sync state moved to the dedicated `apple_sync_state` table
 *      per ADR-003 (see the migration's own comment).
 *
 * WHAT THIS MIGRATION DOES NOT TOUCH (verified still correctly used, or
 * out of bounded scope):
 *   - `idx_relations_from_type` (20251023000000): kept `WHERE deleted_at
 *     IS NULL` as-is. `RelationBatchRepository.findToEntityIdsByFromIds`
 *     and the `findOrphanedEntityIds` relations subquery filter
 *     `deleted_at IS NULL` WITHOUT `is_current`, and this index still
 *     serves them. Re-keying it to `is_current = 1` would regress those
 *     two callers, so it is left untouched and a *new*, additive index
 *     (`idx_relations_from_active`) is created for the is_current-only
 *     callers instead.
 *   - `idx_relations_unique_active`: a UNIQUE constraint (not a read
 *     optimization) whose `deleted_at IS NULL` predicate is explicitly
 *     relied upon by tombstone-consistency comments in
 *     RelationCRUDRepository.ts / RelationSearchHelper.ts. Changing its
 *     predicate is a correctness concern, not a perf cleanup — left as-is.
 *   - `idx_relations_bidirectional`, `idx_relations_all_entities`,
 *     `idx_relations_temporal`, `idx_relations_email_primary`,
 *     `idx_relations_employment_current`, `idx_relations_has_sync_state`,
 *     `idx_relations_has_email_optimized`, `idx_relations_has_phone_optimized`,
 *     `idx_entities_type_confidence_current`,
 *     `idx_entities_created_desc_current`, `idx_entities_contact_company`,
 *     `idx_relations_type_confidence`, `idx_entities_updated_recent`,
 *     `idx_entities_created_after`, `idx_entities_name_lower`,
 *     `idx_entities_temporal`: no predicate mismatch evidence found against
 *     current callers; left untouched to keep this migration's blast
 *     radius bounded to the audited findings.
 *   - The `email_extracted` / `phone_extracted` / `company_id_extracted`
 *     generated columns themselves are NOT dropped (SQLite requires a full
 *     table recreate to drop a generated column; they are VIRTUAL so carry
 *     zero storage cost once unindexed) — only their now-redundant indexes
 *     are removed.
 *
 * down() LIMITATION: because of finding #2 (IF NOT EXISTS install-history
 * variance), there is no single "the" pre-consolidation state to restore.
 * down() recreates the shapes a FRESH install would have ended up with had
 * all prior migrations run in order (e.g. `idx_relations_covering` is
 * restored as the 5-column 20251001000000 shape, since that migration runs
 * before 20251023000000 and its `IF NOT EXISTS` would have won on a fresh
 * database). Databases whose install history produced a different shape
 * will not be restored byte-for-byte.
 */

export async function up(db: Database.Database): Promise<void> {
  console.log('Consolidating Knowledge Graph performance indexes...');

  // ==========================================================
  // 1. DROP dead / redundant / covering-with-properties indexes
  // ==========================================================
  db.exec(`
    -- entities: broken-predicate subset of idx_entities_type_current_created
    DROP INDEX IF EXISTS idx_entities_type_current;

    -- entities: superseded email/phone lookup variants (see header)
    DROP INDEX IF EXISTS idx_entities_email_value;
    DROP INDEX IF EXISTS idx_entities_email_extracted;
    DROP INDEX IF EXISTS idx_entities_phone_value;
    DROP INDEX IF EXISTS idx_entities_phone_extracted;

    -- entities: dead SyncState / apple-identifier indexes (zero readers)
    DROP INDEX IF EXISTS idx_entities_sync_apple_id;
    DROP INDEX IF EXISTS idx_entities_sync_contact_id;
    DROP INDEX IF EXISTS idx_entities_sync_status;
    DROP INDEX IF EXISTS idx_entities_sync_direction;
    DROP INDEX IF EXISTS idx_entities_contact_apple_id;
    DROP INDEX IF EXISTS idx_entities_contact_last_sync;

    -- entities: redundant with the automatic PRIMARY KEY index on id
    DROP INDEX IF EXISTS idx_entities_validation;

    -- relations: covering indexes embedding "properties" (no benefit, see header)
    DROP INDEX IF EXISTS idx_relations_covering;
    DROP INDEX IF EXISTS idx_relations_from_covering;
    DROP INDEX IF EXISTS idx_relations_to_covering;
    DROP INDEX IF EXISTS idx_relations_covering_full;

    -- relations: literal duplicates of idx_relations_from_type
    DROP INDEX IF EXISTS idx_relations_validation;
    DROP INDEX IF EXISTS idx_relations_stats_outgoing;

    -- relations: redundant subset of the re-keyed idx_relations_to_type_current
    DROP INDEX IF EXISTS idx_relations_stats_incoming;
  `);
  console.log('  - Dropped dead/redundant/covering-with-properties indexes');

  // ==========================================================
  // 2. RE-KEY partial predicates to match actual hot-query filters
  // ==========================================================

  // Entity type + is_current listing (RelationQueryRepository-equivalent
  // pattern for entities: "type=? AND is_current=1 ORDER BY created_at DESC").
  db.exec(`DROP INDEX IF EXISTS idx_entities_type_current_created;`);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_type_current_created
    ON entities(type, is_current, created_at DESC)
    WHERE is_current = 1
  `);

  // Reverse relation traversal (RelationQueryRepository.findToEntity /
  // getEntityRelationsByDirection('incoming') / RelationStatsRepository —
  // all filter `to_entity_id = ? AND is_current = 1`, no deleted_at term).
  // The old shape indexed is_current as a data column while keying the
  // partial predicate on deleted_at IS NULL — under that predicate
  // is_current is constant (always 1), so it added nothing but bloat.
  db.exec(`DROP INDEX IF EXISTS idx_relations_to_type_current;`);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_relations_to_type_current
    ON relations(to_entity_id, relation_type)
    WHERE is_current = 1
  `);
  console.log('  - Re-keyed partial predicates to is_current = 1');

  // ==========================================================
  // 3. Ensure the single canonical email/phone lookup variant exists
  // ==========================================================
  // Matches EntityQueryHelper.findByEmail / findByPhone exactly:
  // `type = 'Email' AND json_extract(properties, '$.address') = ? AND is_current = 1`
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_email_address
    ON entities(json_extract(properties, '$.address'))
    WHERE type = 'Email' AND is_current = 1
  `);
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_phone_number
    ON entities(json_extract(properties, '$.number'))
    WHERE type = 'Phone' AND is_current = 1
  `);
  console.log('  - Ensured canonical email/phone lookup indexes exist');

  // ==========================================================
  // 4. ADD a lean, properties-free composite for is_current-only "from"
  //    traversal (replaces the removed covering variants for this shape).
  //    idx_relations_from_type (deleted_at IS NULL) is left untouched
  //    alongside this — it still serves the deleted_at-only batch callers.
  // ==========================================================
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_relations_from_active
    ON relations(from_entity_id, relation_type, to_entity_id)
    WHERE is_current = 1
  `);
  console.log('  - Created idx_relations_from_active');

  console.log('  - Running ANALYZE to refresh query planner statistics');
  db.exec('ANALYZE');

  console.log('✓ Knowledge Graph performance indexes consolidated');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Reverting Knowledge Graph performance index consolidation...');
  console.log(
    '  NOTE: restores the fresh-install canonical pre-consolidation shapes; ' +
      'databases whose install history produced a different shape for the ' +
      'formerly-duplicated indexes (see header) will not be restored byte-for-byte.'
  );

  // Drop what this migration added / re-keyed
  db.exec(`
    DROP INDEX IF EXISTS idx_relations_from_active;
    DROP INDEX IF EXISTS idx_entities_type_current_created;
    DROP INDEX IF EXISTS idx_relations_to_type_current;
  `);

  // Restore pre-consolidation shapes (fresh-install canonical — see header)
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_type_current_created
    ON entities(type, is_current, created_at DESC)
    WHERE is_current = 1 AND deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_entities_type_current
    ON entities(type, is_current)
    WHERE is_current = 1 AND deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_entities_email_value
    ON entities(json_extract(properties, '$.address'))
    WHERE type = 'Email';

    CREATE INDEX IF NOT EXISTS idx_entities_email_extracted
    ON entities(email_extracted)
    WHERE type = 'Email' AND is_current = 1 AND deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_entities_phone_value
    ON entities(json_extract(properties, '$.number'))
    WHERE type = 'Phone';

    CREATE INDEX IF NOT EXISTS idx_entities_phone_extracted
    ON entities(phone_extracted)
    WHERE type = 'Phone' AND is_current = 1 AND deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_entities_sync_apple_id
    ON entities(type, json_extract(properties, '$.apple_identifier'))
    WHERE type = 'SyncState' AND is_current = 1;

    CREATE INDEX IF NOT EXISTS idx_entities_sync_contact_id
    ON entities(type, json_extract(properties, '$.contact_id'))
    WHERE type = 'SyncState' AND is_current = 1;

    CREATE INDEX IF NOT EXISTS idx_entities_sync_status
    ON entities(type, json_extract(properties, '$.sync_status'))
    WHERE type = 'SyncState' AND is_current = 1;

    CREATE INDEX IF NOT EXISTS idx_entities_sync_direction
    ON entities(type, json_extract(properties, '$.sync_direction'), json_extract(properties, '$.sync_status'))
    WHERE type = 'SyncState' AND is_current = 1;

    CREATE INDEX IF NOT EXISTS idx_entities_contact_apple_id
    ON entities(type, json_extract(properties, '$.apple_identifier'))
    WHERE type = 'Contact' AND json_extract(properties, '$.apple_identifier') IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_entities_contact_last_sync
    ON entities(type, json_extract(properties, '$.last_apple_sync'))
    WHERE type = 'Contact' AND json_extract(properties, '$.last_apple_sync') IS NOT NULL;

    CREATE INDEX IF NOT EXISTS idx_entities_validation
    ON entities(id, is_current, deleted_at)
    WHERE is_current = 1 AND deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_relations_covering
    ON relations(from_entity_id, relation_type, to_entity_id, created_at, properties)
    WHERE deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_relations_from_covering
    ON relations(from_entity_id, relation_type, to_entity_id, properties)
    WHERE deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_relations_to_covering
    ON relations(to_entity_id, relation_type, from_entity_id, properties)
    WHERE deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_relations_covering_full
    ON relations(from_entity_id, relation_type, to_entity_id, properties, confidence, created_at)
    WHERE deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_relations_validation
    ON relations(from_entity_id, relation_type, deleted_at)
    WHERE deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_relations_stats_outgoing
    ON relations(from_entity_id, relation_type, deleted_at)
    WHERE deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_relations_stats_incoming
    ON relations(to_entity_id, deleted_at)
    WHERE deleted_at IS NULL;

    CREATE INDEX IF NOT EXISTS idx_relations_to_type_current
    ON relations(to_entity_id, relation_type, is_current)
    WHERE deleted_at IS NULL;
  `);

  console.log('✓ Knowledge Graph performance index consolidation reverted');
}
