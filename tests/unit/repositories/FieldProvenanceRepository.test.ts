import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { FieldProvenanceRepository } from '../../../src/repositories/FieldProvenanceRepository';
import type { IDatabaseAccess } from '../../../src/types/IDatabaseAccess';

function makeDbAccess(rawDb: Database.Database): IDatabaseAccess {
  return {
    db: rawDb,
    prepare: (sql: string) => rawDb.prepare(sql),
    all: async (sql, params) =>
      rawDb.prepare(sql).all(...(params ?? [])) as any[],
    get: async (sql, params) => rawDb.prepare(sql).get(...(params ?? [])),
    run: async (sql, params) =>
      rawDb.prepare(sql).run(...(params ?? [])) as any,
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

describe('FieldProvenanceRepository', () => {
  let rawDb: Database.Database;
  let repo: FieldProvenanceRepository;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.pragma('foreign_keys = ON');
    rawDb.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        is_current INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE entity_field_provenance (
        entity_id  TEXT    NOT NULL,
        field      TEXT    NOT NULL,
        source     TEXT    NOT NULL,
        confidence REAL    NOT NULL,
        set_at     INTEGER NOT NULL,
        PRIMARY KEY (entity_id, field),
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );
      CREATE INDEX idx_efp_entity_id ON entity_field_provenance(entity_id);
    `);
    repo = new FieldProvenanceRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('upsertBatch', () => {
    it('inserts correct rows for a given entity', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      const setAt = Date.now();

      repo.upsertBatch('e1', [
        {
          field: 'first_name',
          source: 'manual',
          confidence: 1.0,
          set_at: setAt,
        },
        {
          field: 'last_name',
          source: 'apple_contacts',
          confidence: 0.8,
          set_at: setAt,
        },
      ]);

      const rows = rawDb
        .prepare(
          'SELECT * FROM entity_field_provenance WHERE entity_id = ? ORDER BY field'
        )
        .all('e1') as any[];

      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({
        entity_id: 'e1',
        field: 'first_name',
        source: 'manual',
        confidence: 1.0,
      });
      expect(rows[1]).toMatchObject({
        entity_id: 'e1',
        field: 'last_name',
        source: 'apple_contacts',
        confidence: 0.8,
      });
    });

    it('replaces existing row on second upsert for same (entity_id, field)', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      const t1 = Date.now();
      const t2 = t1 + 1000;

      repo.upsertBatch('e1', [
        { field: 'first_name', source: 'manual', confidence: 1.0, set_at: t1 },
      ]);
      repo.upsertBatch('e1', [
        { field: 'first_name', source: 'gmail', confidence: 0.5, set_at: t2 },
      ]);

      const rows = rawDb
        .prepare('SELECT * FROM entity_field_provenance WHERE entity_id = ?')
        .all('e1') as any[];

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        source: 'gmail',
        confidence: 0.5,
        set_at: t2,
      });
    });

    it('is a no-op when rows array is empty', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      repo.upsertBatch('e1', []);
      const rows = rawDb.prepare('SELECT * FROM entity_field_provenance').all();
      expect(rows).toHaveLength(0);
    });

    it('a partial write touches only its own fields (DW-363)', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      repo.upsertBatch('e1', [
        { field: 'first_name', source: 'manual', confidence: 1, set_at: 1 },
        { field: 'title', source: 'apple_contacts', confidence: 1, set_at: 1 },
      ]);

      repo.upsertBatch('e1', [
        { field: 'first_name', source: 'gmail', confidence: 0.5, set_at: 2 },
      ]);

      expect(
        Object.fromEntries(
          repo.getByEntity('e1').map((r) => [r.field, r.source])
        )
      ).toEqual({ first_name: 'gmail', title: 'apple_contacts' });
    });
  });

  describe('replaceForEntity (DW-363)', () => {
    const sourcesOf = (entityId: string) =>
      Object.fromEntries(
        repo.getByEntity(entityId).map((r) => [r.field, r.source])
      );

    beforeEach(() => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      rawDb.prepare("INSERT INTO entities VALUES ('e2', 'Contact', 1)").run();
      repo.upsertBatch('e1', [
        { field: 'first_name', source: 'manual', confidence: 1, set_at: 1 },
        { field: 'title', source: 'apple_contacts', confidence: 1, set_at: 1 },
      ]);
      repo.upsertBatch('e2', [
        { field: 'title', source: 'apple_contacts', confidence: 1, set_at: 1 },
      ]);
    });

    it('drops fields the new set no longer covers and writes the rest', () => {
      repo.replaceForEntity('e1', [
        { field: 'first_name', source: 'gmail', confidence: 0.9, set_at: 2 },
        { field: 'last_name', source: 'manual', confidence: 1, set_at: 2 },
      ]);

      expect(sourcesOf('e1')).toEqual({
        first_name: 'gmail',
        last_name: 'manual',
      });
      expect(sourcesOf('e2')).toEqual({ title: 'apple_contacts' });
    });

    it('an empty set clears the entity’s rows only', () => {
      repo.replaceForEntity('e1', []);

      expect(sourcesOf('e1')).toEqual({});
      expect(sourcesOf('e2')).toEqual({ title: 'apple_contacts' });
    });

    it('rolls back the delete when an insert fails', () => {
      expect(() =>
        repo.replaceForEntity('e1', [
          { field: 'first_name', source: 'gmail', confidence: 1, set_at: 2 },
          // NOT NULL source: the insert throws after the delete ran.
          { field: 'title', source: null as never, confidence: 1, set_at: 2 },
        ])
      ).toThrow();

      expect(sourcesOf('e1')).toEqual({
        first_name: 'manual',
        title: 'apple_contacts',
      });
    });
  });

  describe('getByEntity', () => {
    it('returns only rows for the requested entity', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      rawDb.prepare("INSERT INTO entities VALUES ('e2', 'Contact', 1)").run();
      const setAt = Date.now();

      repo.upsertBatch('e1', [
        {
          field: 'first_name',
          source: 'manual',
          confidence: 1.0,
          set_at: setAt,
        },
      ]);
      repo.upsertBatch('e2', [
        {
          field: 'first_name',
          source: 'gmail',
          confidence: 0.9,
          set_at: setAt,
        },
      ]);

      const rows = repo.getByEntity('e1');
      expect(rows).toHaveLength(1);
      expect(rows[0].entity_id).toBe('e1');
    });

    it('returns empty array when entity has no provenance rows', () => {
      expect(repo.getByEntity('nonexistent')).toEqual([]);
    });
  });

  describe('deleteByEntity', () => {
    it('removes all rows for the given entity', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      const setAt = Date.now();
      repo.upsertBatch('e1', [
        {
          field: 'first_name',
          source: 'manual',
          confidence: 1.0,
          set_at: setAt,
        },
        {
          field: 'last_name',
          source: 'manual',
          confidence: 1.0,
          set_at: setAt,
        },
      ]);

      repo.deleteByEntity('e1');
      expect(repo.getByEntity('e1')).toHaveLength(0);
    });
  });

  describe('cascade delete via FK', () => {
    it('removes provenance rows when the parent entity is deleted', () => {
      rawDb.prepare("INSERT INTO entities VALUES ('e1', 'Contact', 1)").run();
      const setAt = Date.now();
      repo.upsertBatch('e1', [
        {
          field: 'first_name',
          source: 'manual',
          confidence: 1.0,
          set_at: setAt,
        },
      ]);

      rawDb.prepare("DELETE FROM entities WHERE id = 'e1'").run();

      expect(repo.getByEntity('e1')).toHaveLength(0);
    });
  });
});
