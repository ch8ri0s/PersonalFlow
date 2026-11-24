// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import { SuggestionApprovalSnapshotRepository } from '../../../../src/repositories/aiSuggestion/SuggestionApprovalSnapshotRepository';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';

let db: Database.Database | undefined;

afterEach(() => {
  db?.close();
  db = undefined;
});

function access(handle: Database.Database): IDatabaseAccess {
  return {
    prepare: (sql: string) => handle.prepare(sql),
  } as unknown as IDatabaseAccess;
}

function seeded(): Database.Database {
  const handle = new Database(':memory:');
  handle.exec(`
    CREATE TABLE entities (id TEXT PRIMARY KEY, type TEXT, name TEXT, embedding BLOB);
    CREATE TABLE relations (id TEXT PRIMARY KEY, from_entity_id TEXT, to_entity_id TEXT, relation_type TEXT);
    CREATE TABLE observations (id TEXT PRIMARY KEY, entity_id TEXT, data TEXT);
    INSERT INTO entities VALUES
      ('c1', 'Contact', 'Ada', x'0102'),
      ('co1', 'Company', 'Acme', NULL),
      ('t1', 'Tag', 'VIP', NULL),
      ('x1', 'Contact', 'Unrelated', NULL);
    INSERT INTO relations VALUES
      ('r-out', 'c1', 'co1', 'works_at'),
      ('r-in', 't1', 'c1', 'tags'),
      ('r-self', 'c1', 'c1', 'self'),
      ('r-other', 'co1', 'x1', 'other');
    INSERT INTO observations VALUES ('o1', 'c1', '{}'), ('o2', 'co1', '{}');
  `);
  return handle;
}

describe('SuggestionApprovalSnapshotRepository', () => {
  describe('snapshotEntityNeighbourhood', () => {
    it('returns the entity, each relation touching it once, the far-end entities and its observations', () => {
      db = seeded();
      const repo = new SuggestionApprovalSnapshotRepository(access(db));

      const snapshot = repo.snapshotEntityNeighbourhood('c1');

      expect(snapshot.map((s) => `${s.table}:${s.id}`).sort()).toEqual([
        'entities:c1',
        'entities:co1',
        'entities:t1',
        'observations:o1',
        'relations:r-in',
        'relations:r-out',
        'relations:r-self',
      ]);
    });

    it('drops the embedding column and binary values so the row can be stored as JSON', () => {
      db = seeded();
      const repo = new SuggestionApprovalSnapshotRepository(access(db));

      const rows = repo
        .snapshotEntityNeighbourhood('c1')
        .filter((s) => s.table === 'entities')
        .map((s) => s.row);

      expect(rows).toContainEqual({ id: 'c1', type: 'Contact', name: 'Ada' });
      expect(rows).toContainEqual({ id: 'co1', type: 'Company', name: 'Acme' });
    });

    it('returns nothing for an unknown entity', () => {
      db = seeded();
      const repo = new SuggestionApprovalSnapshotRepository(access(db));

      expect(repo.snapshotEntityNeighbourhood('missing')).toEqual([]);
    });

    it('skips tables this database does not have', () => {
      db = new Database(':memory:');
      db.exec(`CREATE TABLE entities (id TEXT PRIMARY KEY, name TEXT);
               INSERT INTO entities VALUES ('c1', 'Ada');`);
      const repo = new SuggestionApprovalSnapshotRepository(access(db));

      expect(repo.snapshotEntityNeighbourhood('c1')).toEqual([
        { table: 'entities', id: 'c1', row: { id: 'c1', name: 'Ada' } },
      ]);
    });
  });

  describe('watermark / rowsCreatedSince', () => {
    it('lists exactly the rows inserted after the watermark, per table in insertion order', () => {
      db = seeded();
      const repo = new SuggestionApprovalSnapshotRepository(access(db));
      const mark = repo.watermark();

      db.exec(`
        INSERT INTO relations VALUES ('r-new', 'c1', 'x1', 'knows');
        INSERT INTO entities VALUES ('n2', 'Company', 'Second', NULL);
        INSERT INTO entities VALUES ('n1', 'Company', 'First', NULL);
        UPDATE entities SET name = 'Ada L.' WHERE id = 'c1';
      `);

      expect(repo.rowsCreatedSince(mark)).toEqual([
        { table: 'entities', id: 'n2' },
        { table: 'entities', id: 'n1' },
        { table: 'relations', id: 'r-new' },
      ]);
    });

    it('starts empty tables at 0 and skips absent tables', () => {
      db = new Database(':memory:');
      db.exec(`CREATE TABLE entities (id TEXT PRIMARY KEY, name TEXT);`);
      const repo = new SuggestionApprovalSnapshotRepository(access(db));

      const mark = repo.watermark();
      db.exec(`INSERT INTO entities VALUES ('e1', 'First');`);

      expect(mark).toEqual({ entities: 0 });
      expect(repo.rowsCreatedSince(mark)).toEqual([
        { table: 'entities', id: 'e1' },
      ]);
    });

    it('does not count a pre-existing row deleted and re-read as new', () => {
      db = seeded();
      const repo = new SuggestionApprovalSnapshotRepository(access(db));
      const mark = repo.watermark();

      db.exec(`DELETE FROM observations WHERE id = 'o2';`);

      expect(repo.rowsCreatedSince(mark)).toEqual([]);
    });
  });
});
