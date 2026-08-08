// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.7 (Task 5) — SyncStatusRepository quarantine persistence: the new
 * `failure_count` / `quarantined_at` columns round-trip, `clearQuarantine` /
 * `countQuarantined`, and graceful degradation when the additive migration
 * has not yet run (columns absent → dormant no-op).
 *
 * Real in-memory better-sqlite3 (repo class needs a test — repo-coverage gate),
 * schema built from the actual migrations so this test stays honest about
 * schema drift.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { SyncStatusRepository } from '../../../../../src/services/kg/sync/SyncStatusRepository';
import { up as upSyncStatus } from '../../../../../src/database/migrations/20260712000000-sync-status';
import { up as upQuarantine } from '../../../../../src/database/migrations/20260719000000-add-sync-status-quarantine';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { SyncStatusRow } from '../../../../../src/services/kg/sync/SyncConnector.types';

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

function realRow(overrides: Partial<SyncStatusRow> = {}): SyncStatusRow {
  return {
    source: 'apple',
    ident: 'c1',
    remote_ref: 'apple:c1',
    remote_version: 'rv1',
    local_version: 'lv1',
    content_hash_remote: 'h',
    content_hash_local: 'h',
    tombstoned_at: null,
    ...overrides,
  };
}

describe('SyncStatusRepository quarantine (Story 53.7)', () => {
  let rawDb: Database.Database;
  let repo: SyncStatusRepository;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rawDb = new Database(':memory:');
    await upSyncStatus(rawDb);
    await upQuarantine(rawDb);
    repo = new SyncStatusRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  describe('incrementFailure', () => {
    it('creates an inert row (all sync columns null) and returns the running count', () => {
      expect(repo.incrementFailure('apple', 'poison')).toBe(1);
      expect(repo.incrementFailure('apple', 'poison')).toBe(2);
      expect(repo.incrementFailure('apple', 'poison')).toBe(3);

      const row = rawDb
        .prepare('SELECT * FROM sync_status WHERE ident = ?')
        .get('poison') as any;
      expect(row.failure_count).toBe(3);
      expect(row.remote_version).toBeNull();
      expect(row.local_version).toBeNull();
      expect(row.quarantined_at).toBeNull();
    });

    it('preserves failure_count across a data upsert (ON CONFLICT does not touch it)', () => {
      repo.incrementFailure('apple', 'c1');
      repo.incrementFailure('apple', 'c1'); // count = 2
      repo.upsert(realRow({ ident: 'c1' })); // real sync data lands on the row

      const row = rawDb
        .prepare('SELECT * FROM sync_status WHERE ident = ?')
        .get('c1') as any;
      expect(row.failure_count).toBe(2); // untouched by upsert
      expect(row.remote_version).toBe('rv1');
    });
  });

  describe('markQuarantined / getQuarantined / countQuarantined', () => {
    it('stamps quarantined_at once and surfaces the ident via getQuarantined', () => {
      repo.incrementFailure('apple', 'poison');
      repo.markQuarantined('apple', 'poison');

      const row = rawDb
        .prepare('SELECT quarantined_at FROM sync_status WHERE ident = ?')
        .get('poison') as any;
      expect(row.quarantined_at).not.toBeNull();

      expect(repo.getQuarantined('apple')).toEqual(new Set(['poison']));
      expect(repo.countQuarantined('apple')).toBe(1);
    });

    it('getQuarantined is scoped by source and excludes non-quarantined rows', () => {
      repo.incrementFailure('apple', 'p1');
      repo.markQuarantined('apple', 'p1');
      repo.incrementFailure('apple', 'healthy'); // failing but not yet quarantined
      repo.incrementFailure('google', 'p2');
      repo.markQuarantined('google', 'p2');

      expect(repo.getQuarantined('apple')).toEqual(new Set(['p1']));
      expect(repo.getQuarantined('google')).toEqual(new Set(['p2']));
      expect(repo.countQuarantined('apple')).toBe(1);
    });

    it('markQuarantined does not restamp an already-quarantined row', () => {
      repo.incrementFailure('apple', 'p1');
      repo.markQuarantined('apple', 'p1');
      const firstStamp = (
        rawDb
          .prepare('SELECT quarantined_at FROM sync_status WHERE ident = ?')
          .get('p1') as any
      ).quarantined_at;

      repo.markQuarantined('apple', 'p1'); // second call: guarded no-op
      const secondStamp = (
        rawDb
          .prepare('SELECT quarantined_at FROM sync_status WHERE ident = ?')
          .get('p1') as any
      ).quarantined_at;
      expect(secondStamp).toBe(firstStamp);
    });
  });

  describe('clearQuarantine / resetFailure', () => {
    it('clearQuarantine resets failure_count to 0, clears quarantined_at, and returns the change count', () => {
      repo.incrementFailure('apple', 'p1');
      repo.incrementFailure('apple', 'p1');
      repo.markQuarantined('apple', 'p1');

      const cleared = repo.clearQuarantine('apple', 'p1');

      expect(cleared).toBe(1);
      const row = rawDb
        .prepare('SELECT * FROM sync_status WHERE ident = ?')
        .get('p1') as any;
      expect(row.failure_count).toBe(0);
      expect(row.quarantined_at).toBeNull();
      expect(repo.getQuarantined('apple').size).toBe(0);
      expect(repo.countQuarantined('apple')).toBe(0);
    });

    // Review P3(b): the real change count matters -- a caller (e.g.
    // AppleContactsSyncService.retryQuarantined) must be able to tell "I
    // asked for an ident but nothing was actually quarantined" apart from a
    // genuine clear, instead of assuming every requested ident was cleared.
    it('clearQuarantine returns 0 when the ident was never quarantined', () => {
      const cleared = repo.clearQuarantine('apple', 'never-quarantined');
      expect(cleared).toBe(0);
    });

    it('clearQuarantine returns 0 on a second call for an already-cleared ident', () => {
      repo.incrementFailure('apple', 'p1');
      repo.markQuarantined('apple', 'p1');

      expect(repo.clearQuarantine('apple', 'p1')).toBe(1);
      expect(repo.clearQuarantine('apple', 'p1')).toBe(0); // already clean
    });

    it('resetFailure clears the counter (delegates to the same effect)', () => {
      repo.incrementFailure('apple', 'p1');
      repo.resetFailure('apple', 'p1');
      expect(
        (
          rawDb
            .prepare('SELECT failure_count FROM sync_status WHERE ident = ?')
            .get('p1') as any
        ).failure_count
      ).toBe(0);
    });
  });

  describe('query errors are surfaced (not swallowed)', () => {
    /**
     * A db whose PRAGMA probe reports the columns present but whose real
     * queries throw — exercises each quarantine method's catch/rethrow path.
     */
    function throwingDbAccess(): IDatabaseAccess {
      const boom = () => {
        throw new Error('boom');
      };
      const pragma = {
        all: () => [{ name: 'failure_count' }, { name: 'quarantined_at' }],
        get: () => undefined,
        run: () => ({}),
      };
      const throwing = { all: boom, get: boom, run: boom };
      return {
        prepare: (sql: string) => (sql.includes('PRAGMA') ? pragma : throwing),
      } as unknown as IDatabaseAccess;
    }

    it('rethrows on a failing quarantine query', () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      const bad = new SyncStatusRepository(throwingDbAccess());
      expect(() => bad.getQuarantined('s')).toThrow('boom');
      expect(() => bad.incrementFailure('s', 'i')).toThrow('boom');
      expect(() => bad.markQuarantined('s', 'i')).toThrow('boom');
      expect(() => bad.clearQuarantine('s', 'i')).toThrow('boom');
      expect(() => bad.countQuarantined('s')).toThrow('boom');
    });
  });

  describe('graceful degradation when the migration has not run', () => {
    let bareDb: Database.Database;
    let bareRepo: SyncStatusRepository;

    beforeEach(async () => {
      bareDb = new Database(':memory:');
      await upSyncStatus(bareDb); // base table only — NO quarantine columns
      bareRepo = new SyncStatusRepository(makeDbAccess(bareDb));
    });

    afterEach(() => bareDb.close());

    it('all quarantine reads/writes are dormant no-ops (never throw, never quarantine)', () => {
      expect(bareRepo.incrementFailure('apple', 'p1')).toBe(0);
      expect(() => bareRepo.markQuarantined('apple', 'p1')).not.toThrow();
      expect(bareRepo.clearQuarantine('apple', 'p1')).toBe(0);
      expect(() => bareRepo.resetFailure('apple', 'p1')).not.toThrow();
      expect(bareRepo.getQuarantined('apple').size).toBe(0);
      expect(bareRepo.countQuarantined('apple')).toBe(0);
      // The base data path still works unaffected.
      bareRepo.upsert(realRow({ ident: 'c1' }));
      expect(bareRepo.getOne('apple', 'c1')?.remote_version).toBe('rv1');
    });
  });
});
