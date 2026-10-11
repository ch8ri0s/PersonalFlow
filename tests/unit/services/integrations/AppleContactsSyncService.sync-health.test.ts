// @vitest-environment node
// SPDX-License-Identifier: EUPL-1.2
/**
 * AppleContactsSyncService.getSyncHealth() (Story 53.6, AC4 — test-debt
 * review GAP 4; cursor storage moved to `sync_cursors` by Story 54.0 AC8).
 * The health readout has three inputs, each pinned here at the service's
 * own constructor seams:
 *
 *   - token_state: 'present' iff `SyncCursorStore.load('apple')` finds a
 *     stored engine cursor (the `sync_cursors` table), else
 *     'resync-pending'.
 *   - last_sync: `SyncCursorStore.loadLastCompletedAt('apple')` (Patch J:
 *     stamped only on a fully successful run), never `sync_status.updated_at`.
 *   - pending_conflicts: COUNT of OPEN `sync_conflicts` rows with source
 *     'apple' — real rows in real in-memory sqlite (real migration DDL), so
 *     a broken listOpen filter fails here.
 *
 * The native bridge is mocked at module level; getSyncHealth never touches
 * it.
 */
import { neverGrantedConsent } from '../../../helpers/consent-stub';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('better-sqlite3');

vi.mock(
  '../../../../src/plugins/apple-contacts/native/MacContactsBridge',
  () => ({
    MacContactsBridge: {
      getInstance: vi.fn(() => ({
        getStatus: vi.fn(),
      })),
    },
  })
);

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

import Database from 'better-sqlite3';
import { AppleContactsSyncService } from '../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';
import { SyncConflictRepository } from '../../../../src/services/kg/sync/SyncConflictRepository';
import { SyncCursorStore } from '../../../../src/repositories/SyncCursorStore';
import { up as upSyncConflicts } from '../../../../src/database/migrations/20260713000000-sync-conflicts';
import { up as upSyncCursors } from '../../../../src/database/migrations/20260920010000-add-sync-cursors';
import type { IDatabaseAccess } from '../../../../src/types/IDatabaseAccess';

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

/** In-memory settings service exposing exactly the token-port surface the
 * service adapts (`settingsAsTokenPort`). */
function makeSettingsService(seed: Record<string, unknown> = {}) {
  const values = new Map<string, unknown>(Object.entries(seed));
  return {
    getSetting: vi.fn(async (key: string) => ({
      success: true,
      data: values.get(key),
    })),
    setSetting: vi.fn(async () => ({ success: true })),
  };
}

function makeService(db: IDatabaseAccess): AppleContactsSyncService {
  return new AppleContactsSyncService(
    db,
    { getEntity: vi.fn() } as any, // entityService — unused by getSyncHealth
    {} as any, // relationshipService
    {} as any, // searchService
    { executeWithRetry: vi.fn() } as any, // transactionManager
    { isDarwin: () => true, getPlatform: () => 'darwin' } as any,
    neverGrantedConsent
  );
}

function seedOpenConflict(
  conflictRepo: SyncConflictRepository,
  source: string,
  ident: string
): void {
  conflictRepo.upsertOpen({
    source,
    ident,
    base: null,
    local: { ident, first_name: 'Dave' },
    remote: { ident, first_name: 'David' },
    localVersion: 'lv1',
    remoteVersion: 'rv1',
  });
}

describe('AppleContactsSyncService.getSyncHealth (Story 53.6 AC4)', () => {
  let rawDb: Database.Database;
  let db: IDatabaseAccess;

  beforeEach(async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {});
    rawDb = new Database(':memory:');
    await upSyncConflicts(rawDb);
    await upSyncCursors(rawDb);
    db = makeDbAccess(rawDb);
  });

  afterEach(() => {
    rawDb.close();
    vi.restoreAllMocks();
  });

  it('reports resync-pending with a null last_sync and zero conflicts on a never-synced install', async () => {
    const service = makeService(db);
    service.setSettingsService(makeSettingsService() as any);

    const result = await service.getSyncHealth();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      last_sync: null,
      token_state: 'resync-pending',
      pending_conflicts: 0,
      quarantined_count: 0, // added by Story 53.7 (poison-item quarantine)
    });
  });

  it('reports token_state present and the run-completion marker as last_sync once a cursor is persisted', async () => {
    const service = makeService(db);
    service.setSettingsService(makeSettingsService() as any);
    // Story 54.0 AC8: the cursor lives in `sync_cursors`, not a Setting —
    // seed it directly via SyncCursorStore.save (same store getSyncHealth
    // reads through). Pin the completion timestamp with a raw UPDATE so the
    // assertion below is deterministic instead of racing `Date.now()`.
    new SyncCursorStore(db).save('apple', 'engine-token-v1');
    rawDb
      .prepare(`UPDATE sync_cursors SET last_completed_at = ? WHERE source = ?`)
      .run('2026-07-13T12:00:00.000Z', 'apple');

    const result = await service.getSyncHealth();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      last_sync: '2026-07-13T12:00:00.000Z',
      token_state: 'present',
      pending_conflicts: 0,
      quarantined_count: 0, // added by Story 53.7 (poison-item quarantine)
    });
  });

  it("counts exactly the OPEN 'apple'-source sync_conflicts rows as pending_conflicts", async () => {
    const conflictRepo = new SyncConflictRepository(db);
    seedOpenConflict(conflictRepo, 'apple', 'c1');
    seedOpenConflict(conflictRepo, 'apple', 'c2');
    // Different source and a resolved apple row: both must NOT be counted.
    seedOpenConflict(conflictRepo, 'gmail', 'g1');
    seedOpenConflict(conflictRepo, 'apple', 'c3');
    const c3 = conflictRepo.getOpen('apple', 'c3')!;
    conflictRepo.markResolved(c3.id, 'manual');

    const service = makeService(db);
    service.setSettingsService(makeSettingsService() as any);

    const result = await service.getSyncHealth();

    expect(result.success).toBe(true);
    expect(result.data!.pending_conflicts).toBe(2);
  });

  it('degrades to resync-pending (never throws) when no settings service is injected', async () => {
    const service = makeService(db); // setSettingsService never called

    const result = await service.getSyncHealth();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      last_sync: null,
      token_state: 'resync-pending',
      pending_conflicts: 0,
      quarantined_count: 0, // added by Story 53.7 (poison-item quarantine)
    });
  });
});
