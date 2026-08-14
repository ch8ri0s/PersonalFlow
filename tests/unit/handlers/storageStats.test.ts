// SPDX-License-Identifier: EUPL-1.2
/**
 * Observation Storage Growth Guard — Story 40.4 unit tests.
 *
 * Written BEFORE the implementation (Facts-First Beat 3): these are the red
 * facts that the implementation must turn green. They cover the four Story-40.4
 * cases — normal (ratio < 10%), breach (ratio > 10% with warning), the
 * threshold boundary, and the empty observations table (no divide-by-zero) —
 * plus the DB-reading wiring via a mock better-sqlite3 handle (no native
 * module required).
 */
import { describe, it, expect, vi } from 'vitest';
import {
  computeStorageStats,
  readStorageStats,
  NFR3_RATIO_THRESHOLD,
} from '../../../src/electron/handlers/migrated/storageStats';

describe('computeStorageStats (Story 40.4)', () => {
  it('normal case: ratio < 10% reports stats with no warning', () => {
    const r = computeStorageStats({
      total_db_bytes: 1000,
      observations_bytes: 50,
      observations_row_count: 10,
    });
    expect(r.observations_ratio).toBeCloseTo(0.05);
    expect(r.warning).toBeUndefined();
    expect(r.message).toBeUndefined();
    expect(r.total_db_bytes).toBe(1000);
    expect(r.observations_bytes).toBe(50);
    expect(r.observations_row_count).toBe(10);
  });

  it('breach case: ratio > 10% sets NFR3_BREACH warning + message', () => {
    const r = computeStorageStats({
      total_db_bytes: 1000,
      observations_bytes: 120,
      observations_row_count: 999,
    });
    expect(r.observations_ratio).toBeCloseTo(0.12);
    expect(r.warning).toBe('NFR3_BREACH');
    expect(r.message).toMatch(/10%/);
  });

  it('boundary: exactly at the threshold is NOT a breach', () => {
    const r = computeStorageStats({
      total_db_bytes: 1000,
      observations_bytes: 100, // exactly 10%
      observations_row_count: 100,
    });
    expect(r.observations_ratio).toBe(NFR3_RATIO_THRESHOLD);
    expect(r.warning).toBeUndefined();
  });

  it('empty observations table: zero everything, ratio 0, no divide-by-zero', () => {
    const r = computeStorageStats({
      total_db_bytes: 0,
      observations_bytes: 0,
      observations_row_count: 0,
    });
    expect(r.observations_ratio).toBe(0);
    expect(Number.isNaN(r.observations_ratio)).toBe(false);
    expect(r.warning).toBeUndefined();
  });
});

describe('readStorageStats (Story 40.4)', () => {
  function mockDb(opts: {
    pageCount: number;
    pageSize: number;
    obsCount: number;
    obsBytes: number;
  }) {
    return {
      pragma: vi.fn((name: string) => {
        if (name === 'page_count') return opts.pageCount;
        if (name === 'page_size') return opts.pageSize;
        return 0;
      }),
      prepare: vi.fn((sql: string) => ({
        get: () => {
          if (sql.includes('COUNT(*)')) return { n: opts.obsCount };
          if (sql.includes('dbstat')) return { bytes: opts.obsBytes };
          return undefined;
        },
      })),
    } as any;
  }

  it('wires pragma + dbstat results into a normal (no-warning) result', () => {
    const db = mockDb({
      pageCount: 1000,
      pageSize: 4096,
      obsCount: 500,
      obsBytes: 100_000,
    });
    const r = readStorageStats(db);
    expect(r.total_db_bytes).toBe(1000 * 4096); // 4,096,000
    expect(r.observations_bytes).toBe(100_000);
    expect(r.observations_row_count).toBe(500);
    expect(r.observations_ratio).toBeCloseTo(100_000 / 4_096_000);
    expect(r.warning).toBeUndefined();
  });

  it('flags a breach when dbstat shows observations > 10% of DB', () => {
    const db = mockDb({
      pageCount: 100,
      pageSize: 4096,
      obsCount: 5000,
      obsBytes: 100_000,
    });
    const r = readStorageStats(db);
    expect(r.total_db_bytes).toBe(409_600);
    expect(r.observations_ratio).toBeGreaterThan(NFR3_RATIO_THRESHOLD);
    expect(r.warning).toBe('NFR3_BREACH');
  });
});
