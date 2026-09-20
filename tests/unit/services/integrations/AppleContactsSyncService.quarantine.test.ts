// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.7 Task 5.4 — quarantine readout (`getSyncHealth().quarantined_count`)
 * and retry action (`retryQuarantined()`).
 *
 * Drives the REAL `SyncStatusRepository`/`SyncConflictRepository` (constructed
 * internally by `AppleContactsSyncService` from the injected `db`) through a
 * SQL-shaped mock db, rather than mocking the repositories themselves --
 * proves the composition, not just that a method was called.
 */
import { neverGrantedConsent } from '../../../helpers/consent-stub';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AppleContactsSyncService } from '../../../../src/plugins/apple-contacts/services/AppleContactsSyncService';

vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('../../../../src/utils/PlatformChecker', () => ({
  PlatformChecker: class {
    isDarwin() {
      return true;
    }
  },
}));

interface SyncStatusRow {
  ident: string;
  quarantined_at: string | null;
  failure_count: number;
}

/** Minimal in-memory `sync_status`/`sync_conflicts`/`sync_cursors` double
 * driven by SQL text matching, so the REAL `SyncStatusRepository`/
 * `SyncConflictRepository`/`SyncCursorStore` (constructed by
 * `AppleContactsSyncService`) run against it unmodified. */
function createFakeSyncDb(rows: SyncStatusRow[]) {
  const state = new Map(rows.map((r) => [r.ident, { ...r }]));
  // Story 54.0 AC8: the engine cursor now lives in `sync_cursors`, keyed by
  // `source` -- seed an 'apple' row so retryQuarantined's clear-on-success
  // path has something real to delete.
  const cursorRows = new Map<string, { token: string | null }>([
    ['apple', { token: 'seed-token' }],
  ]);

  const prepare = vi.fn((sql: string) => {
    if (sql.includes('PRAGMA table_info(sync_status)')) {
      return {
        all: () => [{ name: 'failure_count' }, { name: 'quarantined_at' }],
      };
    }
    if (sql.includes('COUNT(*) AS n FROM sync_status')) {
      return {
        get: () => ({
          n: [...state.values()].filter((r) => r.quarantined_at !== null)
            .length,
        }),
      };
    }
    if (sql.includes('SELECT ident FROM sync_status')) {
      return {
        all: () =>
          [...state.values()]
            .filter((r) => r.quarantined_at !== null)
            .map((r) => ({ ident: r.ident })),
      };
    }
    if (sql.includes('UPDATE sync_status')) {
      return {
        // Mirrors the real UPDATE's WHERE guard (only dirty rows count as a
        // change) so `.run().changes` behaves like real better-sqlite3 --
        // SyncStatusRepository.clearQuarantine's real return value.
        run: (_source: string, ident: string) => {
          const row = state.get(ident);
          const wasDirty =
            !!row && (row.quarantined_at !== null || row.failure_count !== 0);
          if (row) {
            row.quarantined_at = null;
            row.failure_count = 0;
          }
          return { changes: wasDirty ? 1 : 0 };
        },
      };
    }
    if (sql.includes('FROM sync_conflicts')) {
      return { all: () => [] };
    }
    if (sql.includes('DELETE FROM sync_cursors')) {
      return {
        run: (source: string) => {
          cursorRows.delete(source);
          return { changes: 1 };
        },
      };
    }
    if (sql.includes('FROM sync_cursors')) {
      return {
        get: (source: string) => {
          const row = cursorRows.get(source);
          return row
            ? { token: row.token, last_completed_at: null }
            : undefined;
        },
      };
    }
    // AppleSyncStateRepository / ContactSourceRecordRepository / any other
    // repo the constructor wires but this test doesn't exercise.
    return { all: () => [], get: () => undefined, run: () => undefined };
  });

  return { prepare, state, cursorRows };
}

