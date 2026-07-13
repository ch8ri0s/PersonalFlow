// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.2, Task 7.1 -- SyncConflictRepository: upsert-open idempotency,
 * the partial-unique-index enforcement (one OPEN conflict per (source,
 * ident)), and resolve/supersede status transitions.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

import Database from 'better-sqlite3';
import { SyncConflictRepository } from '../../../../../src/services/kg/sync/SyncConflictRepository';
import { up as upSyncConflicts } from '../../../../../src/database/migrations/20260713000000-sync-conflicts';
import type { IDatabaseAccess } from '../../../../../src/types/IDatabaseAccess';
import type { ConflictOutcome } from '../../../../../src/services/kg/sync/SyncConnector.types';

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

function outcome(overrides: Partial<ConflictOutcome> = {}): ConflictOutcome {
  return {
    source: 'test:src',
    ident: 'd',
    base: null,
    local: { ident: 'd', name: 'dave grohl' },
    remote: { ident: 'd', name: 'dave matthews' },
    localVersion: 'lv2',
    remoteVersion: 'rv2',
    ...overrides,
  };
}

describe('SyncConflictRepository (Story 53.2)', () => {
  let rawDb: Database.Database;
  let repo: SyncConflictRepository;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rawDb = new Database(':memory:');
    // Review finding #7: exercise the real migration's up() instead of
    // hand-duplicating its DDL -- keeps this test honest about schema drift.
    await upSyncConflicts(rawDb);
    repo = new SyncConflictRepository(makeDbAccess(rawDb));
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  describe('upsertOpen (AC2)', () => {
    it('inserts a new open conflict row', () => {
      repo.upsertOpen(outcome());
      const rows = rawDb.prepare('SELECT * FROM sync_conflicts').all() as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        source: 'test:src',
        ident: 'd',
        status: 'open',
        local_version: 'lv2',
        remote_version: 'rv2',
      });
      expect(JSON.parse(rows[0].local_payload)).toEqual({
        ident: 'd',
        name: 'dave grohl',
      });
    });

    it('re-recording the same (source, ident) while open refreshes the row, never duplicates it', () => {
      repo.upsertOpen(outcome());
      repo.upsertOpen(
        outcome({
          remote: { ident: 'd', name: 'dave matthews band' },
          remoteVersion: 'rv3',
        })
      );

      const rows = rawDb.prepare('SELECT * FROM sync_conflicts').all() as any[];
      expect(rows).toHaveLength(1);
      expect(rows[0].remote_version).toBe('rv3');
      expect(JSON.parse(rows[0].remote_payload)).toEqual({
        ident: 'd',
        name: 'dave matthews band',
      });
    });

    it('keeps the same id across a refresh', () => {
      repo.upsertOpen(outcome());
      const first = repo.getOpen('test:src', 'd')!;
      repo.upsertOpen(outcome({ remoteVersion: 'rv3' }));
      const second = repo.getOpen('test:src', 'd')!;
      expect(second.id).toBe(first.id);
    });

    it('a resolved row for the same pair does not block a brand-new open conflict (partial unique index)', () => {
      repo.upsertOpen(outcome());
      const first = repo.getOpen('test:src', 'd')!;
      repo.markResolved(first.id, 'manual');

      expect(() =>
        repo.upsertOpen(outcome({ remoteVersion: 'rv-new' }))
      ).not.toThrow();

      const rows = rawDb
        .prepare('SELECT * FROM sync_conflicts ORDER BY rowid')
        .all() as any[];
      expect(rows).toHaveLength(2);
      expect(rows[0].status).toBe('resolved');
      expect(rows[1].status).toBe('open');
    });

    it('rejects a conflict outcome with a null local or remote payload', () => {
      expect(() => repo.upsertOpen(outcome({ local: null as any }))).toThrow(
        /validation failed/
      );
    });
  });

  describe('getOpen / getById / listOpen', () => {
    it('getOpen returns undefined when no open conflict exists', () => {
      expect(repo.getOpen('test:src', 'nope')).toBeUndefined();
    });

    it('getById finds a conflict regardless of status', () => {
      repo.upsertOpen(outcome());
      const open = repo.getOpen('test:src', 'd')!;
      repo.markResolved(open.id, 'prefer_local');
      const byId = repo.getById(open.id)!;
      expect(byId.status).toBe('resolved');
      expect(byId.resolution).toBe('prefer_local');
    });

    it('listOpen returns only open conflicts, oldest first, optionally scoped by source', () => {
      repo.upsertOpen(outcome({ source: 'a:src', ident: '1' }));
      repo.upsertOpen(outcome({ source: 'a:src', ident: '2' }));
      repo.upsertOpen(outcome({ source: 'b:src', ident: '3' }));
      const resolvedOne = repo.getOpen('a:src', '1')!;
      repo.markResolved(resolvedOne.id, 'manual');

      const allOpen = repo.listOpen();
      expect(allOpen.map((c) => c.ident).sort()).toEqual(['2', '3']);

      const aOnly = repo.listOpen({ source: 'a:src' });
      expect(aOnly.map((c) => c.ident)).toEqual(['2']);
    });
  });

  describe('markResolved / markSuperseded / supersedeOpen (AC6/AC7)', () => {
    it('markResolved transitions an open row to resolved and stamps resolution', () => {
      repo.upsertOpen(outcome());
      const open = repo.getOpen('test:src', 'd')!;
      repo.markResolved(open.id, 'prefer_remote');

      const row = repo.getById(open.id)!;
      expect(row.status).toBe('resolved');
      expect(row.resolution).toBe('prefer_remote');
      expect(row.resolvedAt).not.toBeNull();
    });

    it('markResolved on an already-resolved row is a no-op (AC7 idempotency)', () => {
      repo.upsertOpen(outcome());
      const open = repo.getOpen('test:src', 'd')!;
      repo.markResolved(open.id, 'manual');
      const firstResolvedAt = repo.getById(open.id)!.resolvedAt;

      repo.markResolved(open.id, 'prefer_local'); // second call: no-op

      const row = repo.getById(open.id)!;
      expect(row.resolution).toBe('manual'); // unchanged -- WHERE status='open' matched nothing
      expect(row.resolvedAt).toBe(firstResolvedAt);
    });

    it('markSuperseded transitions an open row to superseded', () => {
      repo.upsertOpen(outcome());
      const open = repo.getOpen('test:src', 'd')!;
      repo.markSuperseded(open.id);
      expect(repo.getById(open.id)!.status).toBe('superseded');
    });

    it('supersedeOpen is a no-op when no open conflict exists for the pair', () => {
      expect(() => repo.supersedeOpen('test:src', 'nope')).not.toThrow();
      expect(repo.getOpen('test:src', 'nope')).toBeUndefined();
    });

    it('supersedeOpen finds the open row by (source, ident) directly', () => {
      repo.upsertOpen(outcome());
      repo.supersedeOpen('test:src', 'd');
      expect(repo.getOpen('test:src', 'd')).toBeUndefined();
      const rows = rawDb.prepare('SELECT * FROM sync_conflicts').all() as any[];
      expect(rows[0].status).toBe('superseded');
    });
  });
});
