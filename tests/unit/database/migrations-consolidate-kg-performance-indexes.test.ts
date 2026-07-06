/**
 * Migration Test: 20260705000000-consolidate-kg-performance-indexes
 *
 * Verifies the index-consolidation migration that:
 *  1. Re-keys partial-index predicates from `is_current = 1 AND deleted_at
 *     IS NULL` (or bare `deleted_at IS NULL`) to `is_current = 1`, matching
 *     the actual hot-path query filters.
 *  2. Drops redundant/duplicate/dead indexes (covering-with-properties
 *     variants, verbatim duplicates, unused email/phone/SyncState variants).
 *  3. Adds one new lean index (`idx_relations_from_active`) for the
 *     is_current-only "from" traversal shape.
 *
 * Drives the real migration chain (core tables -> is_current column ->
 * apple sync state table -> apple sync indexes -> perf indexes -> advanced
 * perf indexes -> relationship indexes -> this migration) against an
 * in-memory better-sqlite3 database, then uses EXPLAIN QUERY PLAN to prove
 * the hot queries use an index (not a full table scan).
 *
 * @module tests/unit/database/migrations-consolidate-kg-performance-indexes.test.ts
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 to use a real database for migration tests.
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  QueryPlanAssertions,
  createQueryPlanAssertions,
} from '../../helpers/queryPlanAssertions';

type DatabaseInstance = BetterSqlite3.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  return db;
}

function indexExists(db: DatabaseInstance, indexName: string): boolean {
  const result = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(indexName) as { name: string } | undefined;
  return !!result;
}

/** Raw SQL the index was created with, per sqlite_master. Null if absent. */
function indexSql(db: DatabaseInstance, indexName: string): string | null {
  const result = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(indexName) as { sql: string | null } | undefined;
  return result ? result.sql : null;
}

/** Run the full prerequisite migration chain up to (not including) the
 * consolidation migration under test. Mirrors the subset used by the
 * existing "Full Migration Chain" describe block in migrations.test.ts. */
async function runPrerequisiteChain(db: DatabaseInstance): Promise<void> {
  const core = await import(
    '../../../src/database/migrations/20251001000000-create-kg-core-tables'
  );
  const isCurrent = await import(
    '../../../src/database/migrations/20251004000000-add-missing-is-current-column'
  );
  const appleSyncState = await import(
    '../../../src/database/migrations/20251004120000-create-apple-sync-state-table'
  );
  const appleSyncIndexes = await import(
    '../../../src/database/migrations/20251004192346-add-apple-sync-indexes'
  );
  const perfIndexes = await import(
    '../../../src/database/migrations/20251023000000-add-performance-indexes'
  );
  const advancedPerfIndexes = await import(
    '../../../src/database/migrations/20251026000000-add-advanced-performance-indexes'
  );
  const relationshipIndexes = await import(
    '../../../src/database/migrations/20251108000000-optimize-relationship-indexes'
  );

  await core.up(db);
  await isCurrent.up(db);
  await appleSyncState.up(db);
  await appleSyncIndexes.up(db);
  await perfIndexes.up(db);
  await advancedPerfIndexes.up(db);
  await relationshipIndexes.up(db);
}