function createService(rows: SyncStatusRow[]) {
  const db = createFakeSyncDb(rows);
  const settings = {
    getSetting: vi.fn().mockResolvedValue({ success: false }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
  };
  const svc = new AppleContactsSyncService(
    db as any,
    { getEntity: vi.fn() } as any,
    {} as any,
    {} as any,
    {} as any,
    undefined,
    neverGrantedConsent
  );
  svc.setSettingsService(settings as any);
  return { svc, db, settings };
}

describe('AppleContactsSyncService quarantine (Story 53.7 Task 5.4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('getSyncHealth() reports quarantined_count from sync_status', async () => {
    const { svc } = createService([
      { ident: 'A1', quarantined_at: '2026-07-01T00:00:00Z', failure_count: 5 },
      { ident: 'A2', quarantined_at: null, failure_count: 0 },
      { ident: 'A3', quarantined_at: '2026-07-02T00:00:00Z', failure_count: 5 },
    ]);

    const result = await svc.getSyncHealth();

    expect(result.success).toBe(true);
    expect(result.data?.quarantined_count).toBe(2);
  });

  it('retryQuarantined(ident) clears quarantine for that ident only', async () => {
    const { svc } = createService([
      { ident: 'A1', quarantined_at: '2026-07-01T00:00:00Z', failure_count: 5 },
      { ident: 'A2', quarantined_at: '2026-07-01T00:00:00Z', failure_count: 5 },
    ]);

    const result = await svc.retryQuarantined('A1');

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ cleared: 1 });

    const health = await svc.getSyncHealth();
    expect(health.data?.quarantined_count).toBe(1);
  });

  it('retryQuarantined() with no ident clears every quarantined ident', async () => {
    const { svc } = createService([
      { ident: 'A1', quarantined_at: '2026-07-01T00:00:00Z', failure_count: 5 },
      { ident: 'A2', quarantined_at: '2026-07-01T00:00:00Z', failure_count: 5 },
      { ident: 'A3', quarantined_at: null, failure_count: 0 },
    ]);

    const result = await svc.retryQuarantined();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ cleared: 2 });

    const health = await svc.getSyncHealth();
    expect(health.data?.quarantined_count).toBe(0);
  });

  it('retryQuarantined() with no quarantined idents is a no-op success', async () => {
    const { svc } = createService([]);

    const result = await svc.retryQuarantined();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ cleared: 0 });
  });

  // Review P3(a)/(b): a remote-origin dropped delta cannot be recovered by
  // clearing quarantine alone -- the connector's cursor already advanced
  // past the failed remote event. Clearing quarantine must ALSO clear the
  // persisted engine cursor (Story 54.0 AC8: `sync_cursors`, not a Setting)
  // so the NEXT composition run takes the proven empty-token -> full-resync
  // path.
  it('retryQuarantined(ident) that actually clears something also clears the persisted sync cursor', async () => {
    const { svc, db } = createService([
      { ident: 'A1', quarantined_at: '2026-07-01T00:00:00Z', failure_count: 5 },
    ]);
    expect(db.cursorRows.has('apple')).toBe(true); // seeded

    const result = await svc.retryQuarantined('A1');

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ cleared: 1 });
    expect(db.cursorRows.has('apple')).toBe(false);
  });

  it('retryQuarantined(ident) that clears nothing reports cleared: 0 and does NOT touch the cursor', async () => {
    const { svc, db } = createService([
      { ident: 'A1', quarantined_at: null, failure_count: 0 },
    ]);

    // 'A1' is not currently quarantined -- the UPDATE's WHERE guard matches
    // zero rows, so clearQuarantine returns 0 real changes.
    const result = await svc.retryQuarantined('A1');

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ cleared: 0 });
    expect(db.cursorRows.has('apple')).toBe(true);
  });

  it('retryQuarantined() with no quarantined idents does not touch the cursor (no-op)', async () => {
    const { svc, db } = createService([]);

    const result = await svc.retryQuarantined();

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ cleared: 0 });
    expect(db.cursorRows.has('apple')).toBe(true);
  });
});
