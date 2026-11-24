// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.4 — the duplicate scan's pair loop yields to the event loop every
 * 250 pairs, and its result (pairs, order, scores, reasons) is identical
 * with and without the yields.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const yields = vi.hoisted(() => ({
  count: 0,
  mode: 'real' as 'real' | 'none' | 'interleave',
  interleaved: 0,
}));

vi.mock('../../../../../src/utils/yieldToEventLoop', async (importActual) => {
  const actual =
    await importActual<
      typeof import('../../../../../src/utils/yieldToEventLoop')
    >();
  return {
    yieldToEventLoop: async () => {
      yields.count += 1;
      if (yields.mode === 'none') return;
      if (yields.mode === 'interleave') {
        // Other main-process work runs at the yield.
        setImmediate(() => {
          yields.interleaved += 1;
        });
      }
      await actual.yieldToEventLoop();
    },
  };
});

import {
  DuplicateScanService,
  SCAN_YIELD_CHUNK_PAIRS,
} from '../../../../../src/services/kg/workflows/DuplicateScanService';
import {
  buildDuplicateScanDb,
  contactRow,
  type RawContactRow,
} from '../../../../helpers/duplicateScanDbMock';

const FIRST = ['Anna', 'Ann', 'Bob', 'Robert', 'Carla', 'Karla', 'Dan', 'Eve'];

/** `n` Smith-like contacts: one name block, some near-duplicates. */
function smithBlock(n: number): RawContactRow[] {
  return Array.from({ length: n }, (_, i) =>
    contactRow(`c-${String(i).padStart(3, '0')}`, {
      first_name: FIRST[i % FIRST.length],
      last_name: i % 5 === 0 ? 'Smyth' : 'Smith',
      ...(i % 3 === 0
        ? { email: `${FIRST[i % FIRST.length].toLowerCase()}@acme.test` }
        : {}),
      ...(i % 4 === 0 ? { phone: `+4179000${i % 8}` } : {}),
    })
  );
}

/** The comparable part of a suggestion (ids and timestamps are minted). */
function comparable(suggestions: unknown[] | undefined) {
  return (suggestions ?? []).map((s) => {
    const { contact1_id, contact2_id, confidence, match_reasons } = s as {
      contact1_id: string;
      contact2_id: string;
      confidence: number;
      match_reasons: unknown;
    };
    return { contact1_id, contact2_id, confidence, match_reasons };
  });
}

async function scan(rows: RawContactRow[]) {
  const { db } = buildDuplicateScanDb(rows);
  const service = new DuplicateScanService(db as never);
  const result = await service.runFullScan({
    persist: false,
    timeout_ms: 600_000,
  });
  expect(result.success).toBe(true);
  return result.data!;
}

describe('DuplicateScanService chunked yields (Story 70.4)', () => {
  beforeEach(() => {
    yields.count = 0;
    yields.interleaved = 0;
    yields.mode = 'real';
  });

  it('yields every 250 pairs', () => {
    expect(SCAN_YIELD_CHUNK_PAIRS).toBe(250);
  });

  it('yields exactly ⌊pairs / 250⌋ times on one block of n contacts', async () => {
    const n = 60;
    const pairs = (n * (n - 1)) / 2; // one `name:smi` block, no email blocks
    const rows = smithBlock(n).map((row) => {
      const props = JSON.parse(row.properties) as Record<string, unknown>;
      return contactRow(row.id, { ...props, last_name: 'Smith', email: null });
    });
    await scan(rows);
    expect(yields.count).toBe(Math.floor(pairs / SCAN_YIELD_CHUNK_PAIRS));
  });

  it('does not yield on a scan below one chunk', async () => {
    await scan(smithBlock(10));
    expect(yields.count).toBe(0);
  });

  it('returns the same pairs, in the same order, with and without yielding', async () => {
    const rows = smithBlock(80);

    yields.mode = 'none';
    const without = comparable((await scan(rows)).suggestions);
    yields.mode = 'interleave';
    const withYields = comparable((await scan(rows)).suggestions);

    expect(without.length).toBeGreaterThan(0);
    expect(yields.interleaved).toBeGreaterThan(0);
    expect(withYields).toEqual(without);
  });
});
