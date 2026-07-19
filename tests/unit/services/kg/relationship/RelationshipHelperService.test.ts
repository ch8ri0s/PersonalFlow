// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for RelationshipHelperService — the high-logic-density composite
 * operations (symmetric create + rollback, replace, clone, merge, employment
 * rotation), run against a REAL in-memory SQLite via the shared IDatabaseAccess
 * adapter so the delegated CRUD paths and the bulk-insert transaction execute
 * for real.
 *
 * Fixture discipline: `works_at` employment currency lives in
 * properties.is_current (JSON), NOT the row-level is_current column (that one
 * is the soft-delete flag). updateContactCompany tests keep the two apart.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import Database from 'better-sqlite3';
import { RelationshipHelperService } from '../../../../../src/services/kg/relationship/RelationshipHelperService';
import type { RelationshipCRUDService } from '../../../../../src/services/kg/relationship/RelationshipCRUDService';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';

function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
    exec: (sql: string) => rawDb.exec(sql),
    withTransaction: (cb) => rawDb.transaction(cb as any)(),
    beginTransaction: () => rawDb.prepare('BEGIN').run(),
    commit: () => rawDb.prepare('COMMIT').run(),
    commitTransaction: () => rawDb.prepare('COMMIT').run(),
    rollback: () => rawDb.prepare('ROLLBACK').run(),
    rollbackTransaction: () => rawDb.prepare('ROLLBACK').run(),
    isConnected: () => true,
    initialize: async () => {},
  } as IDatabaseAccess;
}

function createSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE entities (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      name TEXT,
      properties TEXT,
      is_current INTEGER NOT NULL DEFAULT 1,
      created_at TEXT,
      updated_at TEXT
    );
    CREATE TABLE relations (
      id TEXT PRIMARY KEY,
      from_entity_id TEXT NOT NULL,
      to_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties TEXT,
      confidence REAL DEFAULT 1.0,
      source TEXT,
      is_current INTEGER NOT NULL DEFAULT 1,
      valid_to TEXT,
      created_at TEXT,
      updated_at TEXT,
      deleted_at TEXT,
      created_by TEXT,
      updated_by TEXT
    );
    -- Mirrors idx_relations_unique_active from the live schema: at most one
    -- ACTIVE (deleted_at IS NULL) row per (from, to, type). Lets tests force a
    -- create failure on the second leg of a symmetric create.
    CREATE UNIQUE INDEX idx_relations_unique_active
      ON relations(from_entity_id, to_entity_id, relation_type)
      WHERE deleted_at IS NULL;
  `);
}

function seedEntity(db: Database.Database, id: string, type = 'Contact'): void {
  db.prepare(
    'INSERT INTO entities (id, type, name, is_current, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)'
  ).run(id, type, id, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
}

function relationRows(db: Database.Database, where = '1=1'): any[] {
  return db
    .prepare(`SELECT * FROM relations WHERE ${where} ORDER BY created_at`)
    .all();
}

describe('RelationshipHelperService', () => {
  let db: Database.Database;
  let service: RelationshipHelperService;

  beforeEach(() => {
    db = new Database(':memory:');
    createSchema(db);
    for (const id of [
      'alice',
      'bob',
      'acme',
      'globex',
      'email-old',
      'email-new',
      'dup-1',
      'dup-2',
      'primary-c',
    ]) {
      seedEntity(db, id, id.startsWith('email') ? 'Email' : 'Contact');
    }
    service = new RelationshipHelperService(makeDbAccess(db));
    // Bracket access to the private delegate — established test pattern; keeps
    // relationship-type validation (covered elsewhere) out of these tests.
    (
      service as unknown as { crudService: RelationshipCRUDService }
    ).crudService.setValidationEnabled(false);
  });

  afterEach(() => {
    db.close();
  });

  describe('createSymmetricRelation', () => {
    it('creates BOTH directions with the same type and properties', async () => {
      const result = await service.createSymmetricRelation({
        entity1: 'alice',
        entity2: 'bob',
        type: 'colleague_of',
        properties: { since: '2024-01-01' },
        userId: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data!.forward.from_entity_id).toBe('alice');
      expect(result.data!.forward.to_entity_id).toBe('bob');
      expect(result.data!.reverse.from_entity_id).toBe('bob');
      expect(result.data!.reverse.to_entity_id).toBe('alice');

      const rows = relationRows(db, "relation_type = 'colleague_of'");
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(JSON.parse(row.properties)).toEqual({ since: '2024-01-01' });
        expect(row.is_current).toBe(1);
      }
    });

    it('rolls back the forward relation when the reverse create fails', async () => {
      // Pre-existing bob→alice row makes the reverse leg violate the unique
      // active index, so only the forward leg would otherwise survive.
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES ('pre-1', 'bob', 'alice', 'colleague_of', '{}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      ).run();

      const result = await service.createSymmetricRelation({
        entity1: 'alice',
        entity2: 'bob',
        type: 'colleague_of',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Failed to create reverse relation');
      // Forward leg must be rolled back (soft-deleted), not left dangling.
      const forwardActive = relationRows(
        db,
        "from_entity_id = 'alice' AND to_entity_id = 'bob' AND is_current = 1"
      );
      expect(forwardActive).toHaveLength(0);
    });
  });

  describe('replaceRelationship', () => {
    it('soft-deletes the old relation and creates the new one', async () => {
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES ('old-rel', 'alice', 'email-old', 'has_email', '{"is_primary":true}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      ).run();

      const result = await service.replaceRelationship({
        from: 'alice',
        oldTo: 'email-old',
        newTo: 'email-new',
        type: 'has_email',
        properties: { is_primary: true },
        userId: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data!.to_entity_id).toBe('email-new');

      const oldRow = db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get('old-rel') as any;
      expect(oldRow.is_current).toBe(0);
      expect(oldRow.deleted_at).not.toBeNull();

      const active = relationRows(
        db,
        "relation_type = 'has_email' AND is_current = 1"
      );
      expect(active).toHaveLength(1);
      expect(active[0].to_entity_id).toBe('email-new');
    });

    it('fails without touching anything when no matching relation exists', async () => {
      const result = await service.replaceRelationship({
        from: 'alice',
        oldTo: 'email-old',
        newTo: 'email-new',
        type: 'has_email',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('No existing relationship found');
      expect(relationRows(db)).toHaveLength(0);
    });
  });

  describe('cloneRelationship', () => {
    it('copies properties/confidence to a new from-entity and stamps a clone source', async () => {
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, confidence, is_current, created_at, updated_at)
         VALUES ('src-rel', 'alice', 'email-old', 'has_email', '{"is_primary":true}', 0.8, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      ).run();

      const result = await service.cloneRelationship(
        'src-rel',
        'bob',
        'user-1'
      );

      expect(result.success).toBe(true);
      const clone = result.data!;
      expect(clone.from_entity_id).toBe('bob');
      expect(clone.to_entity_id).toBe('email-old');
      expect(clone.relation_type).toBe('has_email');
      expect(clone.properties).toEqual({ is_primary: true });
      expect(clone.confidence).toBe(0.8);
      expect(clone.source).toBe('cloned_from_src-rel');
    });

    it('fails for an unknown or soft-deleted source relation', async () => {
      const result = await service.cloneRelationship('ghost-rel', 'bob');
      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');
    });
  });

  describe('mergeRelationships', () => {
    beforeEach(() => {
      // dup-1 and dup-2 are duplicates being merged into primary-c.
      const ins = db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, confidence, is_current, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      );
      ins.run(
        'd1-email',
        'dup-1',
        'email-old',
        'has_email',
        '{"is_primary":true}',
        0.9
      );
      ins.run(
        'd1-work',
        'dup-1',
        'acme',
        'works_at',
        '{"is_current":true}',
        1.0
      );
      ins.run('d2-email', 'dup-2', 'email-new', 'has_email', '{}', 1.0);
      // primary already has this exact relation → must be SKIPPED, not duplicated.
      ins.run('p-email', 'primary-c', 'email-old', 'has_email', '{}', 1.0);
    });

    it('moves source relations to the target, skipping ones the target already has', async () => {
      const result = await service.mergeRelationships({
        sourceEntityIds: ['dup-1', 'dup-2'],
        targetEntityId: 'primary-c',
        userId: 'user-1',
      });

      expect(result.success).toBe(true);
      expect(result.data).toEqual({ merged: 2, skipped: 1, errors: [] });

      const targetRels = relationRows(
        db,
        "from_entity_id = 'primary-c' AND is_current = 1"
      );
      // pre-existing p-email + merged works_at + merged has_email(email-new)
      expect(targetRels).toHaveLength(3);
      const merged = targetRels.filter((r) =>
        r.source?.startsWith('merged_from_')
      );
      expect(merged.map((r) => r.source).sort()).toEqual([
        'merged_from_dup-1',
        'merged_from_dup-2',
      ]);
      const work = targetRels.find((r) => r.relation_type === 'works_at')!;
      // Properties and confidence travel with the merge.
      expect(JSON.parse(work.properties)).toEqual({ is_current: true });
      expect(work.confidence).toBe(1.0);
    });

    it('honours the relationTypes filter and ignores a source equal to the target', async () => {
      const result = await service.mergeRelationships({
        sourceEntityIds: ['dup-1', 'primary-c'],
        targetEntityId: 'primary-c',
        relationTypes: ['works_at'],
      });

      expect(result.data).toEqual({ merged: 1, skipped: 0, errors: [] });
      const targetWork = relationRows(
        db,
        "from_entity_id = 'primary-c' AND relation_type = 'works_at'"
      );
      expect(targetWork).toHaveLength(1);
      expect(targetWork[0].to_entity_id).toBe('acme');
    });

    it('leaves source relations untouched (merge copies, it does not delete)', async () => {
      await service.mergeRelationships({
        sourceEntityIds: ['dup-1'],
        targetEntityId: 'primary-c',
      });

      const sourceRels = relationRows(
        db,
        "from_entity_id = 'dup-1' AND is_current = 1"
      );
      expect(sourceRels).toHaveLength(2);
    });
  });

  describe('updateContactCompany (employment rotation)', () => {
    it('marks the old works_at historical via properties.is_current=false and creates the new current one', async () => {
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES ('old-job', 'alice', 'acme', 'works_at', '{"is_current":true,"position":"engineer"}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      ).run();

      const result = await service.updateContactCompany(
        'alice',
        'globex',
        'Staff Engineer'
      );

      expect(result.success).toBe(true);
      expect(result.data!.historical?.id).toBe('old-job');
      expect(result.data!.current.to_entity_id).toBe('globex');
      expect(result.data!.current.properties).toMatchObject({
        position: 'Staff Engineer',
        is_current: true,
      });

      const oldRow = db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get('old-job') as any;
      const oldProps = JSON.parse(oldRow.properties);
      // Employment currency flips in the PROPERTIES JSON…
      expect(oldProps.is_current).toBe(false);
      expect(oldProps.end_date).toEqual(expect.any(String));
      expect(oldRow.valid_to).not.toBeNull();
      // …while the ROW-level is_current (soft-delete flag) stays 1: the
      // historical stint is still part of the graph, not deleted.
      expect(oldRow.is_current).toBe(1);
    });

    // Updating to the contact's CURRENT company must be a graceful no-op —
    // not an INSERT of a second active works_at row for the same
    // (from, to, type), which would violate the live
    // idx_relations_unique_active partial UNIQUE index (mirrored in this
    // test schema from migration 20251108000000).
    it('no-ops gracefully when the contact already works at the target company', async () => {
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES ('same-job', 'alice', 'globex', 'works_at', '{"is_current":true,"position":"Engineer"}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      ).run();

      const result = await service.updateContactCompany('alice', 'globex');

      expect(result.success).toBe(true);
      expect(result.data!.historical).toBeUndefined();
      expect(result.data!.current.id).toBe('same-job');

      // No duplicate INSERT — still exactly one active works_at row.
      const rows = relationRows(
        db,
        "from_entity_id = 'alice' AND to_entity_id = 'globex' AND is_current = 1"
      );
      expect(rows).toHaveLength(1);
      expect(JSON.parse(rows[0].properties).position).toBe('Engineer');
    });

    it('updates only the position property when the same-company payload carries a job title change', async () => {
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES ('same-job', 'alice', 'globex', 'works_at', '{"is_current":true,"position":"Engineer"}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      ).run();

      const result = await service.updateContactCompany(
        'alice',
        'globex',
        'Staff Engineer'
      );

      expect(result.success).toBe(true);
      expect(result.data!.historical).toBeUndefined();
      expect(result.data!.current.id).toBe('same-job');
      expect(result.data!.current.properties).toMatchObject({
        position: 'Staff Engineer',
        is_current: true,
      });

      // Still no duplicate row.
      const rows = relationRows(
        db,
        "from_entity_id = 'alice' AND to_entity_id = 'globex' AND is_current = 1"
      );
      expect(rows).toHaveLength(1);
    });

    it('creates only the new current relation for a contact with no employment history', async () => {
      const result = await service.updateContactCompany('bob', 'acme', 'CTO');

      expect(result.success).toBe(true);
      expect(result.data!.historical).toBeUndefined();
      const rows = relationRows(db, "from_entity_id = 'bob'");
      expect(rows).toHaveLength(1);
      expect(JSON.parse(rows[0].properties)).toMatchObject({
        position: 'CTO',
        is_current: true,
      });
    });

    // The "existing current" predicate must treat a stint as current only
    // when properties.is_current !== false (true or absent) — an
    // already-historical stint must NOT be re-selected and re-stamped on a
    // later employment rotation.
    it('does not re-select an already-historical stint as "existingCurrent"', async () => {
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES ('past-job', 'alice', 'acme', 'works_at', '{"is_current":false,"end_date":"2025-01-01T00:00:00.000Z"}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      ).run();

      const result = await service.updateContactCompany('alice', 'globex');

      expect(result.success).toBe(true);
      expect(result.data!.historical).toBeUndefined();
      expect(result.data!.current.to_entity_id).toBe('globex');

      // The already-historical stint is left untouched — not re-stamped.
      const pastJob = db
        .prepare('SELECT * FROM relations WHERE id = ?')
        .get('past-job') as any;
      const pastJobProps = JSON.parse(pastJob.properties);
      expect(pastJobProps.end_date).toBe('2025-01-01T00:00:00.000Z');
    });

    it('treats a stint with properties.is_current absent as current', async () => {
      db.prepare(
        `INSERT INTO relations (id, from_entity_id, to_entity_id, relation_type, properties, is_current, created_at, updated_at)
         VALUES ('legacy-job', 'alice', 'acme', 'works_at', '{"position":"engineer"}', 1, '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`
      ).run();

      const result = await service.updateContactCompany('alice', 'globex');

      expect(result.success).toBe(true);
      expect(result.data!.historical?.id).toBe('legacy-job');
    });
  });

  describe('thin convenience wrappers', () => {
    it('addEmailToContact writes the is_primary flag into properties', async () => {
      const result = await service.addEmailToContact(
        'alice',
        'email-old',
        true
      );

      expect(result.success).toBe(true);
      expect(result.data!.relation_type).toBe('has_email');
      expect(result.data!.properties).toEqual({ is_primary: true });
    });

    it('tagEntity creates a tagged_with relation with empty properties', async () => {
      const result = await service.tagEntity('alice', 'bob');

      expect(result.success).toBe(true);
      expect(result.data!.relation_type).toBe('tagged_with');
      expect(result.data!.properties).toEqual({});
    });
  });
});
