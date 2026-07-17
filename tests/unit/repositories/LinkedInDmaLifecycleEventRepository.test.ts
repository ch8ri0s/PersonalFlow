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
        .prepare(`SELECT detail FROM linkedin_dma_lifecycle_events WHERE id = ?`)
        .get(record.id) as any;
      expect(row.detail).toBe('HTTP 401 auth failure');
    });

    it('records every distinct lifecycle transition without throwing', () => {
      const events: Array<Parameters<typeof repo.record>[0]> = [
        'paused',
        'resumed',
        'expiry_warned',
        'consent_expired',
        'consent_revoked',
      ];
      for (const event of events) {
        expect(() => repo.record(event)).not.toThrow();
      }
      expect(repo.list()).toHaveLength(5);
    });
  });

  describe('list', () => {
    it('returns events most-recent-first', () => {
      const first = repo.record('paused');
      rawDb
        .prepare(`UPDATE linkedin_dma_lifecycle_events SET created_at = ? WHERE id = ?`)
        .run(1000, first.id);

      const second = repo.record('resumed');
      rawDb
        .prepare(`UPDATE linkedin_dma_lifecycle_events SET created_at = ? WHERE id = ?`)
        .run(2000, second.id);

      const events = repo.list();
      expect(events.map((e) => e.id)).toEqual([second.id, first.id]);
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
