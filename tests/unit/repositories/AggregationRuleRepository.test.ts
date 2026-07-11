import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import {
  AggregationRuleRepository,
  type AggregationRuleUpsertInput,
} from '../../../src/repositories/AggregationRuleRepository';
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

function makeInput(
  overrides: Partial<AggregationRuleUpsertInput> = {}
): AggregationRuleUpsertInput {
  return {
    recordA: 'a1',
    recordB: 'b1',
    rule: 'keep_together',
    source: 'manual_merge',
    ...overrides,
  };
}

describe('AggregationRuleRepository', () => {
  let rawDb: Database.Database;
  let repo: AggregationRuleRepository;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.exec(`
      CREATE TABLE aggregation_rules (
        id         TEXT PRIMARY KEY,
        record_a   TEXT NOT NULL,
        record_b   TEXT NOT NULL,
        rule       TEXT NOT NULL CHECK (rule IN ('keep_together','keep_separate')),
        source     TEXT NOT NULL CHECK (source IN ('manual_merge','dismiss','auto','migration')),
        created_at INTEGER NOT NULL,
        created_by TEXT,
        UNIQUE (record_a, record_b)
      );
      CREATE INDEX idx_aggregation_rules_record_a ON aggregation_rules(record_a);
      CREATE INDEX idx_aggregation_rules_record_b ON aggregation_rules(record_b);
    `);
    repo = new AggregationRuleRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('upsert', () => {
    it('inserts a new row for a new pair', () => {
      repo.upsert(makeInput());

      const rows = rawDb
        .prepare('SELECT * FROM aggregation_rules')
        .all() as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        record_a: 'a1',
        record_b: 'b1',
        rule: 'keep_together',
        source: 'manual_merge',
      });
    });

    it('upgrading keep_separate to keep_together updates in place, not a duplicate row', () => {
      repo.upsert(makeInput({ rule: 'keep_separate', source: 'dismiss' }));
      const first = rawDb
        .prepare('SELECT * FROM aggregation_rules')
        .get() as any;

      repo.upsert(makeInput({ rule: 'keep_together', source: 'manual_merge' }));

      const rows = rawDb
        .prepare('SELECT * FROM aggregation_rules')
        .all() as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0].rule).toBe('keep_together');
      expect(rows[0].source).toBe('manual_merge');
      // created_at is preserved from the original insert, not overwritten
      expect(rows[0].created_at).toBe(first.created_at);
      expect(rows[0].id).toBe(first.id);
    });

    it('keep_separate never overwrites an existing keep_together (D4 precedence, 52.2 review)', () => {
      repo.upsert(makeInput({ rule: 'keep_together', source: 'manual_merge' }));
      // A stale dismiss must not silently undo the merge decision.
      repo.upsert(makeInput({ rule: 'keep_separate', source: 'dismiss' }));

      const rows = rawDb
        .prepare('SELECT * FROM aggregation_rules')
        .all() as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0].rule).toBe('keep_together');
      expect(rows[0].source).toBe('manual_merge');
    });

    it('normalizes pair order: (a,b) and (b,a) resolve to the same row', () => {
      repo.upsert(
        makeInput({ recordA: 'x', recordB: 'y', rule: 'keep_separate' })
      );
      repo.upsert(makeInput({ recordA: 'y', recordB: 'x' }));

      const rows = rawDb
        .prepare('SELECT * FROM aggregation_rules')
        .all() as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0].rule).toBe('keep_together');
    });
  });

  describe('getRule', () => {
    it('returns the rule (camelCase) regardless of argument order', () => {
      repo.upsert(makeInput({ recordA: 'a1', recordB: 'b1' }));

      const viaOrder = repo.getRule('a1', 'b1');
      const viaReverse = repo.getRule('b1', 'a1');

      expect(viaOrder).not.toBeNull();
      expect(viaOrder).toMatchObject({
        recordA: 'a1',
        recordB: 'b1',
        rule: 'keep_together',
        source: 'manual_merge',
      });
      expect(viaReverse).toEqual(viaOrder);
    });

    it('returns null on miss', () => {
      expect(repo.getRule('nope', 'also-nope')).toBeNull();
    });
  });

  describe('getByRecord', () => {
    it('returns all rules where the id appears as either record_a or record_b', () => {
      repo.upsert(makeInput({ recordA: 'a1', recordB: 'b1' }));
      repo.upsert(
        makeInput({ recordA: 'c1', recordB: 'a1', rule: 'keep_separate' })
      );
      repo.upsert(makeInput({ recordA: 'x', recordB: 'y' }));

      const rules = repo.getByRecord('a1');
      expect(rules).toHaveLength(2);
      const pairs = rules.map((r) => [r.recordA, r.recordB].sort());
      expect(pairs).toContainEqual(['a1', 'b1']);
      expect(pairs).toContainEqual(['a1', 'c1']);
    });
  });

  describe('isKeepSeparate', () => {
    it('returns true when a keep_separate rule exists for the pair', () => {
      repo.upsert(makeInput({ rule: 'keep_separate' }));
      expect(repo.isKeepSeparate('a1', 'b1')).toBe(true);
      expect(repo.isKeepSeparate('b1', 'a1')).toBe(true);
    });

    it('returns false when no rule, or a keep_together rule, exists', () => {
      expect(repo.isKeepSeparate('a1', 'b1')).toBe(false);
      repo.upsert(makeInput({ rule: 'keep_together' }));
      expect(repo.isKeepSeparate('a1', 'b1')).toBe(false);
    });
  });

  describe('delete', () => {
    it('removes the row for the pair regardless of argument order', () => {
      repo.upsert(makeInput());
      repo.delete('b1', 'a1');
      expect(repo.getRule('a1', 'b1')).toBeNull();
    });
  });

  describe('getAllKeepTogether', () => {
    it('returns only keep_together pairs', () => {
      repo.upsert(
        makeInput({ recordA: 'a1', recordB: 'b1', rule: 'keep_together' })
      );
      repo.upsert(
        makeInput({ recordA: 'c1', recordB: 'd1', rule: 'keep_separate' })
      );
      repo.upsert(
        makeInput({ recordA: 'e1', recordB: 'f1', rule: 'keep_together' })
      );

      const pairs = repo.getAllKeepTogether();
      expect(pairs).toHaveLength(2);
      const asSets = pairs.map((p) => [p.recordA, p.recordB].sort());
      expect(asSets).toContainEqual(['a1', 'b1']);
      expect(asSets).toContainEqual(['e1', 'f1']);
    });
  });
});
