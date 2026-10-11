/**
 * Migration Test: 20260708000000-add-aggregation-rules
 *
 * Story 52.2 (Phase A): verifies the aggregation-exceptions rule store
 * migration creates `aggregation_rules` with the UNIQUE(record_a, record_b)
 * constraint, its CHECK constraints, its supporting indexes, and that
 * down() fully drops it.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');

import Database from 'better-sqlite3';
import type BetterSqlite3 from 'better-sqlite3';
import {
  up,
  down,
} from '../../../../src/database/migrations/20260708000000-add-aggregation-rules';
import { KG_SCHEMA } from '../../../setup/testSchema';

type DatabaseInstance = BetterSqlite3.Database;

function createTestDatabase(): DatabaseInstance {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(KG_SCHEMA);
  return db;
}

function tableExists(db: DatabaseInstance, name: string): boolean {
  const result = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return !!result;
}

function indexExists(db: DatabaseInstance, name: string): boolean {
  const result = db
    .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name = ?`)
    .get(name) as { name: string } | undefined;
  return !!result;
}

function insertRule(
  db: DatabaseInstance,
  overrides: Partial<{
    id: string;
    record_a: string;
    record_b: string;
    rule: string;
    source: string;
  }> = {}
) {
  const now = Date.now();
  const row = {
    id: 'r1',
    record_a: 'a',
    record_b: 'b',
    rule: 'keep_together',
    source: 'manual_merge',
    ...overrides,
  };
  db.prepare(
    `
    INSERT INTO aggregation_rules
      (id, record_a, record_b, rule, source, created_at, created_by)
    VALUES (?, ?, ?, ?, ?, ?, NULL)
  `
  ).run(row.id, row.record_a, row.record_b, row.rule, row.source, now);
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Migration: 20260708000000-add-aggregation-rules', () => {
  describe('up()', () => {
    it('creates the aggregation_rules table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'aggregation_rules')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('creates the supporting indexes', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(indexExists(db, 'idx_aggregation_rules_record_a')).toBe(true);
        expect(indexExists(db, 'idx_aggregation_rules_record_b')).toBe(true);
      } finally {
        db.close();
      }
    });

    it('enforces UNIQUE(record_a, record_b)', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        insertRule(db, { id: 'r1', record_a: 'a', record_b: 'b' });

        expect(() =>
          insertRule(db, { id: 'r2', record_a: 'a', record_b: 'b' })
        ).toThrow();
      } finally {
        db.close();
      }
    });

    it('rejects an invalid rule value via CHECK', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(() => insertRule(db, { rule: 'not_a_valid_rule' })).toThrow();
      } finally {
        db.close();
      }
    });

    it('rejects an invalid source value via CHECK', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(() =>
          insertRule(db, { source: 'not_a_valid_source' })
        ).toThrow();
      } finally {
        db.close();
      }
    });

    it('accepts every valid rule/source combination', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        const rules = ['keep_together', 'keep_separate'];
        const sources = ['manual_merge', 'dismiss', 'auto', 'migration'];
        let i = 0;
        for (const rule of rules) {
          for (const source of sources) {
            i += 1;
            expect(() =>
              insertRule(db, {
                id: `r${i}`,
                record_a: `a${i}`,
                record_b: `b${i}`,
                rule,
                source,
              })
            ).not.toThrow();
          }
        }
      } finally {
        db.close();
      }
    });

    it('is idempotent when run twice', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        await expect(up(db)).resolves.not.toThrow();
        expect(tableExists(db, 'aggregation_rules')).toBe(true);
      } finally {
        db.close();
      }
    });
  });

  describe('down()', () => {
    it('drops the aggregation_rules table', async () => {
      const db = createTestDatabase();
      try {
        await up(db);
        expect(tableExists(db, 'aggregation_rules')).toBe(true);

        await down(db);
        expect(tableExists(db, 'aggregation_rules')).toBe(false);
      } finally {
        db.close();
      }
    });
  });
});
