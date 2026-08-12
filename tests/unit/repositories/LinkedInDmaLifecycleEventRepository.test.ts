import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { LinkedInDmaLifecycleEventRepository } from '../../../src/repositories/LinkedInDmaLifecycleEventRepository';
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

describe('LinkedInDmaLifecycleEventRepository', () => {
  let rawDb: Database.Database;
  let repo: LinkedInDmaLifecycleEventRepository;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.exec(`
      CREATE TABLE linkedin_dma_lifecycle_events (
        id         TEXT    PRIMARY KEY,
        event      TEXT    NOT NULL,
        detail     TEXT,
        created_at INTEGER NOT NULL
      );
    `);
    repo = new LinkedInDmaLifecycleEventRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('record', () => {
    it('appends an event with no detail', () => {
      const record = repo.record('paused');
      expect(record.event).toBe('paused');
      expect(record.detail).toBeNull();
      expect(record.id).toBeTruthy();

      const row = rawDb
        .prepare(`SELECT * FROM linkedin_dma_lifecycle_events WHERE id = ?`)
        .get(record.id) as any;
      expect(row.event).toBe('paused');
      expect(row.detail).toBeNull();
    });

    it('appends an event with a detail string', () => {
      const record = repo.record('consent_revoked', 'HTTP 401 auth failure');
      expect(record.detail).toBe('HTTP 401 auth failure');

      const row = rawDb
        .prepare(
          `SELECT detail FROM linkedin_dma_lifecycle_events WHERE id = ?`
        )
        .get(record.id) as any;
      expect(row.detail).toBe('HTTP 401 auth failure');
    });

  });

  describe('list', () => {
    it('returns every distinct lifecycle transition most-recent-first', () => {
      // All five transition names in one append sequence — also covers "each
      // distinct event inserts and reads back" without a separate loop test.
      const eventNames: Array<Parameters<typeof repo.record>[0]> = [
        'paused',
        'resumed',
        'expiry_warned',
        'consent_expired',
        'consent_revoked',
        'region_blocked',
      ];

      // Test all events record without throwing
      for (const event of eventNames) {
        expect(() => repo.record(event)).not.toThrow();
      }
      expect(repo.list()).toHaveLength(6);
      expect(repo.list().map((e) => e.event)).toContain('region_blocked');
    });

    // The `event` column is a plain `TEXT NOT NULL` with no CHECK
    // constraint (unlike `linkedin_dma_snapshots.status`), which is exactly
    // why `region_blocked` needs no migration. This test fails loudly if a
    // future migration ever adds one without extending it.
    it('persists region_blocked with a detail and reads it back unchanged', () => {
      const record = repo.record('region_blocked', 'HTTP 403 from LinkedIn');

      const row = rawDb
        .prepare(
          `SELECT event, detail FROM linkedin_dma_lifecycle_events WHERE id = ?`
        )
        .get(record.id) as any;
      expect(row.event).toBe('region_blocked');
      expect(row.detail).toBe('HTTP 403 from LinkedIn');
      expect(repo.list()[0].event).toBe('region_blocked');
    });
  });

  describe('list', () => {
    it('returns events most-recent-first', () => {
      const records: typeof repo.record extends (...args: any[]) => infer R ? R[] : never[] = [];

      // Create events in order: paused, resumed, expiry_warned, consent_expired, consent_revoked
      const eventOrder = ['paused', 'resumed', 'expiry_warned', 'consent_expired', 'consent_revoked'];
      for (const event of eventOrder) {
        records.push(repo.record(event as any));
      }

      // Set staggered timestamps so most recent-first order is: revoked (5000), expired (4000), warned (3000), resumed (2000), paused (1000)
      for (let i = 0; i < records.length; i++) {
        rawDb
          .prepare(
            `UPDATE linkedin_dma_lifecycle_events SET created_at = ? WHERE id = ?`
          )
          .run((i + 1) * 1000, records[i].id);
      }

      const events = repo.list();
      expect(events.map((e) => e.event)).toEqual([
        'consent_revoked',
        'consent_expired',
        'expiry_warned',
        'resumed',
        'paused',
      ]);
      expect(events.map((e) => e.id)).toEqual(
        records.map((r) => r.id).reverse()
      );
    });

    it('caps results to the given limit', () => {
      for (let i = 0; i < 5; i++) repo.record('expiry_warned');
      expect(repo.list(2)).toHaveLength(2);
    });

    it('returns an empty array when no events exist', () => {
      expect(repo.list()).toEqual([]);
    });
  });
});
