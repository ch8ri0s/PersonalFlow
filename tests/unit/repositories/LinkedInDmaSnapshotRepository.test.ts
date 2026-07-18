import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { LinkedInDmaSnapshotRepository } from '../../../src/repositories/LinkedInDmaSnapshotRepository';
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

describe('LinkedInDmaSnapshotRepository', () => {
  let rawDb: Database.Database;
  let repo: LinkedInDmaSnapshotRepository;

  beforeEach(() => {
    rawDb = new Database(':memory:');
    rawDb.exec(`
      CREATE TABLE linkedin_dma_snapshots (
        id                TEXT    PRIMARY KEY,
        pulled_at         INTEGER NOT NULL,
        status            TEXT    NOT NULL CHECK (status IN ('in_progress', 'complete', 'failed')),
        connection_count  INTEGER,
        quota_state       TEXT,
        created_at        INTEGER NOT NULL,
        started_at        INTEGER NOT NULL,
        finished_at       INTEGER,
        connections_seen  INTEGER,
        records_inserted  INTEGER,
        records_updated   INTEGER,
        "trigger"         TEXT    NOT NULL DEFAULT 'manual'
      );
    `);
    repo = new LinkedInDmaSnapshotRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
  });

  describe('createInProgress', () => {
    it('inserts an in_progress row with null terminal fields', () => {
      const snapshot = repo.createInProgress();
      expect(snapshot.status).toBe('in_progress');
      expect(snapshot.finishedAt).toBeNull();
      expect(snapshot.connectionCount).toBeNull();
      expect(snapshot.recordsInserted).toBeNull();
      expect(snapshot.recordsUpdated).toBeNull();
      expect(repo.getById(snapshot.id)).not.toBeNull();
    });
  });

  describe('sealComplete', () => {
    it('seals an in_progress row to complete with the given counts', () => {
      const snapshot = repo.createInProgress();
      const applied = repo.sealComplete(snapshot.id, {
        connectionCount: 10,
        connectionsSeen: 10,
        recordsInserted: 7,
        recordsUpdated: 3,
        quotaState: { backoffEvents: 1 },
      });

      expect(applied).toBe(true);
      const sealed = repo.getById(snapshot.id);
      expect(sealed?.status).toBe('complete');
      expect(sealed?.connectionCount).toBe(10);
      expect(sealed?.recordsInserted).toBe(7);
      expect(sealed?.recordsUpdated).toBe(3);
      expect(sealed?.finishedAt).not.toBeNull();
      expect(sealed?.quotaState).toEqual({ backoffEvents: 1 });
    });

    it('refuses to re-seal an already-terminal row (never double-seals)', () => {
      const snapshot = repo.createInProgress();
      repo.sealComplete(snapshot.id, {
        connectionCount: 1,
        connectionsSeen: 1,
        recordsInserted: 1,
        recordsUpdated: 0,
        quotaState: null,
      });

      const secondApply = repo.sealComplete(snapshot.id, {
        connectionCount: 999,
        connectionsSeen: 999,
        recordsInserted: 999,
        recordsUpdated: 999,
        quotaState: null,
      });

      expect(secondApply).toBe(false);
      // The first seal's values survive — the second call never overwrote them.
      expect(repo.getById(snapshot.id)?.connectionCount).toBe(1);
    });
  });

  describe('markFailed', () => {
    it('marks an in_progress row failed', () => {
      const snapshot = repo.createInProgress();
      const applied = repo.markFailed(snapshot.id, { backoffEvents: 2 });

      expect(applied).toBe(true);
      const failed = repo.getById(snapshot.id);
      expect(failed?.status).toBe('failed');
      expect(failed?.finishedAt).not.toBeNull();
      expect(failed?.quotaState).toEqual({ backoffEvents: 2 });
    });

    it('never overwrites an already-complete row', () => {
      const snapshot = repo.createInProgress();
      repo.sealComplete(snapshot.id, {
        connectionCount: 5,
        connectionsSeen: 5,
        recordsInserted: 5,
        recordsUpdated: 0,
        quotaState: null,
      });

      const applied = repo.markFailed(snapshot.id);
      expect(applied).toBe(false);
      expect(repo.getById(snapshot.id)?.status).toBe('complete');
    });
  });

  describe('getLatestComplete', () => {
    it('returns null when no complete snapshot exists', () => {
      repo.createInProgress();
      expect(repo.getLatestComplete()).toBeNull();
    });

    it('returns only complete snapshots, most recent first', () => {
      const first = repo.createInProgress();
      repo.sealComplete(first.id, {
        connectionCount: 1,
        connectionsSeen: 1,
        recordsInserted: 1,
        recordsUpdated: 0,
        quotaState: null,
      });

      // Ensure a distinct pulled_at ordering.
      rawDb
        .prepare(`UPDATE linkedin_dma_snapshots SET pulled_at = ? WHERE id = ?`)
        .run(1000, first.id);

      const second = repo.createInProgress();
      rawDb
        .prepare(`UPDATE linkedin_dma_snapshots SET pulled_at = ? WHERE id = ?`)
        .run(2000, second.id);
      repo.sealComplete(second.id, {
        connectionCount: 2,
        connectionsSeen: 2,
        recordsInserted: 2,
        recordsUpdated: 0,
        quotaState: null,
      });

      // A stray in_progress run must never be returned.
      repo.createInProgress();

      const latest = repo.getLatestComplete();
      expect(latest?.id).toBe(second.id);
    });

    it('an interrupted pull leaves the prior complete snapshot as latest', () => {
      const goodRun = repo.createInProgress();
      repo.sealComplete(goodRun.id, {
        connectionCount: 4,
        connectionsSeen: 4,
        recordsInserted: 4,
        recordsUpdated: 0,
        quotaState: null,
      });

      const interruptedRun = repo.createInProgress();
      repo.markFailed(interruptedRun.id);

      const latest = repo.getLatestComplete();
      expect(latest?.id).toBe(goodRun.id);
    });
  });

  describe('trigger (Story 59.4)', () => {
    it('defaults to manual when no trigger is passed', () => {
      const snapshot = repo.createInProgress();
      expect(snapshot.trigger).toBe('manual');
      expect(repo.getById(snapshot.id)?.trigger).toBe('manual');
    });

    it('records scheduled when passed explicitly', () => {
      const snapshot = repo.createInProgress('scheduled');
      expect(snapshot.trigger).toBe('scheduled');
      expect(repo.getById(snapshot.id)?.trigger).toBe('scheduled');
    });
  });

  describe('getInProgress', () => {
    it('returns only in_progress rows', () => {
      const inProgress = repo.createInProgress();
      const complete = repo.createInProgress();
      repo.sealComplete(complete.id, {
        connectionCount: 1,
        connectionsSeen: 1,
        recordsInserted: 1,
        recordsUpdated: 0,
        quotaState: null,
      });
      const failed = repo.createInProgress();
      repo.markFailed(failed.id);

      const results = repo.getInProgress();
      expect(results.map((r) => r.id)).toEqual([inProgress.id]);
    });
  });
});
