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
    INSERT INTO entities VALUES ('c1', 'Contact', 'Ada', x'0102'), ('co1', 'Company', 'Acme', NULL);
    INSERT INTO relations VALUES
      ('r-out', 'c1', 'co1', 'works_at'),
      ('r-in', 'co1', 'c1', 'employs'),
      ('r-self', 'c1', 'c1', 'self'),
      ('r-other', 'co1', 'co1', 'other');
    INSERT INTO observations VALUES ('o1', 'c1', '{}'), ('o2', 'co1', '{}');
  `);
  return handle;
}

describe('SuggestionApprovalSnapshotRepository', () => {
  it('returns the entity, every relation touching it once, and its observations', () => {
    db = seeded();
    const repo = new SuggestionApprovalSnapshotRepository(access(db));

    const snapshot = repo.snapshotEntityNeighbourhood('c1');

    expect(snapshot.map((s) => `${s.table}:${s.id}`).sort()).toEqual([
      'entities:c1',
      'observations:o1',
      'relations:r-in',
      'relations:r-out',
      'relations:r-self',
    ]);
  });

  it('drops binary columns so the row can be stored as JSON', () => {
    db = seeded();
    const repo = new SuggestionApprovalSnapshotRepository(access(db));

    const entity = repo
      .snapshotEntityNeighbourhood('c1')
      .find((s) => s.table === 'entities');

    expect(entity?.row).toEqual({ id: 'c1', type: 'Contact', name: 'Ada' });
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
