/**
 * RelationStatsRepository network-stats tests
 *
 * Covers getBidirectionalCountByType and getSecondDegreeConnectionCount,
 * migrated from NetworkSearchService.getNetworkStats. Uses a real in-memory
 * SQLite database so the bidirectional GROUP BY and the second-degree
 * self-join CTE are exercised against actual data.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

// Unmock better-sqlite3 for repository tests - we need the real implementation
vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { RelationStatsRepository } from '../../../../src/repositories/relation/RelationStatsRepository';
import type { DatabaseService } from '../../../../src/types/services';

describe('RelationStatsRepository network stats', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let repository: RelationStatsRepository;

  beforeEach(() => {
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    db.exec(`
      CREATE TABLE entities (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,
        name TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT ''
      );
    `);

    db.exec(`
      CREATE TABLE relations (
        id TEXT PRIMARY KEY,
        from_entity_id TEXT NOT NULL,
        to_entity_id TEXT NOT NULL,
        relation_type TEXT NOT NULL,
        properties TEXT DEFAULT '{}',
        confidence REAL DEFAULT 1.0,
        source TEXT DEFAULT 'manual',
        is_current INTEGER DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        created_by TEXT DEFAULT '',
        updated_by TEXT DEFAULT '',
        FOREIGN KEY (from_entity_id) REFERENCES entities(id),
        FOREIGN KEY (to_entity_id) REFERENCES entities(id)
      );

      CREATE INDEX idx_relations_from_entity ON relations(from_entity_id);
      CREATE INDEX idx_relations_to_entity ON relations(to_entity_id);
      CREATE INDEX idx_relations_is_current ON relations(is_current);
    `);

    dbService = {
      db,
      isConnected: () => true,
      initialize: async () => {},
      shutdown: async () => {},
      withTransaction: <T>(fn: () => T): T => {
        const transactionFn = db.transaction(fn);
        return transactionFn();
      },
    } as DatabaseService;

    repository = new RelationStatsRepository(dbService);
  });

  afterEach(() => {
    try {
      db.prepare('DELETE FROM relations').run();
      db.prepare('DELETE FROM entities').run();
      db.close();
    } catch {
      // Database might already be closed
    }
  });

  const createEntity = (id: string, type = 'Contact'): void => {
    db.prepare(
      `INSERT INTO entities (id, type, name, created_at, updated_at)
       VALUES (?, ?, ?, datetime('now'), datetime('now'))`
    ).run(id, type, id);
  };

  const createRelation = (
    id: string,
    fromId: string,
    toId: string,
    type: string,
    isCurrent = 1
  ): void => {
    db.prepare(
      `INSERT INTO relations
        (id, from_entity_id, to_entity_id, relation_type, is_current, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
    ).run(id, fromId, toId, type, isCurrent);
  };

  describe('getBidirectionalCountByType', () => {
    it('returns rows grouped by type counting both directions', () => {
      createEntity('a');
      createEntity('b');
      createEntity('c');
      createRelation('r1', 'a', 'b', 'knows'); // outgoing
      createRelation('r2', 'a', 'c', 'works_at'); // outgoing, second type
      createRelation('r3', 'c', 'a', 'employs'); // incoming to a

      const rows = repository.getBidirectionalCountByType('a');

      // Verbatim row shape: { relation_type, count }
      const byType: Record<string, number> = {};
      for (const row of rows) {
        byType[row.relation_type] = row.count;
      }
      expect(byType).toEqual({ knows: 1, works_at: 1, employs: 1 });
    });

    it('excludes soft-deleted relations (is_current = 0)', () => {
      createEntity('a');
      createEntity('b');
      createRelation('r1', 'a', 'b', 'knows');
      createRelation('r2', 'a', 'b', 'knows', 0); // soft-deleted

      const rows = repository.getBidirectionalCountByType('a');
      const knows = rows.find((r) => r.relation_type === 'knows');
      expect(knows?.count).toBe(1);
    });

    it('returns an empty array when the entity has no relations', () => {
      createEntity('lonely');
      expect(repository.getBidirectionalCountByType('lonely')).toEqual([]);
    });
  });

  describe('getSecondDegreeConnectionCount', () => {
    it('counts distinct second-degree connections excluding the source', () => {
      // a-b, b-c, b-d: b is 1st-degree, c and d are distinct 2nd-degree.
      createEntity('a');
      createEntity('b');
      createEntity('c');
      createEntity('d');
      createRelation('r1', 'a', 'b', 'knows');
      createRelation('r2', 'b', 'c', 'knows');
      createRelation('r3', 'b', 'd', 'knows');

      expect(repository.getSecondDegreeConnectionCount('a')).toBe(2);
    });

    it('normalizes to 0 when there are no second-degree connections', () => {
      createEntity('a');
      createEntity('b');
      createRelation('r1', 'a', 'b', 'knows'); // only 1st-degree

      expect(repository.getSecondDegreeConnectionCount('a')).toBe(0);
    });

    it('normalizes to 0 for an isolated entity', () => {
      createEntity('lonely');
      expect(repository.getSecondDegreeConnectionCount('lonely')).toBe(0);
    });
  });

  describe('"I know them" marker (Story 95.3)', () => {
    // a–b real edge; the user marked b (me → b knows) and a (me → a knows).
    const seedMarked = (): void => {
      createEntity('me', 'User');
      createEntity('a');
      createEntity('b');
      createRelation('r1', 'a', 'b', 'knows');
      createRelation('m1', 'me', 'b', 'knows');
      createRelation('m2', 'me', 'a', 'knows');
    };

    it('getBidirectionalCountByType ignores the marker on the subject', () => {
      seedMarked();
      expect(repository.getBidirectionalCountByType('a')).toEqual([
        { relation_type: 'knows', count: 1 },
      ]);
    });

    it('getSecondDegreeConnectionCount never reaches the user through a marked neighbour', () => {
      seedMarked();
      expect(repository.getSecondDegreeConnectionCount('a')).toBe(0);
    });

    it('getRelationshipStats leaves the marker out of incoming and total', () => {
      seedMarked();
      expect(repository.getRelationshipStats('b')).toEqual({
        total: 1,
        byType: {},
        incoming: 1,
        outgoing: 0,
      });
      expect(repository.getRelationshipStats('me')).toEqual({
        total: 0,
        byType: {},
        incoming: 0,
        outgoing: 0,
      });
    });
  });
});
