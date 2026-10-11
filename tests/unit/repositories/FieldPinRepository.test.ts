import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { FieldPinRepository } from '../../../src/repositories/FieldPinRepository';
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

describe('FieldPinRepository', () => {
  let rawDb: Database.Database;
  let repo: FieldPinRepository;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.exec(`
      CREATE TABLE entities (id TEXT PRIMARY KEY);
      CREATE TABLE contact_field_pins (
        entity_id  TEXT    NOT NULL,
        field      TEXT    NOT NULL,
        value      TEXT,
        pinned_at  INTEGER NOT NULL,
        PRIMARY KEY (entity_id, field),
        FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
      );
    `);
    rawDb.prepare(`INSERT INTO entities (id) VALUES ('e1')`).run();
    repo = new FieldPinRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('pin / getByEntity / unpin roundtrip', () => {
    it('pins a value and returns it via getByEntity', () => {
      repo.pin('e1', 'company', 'Acme Corp');

      const pins = repo.getByEntity('e1');
      expect(pins).toHaveLength(1);
      expect(pins[0]).toMatchObject({
        entityId: 'e1',
        field: 'company',
        value: 'Acme Corp',
      });
      expect(pins[0].pinnedAt).toEqual(expect.any(Number));
    });

    it('pinning the same (entity, field) again overwrites in place, not a duplicate row', () => {
      repo.pin('e1', 'company', 'Old Value');
      repo.pin('e1', 'company', 'New Value');

      const pins = repo.getByEntity('e1');
      expect(pins).toHaveLength(1);
      expect(pins[0].value).toBe('New Value');
    });

    it('stores non-string JSON values and parses them back on read', () => {
      repo.pin('e1', 'tags', ['vip', 'partner']);

      const pins = repo.getByEntity('e1');
      expect(pins[0].value).toEqual(['vip', 'partner']);
    });

    it('getByEntity returns an empty array when no pins exist', () => {
      expect(repo.getByEntity('nope')).toEqual([]);
    });

    it('unpin removes the row for (entity, field)', () => {
      repo.pin('e1', 'company', 'Acme Corp');
      repo.pin('e1', 'title', 'CEO');

      repo.unpin('e1', 'company');

      const pins = repo.getByEntity('e1');
      expect(pins).toHaveLength(1);
      expect(pins[0].field).toBe('title');
    });

    it('unpin is a no-op when no pin exists for the pair', () => {
      expect(() => repo.unpin('e1', 'nonexistent')).not.toThrow();
    });
  });
});
