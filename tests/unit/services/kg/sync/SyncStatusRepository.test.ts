// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncStatusRepository (Story 53.1, FR-AR19 — test-debt review GAP 5).
 * Mirrors SyncConflictRepository.test.ts: runs the REAL migration's up()
 * against in-memory sqlite (no hand-duplicated DDL), then pins the
 * repository surface the engine runs on: upsert keyed on the (source, ident)
 * PRIMARY KEY (the UNIQUE constraint ON CONFLICT requires), tombstoning,
 * the count query behind the StorageEmpty rail, GC deletion, and a full
 * migration up()/down()/up() round-trip.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { SyncStatusRepository } from '../../../../../src/services/kg/sync/SyncStatusRepository';
import {
  up as upSyncStatus,
  down as downSyncStatus,
} from '../../../../../src/database/migrations/20260712000000-sync-status';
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

const SOURCE = 'apple';

function row(partial: Partial<SyncStatusRow> & { ident: string }): SyncStatusRow {
  return {
    source: partial.source ?? SOURCE,
    ident: partial.ident,
    remote_ref: partial.remote_ref ?? null,
    remote_version: partial.remote_version ?? null,
    local_version: partial.local_version ?? null,
    content_hash_remote: partial.content_hash_remote ?? null,
    content_hash_local: partial.content_hash_local ?? null,
    tombstoned_at: partial.tombstoned_at ?? null,
  };
}

describe('SyncStatusRepository (Story 53.1)', () => {
  let rawDb: Database.Database;
  let repo: SyncStatusRepository;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rawDb = new Database(':memory:');
    // Real migration up() — never hand-duplicated DDL (schema drift fails
    // here instead of silently diverging from production).
    await upSyncStatus(rawDb);
    repo = new SyncStatusRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  describe('upsert ON CONFLICT(source, ident)', () => {
    it('inserts a new base-snapshot row with every FR-AR19 column', () => {
      repo.upsert(
        row({
          ident: 'c1',
          remote_ref: 'apple:c1',
          remote_version: 'rv1',
          local_version: 'lv1',
          content_hash_remote: 'hr1',
          content_hash_local: 'hl1',
        })
      );

      const stored = repo.getOne(SOURCE, 'c1');
      expect(stored).toEqual({
        source: SOURCE,
        ident: 'c1',
        remote_ref: 'apple:c1',
        remote_version: 'rv1',
        local_version: 'lv1',
        content_hash_remote: 'hr1',
        content_hash_local: 'hl1',
        tombstoned_at: null,
      });
    });

    it('re-upserting the same (source, ident) UPDATES in place — never a second row', () => {
      repo.upsert(row({ ident: 'c1', remote_version: 'rv1' }));
      repo.upsert(
        row({
          ident: 'c1',
          remote_version: 'rv2',
          content_hash_remote: 'hr2',
        })
      );

      const all = rawDb.prepare('SELECT * FROM sync_status').all() as any[];
      expect(all).toHaveLength(1);
      expect(all[0].remote_version).toBe('rv2');
      expect(all[0].content_hash_remote).toBe('hr2');
    });

    it('the same ident under a DIFFERENT source is an independent row', () => {
      repo.upsert(row({ ident: 'c1', remote_version: 'apple-v' }));
      repo.upsert(
        row({ source: 'outlook', ident: 'c1', remote_version: 'outlook-v' })
      );

      expect(repo.getOne(SOURCE, 'c1')?.remote_version).toBe('apple-v');
      expect(repo.getOne('outlook', 'c1')?.remote_version).toBe('outlook-v');
      expect(repo.countBySource(SOURCE)).toBe(1);
      expect(repo.countBySource('outlook')).toBe(1);
    });

    it('rejects an invalid row (empty ident) via Zod before touching the table', () => {
      expect(() => repo.upsert(row({ ident: '' }))).toThrow(
        /sync_status validation failed/
      );
      expect(rawDb.prepare('SELECT * FROM sync_status').all()).toHaveLength(0);
    });
  });

  describe('reads', () => {
    it('getBySource returns only that source; getOne returns undefined on a miss', () => {
      repo.upsert(row({ ident: 'c1' }));
      repo.upsert(row({ ident: 'c2' }));
      repo.upsert(row({ source: 'outlook', ident: 'o1' }));

      const apple = repo.getBySource(SOURCE);
      expect(apple.map((r) => r.ident).sort()).toEqual(['c1', 'c2']);
      expect(repo.getOne(SOURCE, 'nope')).toBeUndefined();
    });

    it('countBySource drives the StorageEmpty rail: 0 on empty, exact count otherwise', () => {
      expect(repo.countBySource(SOURCE)).toBe(0);
      repo.upsert(row({ ident: 'c1' }));
      repo.upsert(row({ ident: 'c2' }));
      expect(repo.countBySource(SOURCE)).toBe(2);
    });
  });

  describe('tombstone + GC', () => {
    it('tombstone stamps tombstoned_at (marker only) without removing the row', () => {
      repo.upsert(row({ ident: 'c1' }));

      repo.tombstone(SOURCE, 'c1');

      const stored = repo.getOne(SOURCE, 'c1');
      expect(stored).toBeDefined();
      expect(stored!.tombstoned_at).not.toBeNull();
      // Still counted — tombstoned rows are part of the base snapshot until GC.
      expect(repo.countBySource(SOURCE)).toBe(1);
    });

    it('deleteRow hard-deletes exactly one (source, ident) — the GC path', () => {
      repo.upsert(row({ ident: 'c1' }));
      repo.upsert(row({ ident: 'c2' }));

      repo.deleteRow(SOURCE, 'c1');

      expect(repo.getOne(SOURCE, 'c1')).toBeUndefined();
      expect(repo.getOne(SOURCE, 'c2')).toBeDefined();
      expect(repo.countBySource(SOURCE)).toBe(1);
    });
  });

  describe('migration round-trip (GAP 5: exercise down())', () => {
    it('down() drops the table; a fresh up() recreates a working, empty schema', async () => {
      repo.upsert(row({ ident: 'c1' }));
      expect(repo.countBySource(SOURCE)).toBe(1);

      await downSyncStatus(rawDb);
      const table = rawDb
        .prepare(
          `SELECT name FROM sqlite_master WHERE type='table' AND name='sync_status'`
        )
        .get();
      expect(table).toBeUndefined();

      await upSyncStatus(rawDb);
      expect(repo.countBySource(SOURCE)).toBe(0);
      repo.upsert(row({ ident: 'c1' }));
      expect(repo.getOne(SOURCE, 'c1')).toBeDefined();
    });
  });
});