async function loadMigrationUnderTest() {
  return import(
    '../../../src/database/migrations/20260705000000-consolidate-kg-performance-indexes'
  );
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Migration: 20260705000000-consolidate-kg-performance-indexes', () => {
  describe('Sanity: full prerequisite chain runs cleanly', () => {
    it('runs the full prerequisite chain plus the consolidation migration without error', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        const migration = await loadMigrationUnderTest();
        await expect(migration.up(db)).resolves.not.toThrow();

        const tables = db
          .prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`)
          .all() as Array<{ name: string }>;
        const tableNames = tables.map((t) => t.name);
        expect(tableNames).toContain('entities');
        expect(tableNames).toContain('relations');
        expect(tableNames).toContain('apple_sync_state');
      } finally {
        db.close();
      }
    });
  });

  describe('DROP: dead / redundant / covering-with-properties indexes', () => {
    it('removes the broken-predicate and redundant entity indexes', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        // Baseline: the pre-consolidation indexes exist
        expect(indexExists(db, 'idx_entities_type_current')).toBe(true);
        expect(indexExists(db, 'idx_entities_email_value')).toBe(true);
        expect(indexExists(db, 'idx_entities_email_extracted')).toBe(true);
        expect(indexExists(db, 'idx_entities_phone_value')).toBe(true);
        expect(indexExists(db, 'idx_entities_phone_extracted')).toBe(true);
        expect(indexExists(db, 'idx_entities_sync_apple_id')).toBe(true);
        expect(indexExists(db, 'idx_entities_contact_apple_id')).toBe(true);
        expect(indexExists(db, 'idx_entities_validation')).toBe(true);

        const migration = await loadMigrationUnderTest();
        await migration.up(db);

        expect(indexExists(db, 'idx_entities_type_current')).toBe(false);
        expect(indexExists(db, 'idx_entities_email_value')).toBe(false);
        expect(indexExists(db, 'idx_entities_email_extracted')).toBe(false);
        expect(indexExists(db, 'idx_entities_phone_value')).toBe(false);
        expect(indexExists(db, 'idx_entities_phone_extracted')).toBe(false);
        expect(indexExists(db, 'idx_entities_sync_apple_id')).toBe(false);
        expect(indexExists(db, 'idx_entities_sync_contact_id')).toBe(false);
        expect(indexExists(db, 'idx_entities_sync_status')).toBe(false);
        expect(indexExists(db, 'idx_entities_sync_direction')).toBe(false);
        expect(indexExists(db, 'idx_entities_contact_apple_id')).toBe(false);
        expect(indexExists(db, 'idx_entities_contact_last_sync')).toBe(false);
        expect(indexExists(db, 'idx_entities_validation')).toBe(false);
      } finally {
        db.close();
      }
    });

    it('removes covering-with-properties and duplicate relation indexes', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        expect(indexExists(db, 'idx_relations_covering')).toBe(true);
        expect(indexExists(db, 'idx_relations_from_covering')).toBe(true);
        expect(indexExists(db, 'idx_relations_to_covering')).toBe(true);
        expect(indexExists(db, 'idx_relations_covering_full')).toBe(true);
        expect(indexExists(db, 'idx_relations_validation')).toBe(true);
        expect(indexExists(db, 'idx_relations_stats_outgoing')).toBe(true);
        expect(indexExists(db, 'idx_relations_stats_incoming')).toBe(true);

        const migration = await loadMigrationUnderTest();
        await migration.up(db);

        expect(indexExists(db, 'idx_relations_covering')).toBe(false);
        expect(indexExists(db, 'idx_relations_from_covering')).toBe(false);
        expect(indexExists(db, 'idx_relations_to_covering')).toBe(false);
        expect(indexExists(db, 'idx_relations_covering_full')).toBe(false);
        expect(indexExists(db, 'idx_relations_validation')).toBe(false);
        expect(indexExists(db, 'idx_relations_stats_outgoing')).toBe(false);
        expect(indexExists(db, 'idx_relations_stats_incoming')).toBe(false);
      } finally {
        db.close();
      }
    });

    it('leaves idx_relations_from_type and idx_relations_unique_active untouched', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        const migration = await loadMigrationUnderTest();
        await migration.up(db);

        // Still present, still keyed on deleted_at IS NULL (serves
        // findToEntityIdsByFromIds / orphan detection, see migration header)
        expect(indexExists(db, 'idx_relations_from_type')).toBe(true);
        expect(indexSql(db, 'idx_relations_from_type')).toContain(
          'deleted_at IS NULL'
        );

        // UNIQUE constraint, correctness-critical — untouched
        expect(indexExists(db, 'idx_relations_unique_active')).toBe(true);
        expect(indexSql(db, 'idx_relations_unique_active')).toContain(
          'deleted_at IS NULL'
        );
      } finally {
        db.close();
      }
    });
  });

  describe('RE-KEY: predicates now match is_current = 1', () => {
    it('re-keys idx_entities_type_current_created off deleted_at', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        const migration = await loadMigrationUnderTest();
        await migration.up(db);

        expect(indexExists(db, 'idx_entities_type_current_created')).toBe(
          true
        );
        const sql = indexSql(db, 'idx_entities_type_current_created');
        expect(sql).toContain('is_current = 1');
        expect(sql).not.toContain('deleted_at');
      } finally {
        db.close();
      }
    });

    it('re-keys idx_relations_to_type_current off deleted_at', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        const migration = await loadMigrationUnderTest();
        await migration.up(db);

        expect(indexExists(db, 'idx_relations_to_type_current')).toBe(true);
        const sql = indexSql(db, 'idx_relations_to_type_current');
        expect(sql).toContain('is_current = 1');
        expect(sql).not.toContain('deleted_at');
      } finally {
        db.close();
      }
    });

    it('ensures the canonical email/phone lookup indexes exist', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        const migration = await loadMigrationUnderTest();
        await migration.up(db);

        expect(indexExists(db, 'idx_entities_email_address')).toBe(true);
        expect(indexExists(db, 'idx_entities_phone_number')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('creates the new idx_relations_from_active index', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        const migration = await loadMigrationUnderTest();
        await migration.up(db);

        expect(indexExists(db, 'idx_relations_from_active')).toBe(true);
        const sql = indexSql(db, 'idx_relations_from_active');
        expect(sql).toContain('is_current = 1');
      } finally {
        db.close();
      }
    });
  });

  describe('Idempotency', () => {
    it('running up() twice does not throw and leaves a stable index set', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        const migration = await loadMigrationUnderTest();
        await migration.up(db);
        await expect(migration.up(db)).resolves.not.toThrow();

        expect(indexExists(db, 'idx_entities_type_current_created')).toBe(
          true
        );
        expect(indexExists(db, 'idx_relations_from_active')).toBe(true);
        expect(indexExists(db, 'idx_relations_covering')).toBe(false);
      } finally {
        db.close();
      }
    });
  });

  describe('down()', () => {
    it('restores the fresh-install canonical pre-consolidation shapes', async () => {
      const db = createTestDatabase();
      try {
        await runPrerequisiteChain(db);
        const migration = await loadMigrationUnderTest();
        await migration.up(db);

        await expect(migration.down(db)).resolves.not.toThrow();

        // New/re-keyed indexes are gone
        expect(indexExists(db, 'idx_relations_from_active')).toBe(false);

        // Pre-consolidation shapes are back
        expect(indexExists(db, 'idx_entities_type_current')).toBe(true);
        expect(indexExists(db, 'idx_entities_email_value')).toBe(true);
        expect(indexExists(db, 'idx_entities_email_extracted')).toBe(true);
        expect(indexExists(db, 'idx_relations_covering')).toBe(true);
        expect(indexExists(db, 'idx_relations_validation')).toBe(true);
        expect(indexExists(db, 'idx_relations_stats_incoming')).toBe(true);

        const typeCurrentCreatedSql = indexSql(
          db,
          'idx_entities_type_current_created'
        );
        expect(typeCurrentCreatedSql).toContain('deleted_at IS NULL');

        const toTypeCurrentSql = indexSql(db, 'idx_relations_to_type_current');
        expect(toTypeCurrentSql).toContain('deleted_at IS NULL');
      } finally {
        db.close();
      }
    });
  });

  describe('EXPLAIN QUERY PLAN: hot queries use an index, not a table scan', () => {
    let db: DatabaseInstance;
    let queryPlan: QueryPlanAssertions;

    beforeEach(async () => {
      db = createTestDatabase();
      await runPrerequisiteChain(db);
      const migration = await loadMigrationUnderTest();
      await migration.up(db);
      queryPlan = createQueryPlanAssertions(db);

      // Seed representative rows
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES ('contact-1', 'Contact', 'Jane Doe', '{}', 1, ?, ?)`
      ).run(now, now);
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES ('email-1', 'Email', 'jane@example.com', '{"address":"jane@example.com"}', 1, ?, ?)`
      ).run(now, now);
      db.prepare(
        `INSERT INTO entities (id, type, name, properties, is_current, created_at, updated_at)
         VALUES ('phone-1', 'Phone', '+41791234567', '{"number":"+41791234567"}', 1, ?, ?)`
      ).run(now, now);
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES ('rel-1', 'contact-1', 'email-1', 'has_email', '{}', 1, ?, ?)`
      ).run(now, now);
    });

    afterEach(() => {
      db.close();
    });

    it('uses an index for entity type + is_current lookups (idx_entities_type_current_created)', () => {
      const result = queryPlan.analyzeIndexUsage(
        `SELECT * FROM entities WHERE type = 'Contact' AND is_current = 1 ORDER BY created_at DESC`
      );
      expect(result.isTableScan).toBe(false);
      expect(result.usesIndex).toBe(true);
      expect(result.indexName).toBe('idx_entities_type_current_created');
    });

    it('uses an index for relation from + type + is_current lookups (idx_relations_from_active)', () => {
      const result = queryPlan.analyzeIndexUsage(
        `SELECT * FROM relations WHERE from_entity_id = ? AND relation_type = ? AND is_current = 1`,
        ['contact-1', 'has_email']
      );
      expect(result.isTableScan).toBe(false);
      expect(result.usesIndex).toBe(true);
      expect(result.indexName).toBe('idx_relations_from_active');
    });

    it('uses an index for relation to + type + is_current lookups (idx_relations_to_type_current)', () => {
      const result = queryPlan.analyzeIndexUsage(
        `SELECT * FROM relations WHERE to_entity_id = ? AND relation_type = ? AND is_current = 1`,
        ['email-1', 'has_email']
      );
      expect(result.isTableScan).toBe(false);
      expect(result.usesIndex).toBe(true);
      expect(result.indexName).toBe('idx_relations_to_type_current');
    });

    // NOTE on the next three tests: on a trivially small in-memory table
    // (a handful of rows) SQLite's cost-based planner may pick a different
    // *also-valid* index than the one this migration targets, since with
    // near-zero row-count differences several partial indexes look equally
    // cheap (this is not representative of a production-sized table). To
    // get a deterministic, row-count-independent proof that the targeted
    // index is *syntactically usable* for the query (the actual property
    // the predicate re-key fixes), we force the plan through it with
    // `INDEXED BY`: SQLite raises "no query solution" at prepare time if a
    // partial index's WHERE predicate is not implied by the query — so a
    // successful, non-SCAN plan here is direct proof the predicate now
    // matches.

    it('the email lookup can use idx_entities_email_address (forced via INDEXED BY)', () => {
      const plan = queryPlan.getQueryPlan(
        `SELECT * FROM entities INDEXED BY idx_entities_email_address
         WHERE type = 'Email' AND json_extract(properties, '$.address') = ? AND is_current = 1`,
        ['jane@example.com']
      );
      const details = plan.map((p) => p.detail);
      expect(details.some((d) => d.includes('USING INDEX idx_entities_email_address'))).toBe(true);
      expect(details.some((d) => d.startsWith('SCAN'))).toBe(false);
    });

    it('the phone lookup can use idx_entities_phone_number (forced via INDEXED BY)', () => {
      const plan = queryPlan.getQueryPlan(
        `SELECT * FROM entities INDEXED BY idx_entities_phone_number
         WHERE type = 'Phone' AND (json_extract(properties, '$.number') = ? OR json_extract(properties, '$.number') = ?) AND is_current = 1`,
        ['+41791234567', '41791234567']
      );
      const details = plan.map((p) => p.detail);
      expect(details.some((d) => d.includes('USING INDEX idx_entities_phone_number'))).toBe(true);
    });

    it('does not regress the deleted_at-only batch lookup (idx_relations_from_type)', () => {
      // Mirrors RelationBatchRepository.findToEntityIdsByFromIds, which
      // filters `deleted_at IS NULL` without `is_current` — must keep
      // using idx_relations_from_type (left untouched by this migration).
      // A neutral relation_type is used so the planner isn't tempted by
      // the unrelated `idx_relations_has_email` (WHERE relation_type =
      // 'has_email') partial index that also happens to match this row.
      const plan = queryPlan.getQueryPlan(
        `SELECT DISTINCT to_entity_id FROM relations INDEXED BY idx_relations_from_type
         WHERE from_entity_id IN (?) AND relation_type = ? AND deleted_at IS NULL`,
        ['contact-1', 'reports_to']
      );
      const details = plan.map((p) => p.detail);
      expect(details.some((d) => d.includes('USING INDEX idx_relations_from_type'))).toBe(true);
    });
  });
});
