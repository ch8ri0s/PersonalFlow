// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-325 — `keepCurrentPairs` drops pairs naming a non-current contact and
 * reads currency in chunks under SQLite's bound-parameter limit.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  keepCurrentPairs,
  selectCurrentEntityIds,
} from '../../../../../../src/services/kg/workflows/duplicateScan/keepCurrentPairs';

describe('keepCurrentPairs (DW-325)', () => {
  it('keeps only pairs whose two contacts are current', () => {
    const query = vi.fn((_sql: string, ids: string[]) =>
      ids.filter((id) => id !== 'gone').map((id) => ({ id }))
    );
    const pairs = [
      { contact1_id: 'a', contact2_id: 'b' },
      { contact1_id: 'a', contact2_id: 'gone' },
    ];

    expect(keepCurrentPairs(pairs, query)).toEqual([pairs[0]]);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('does not query for an empty list', () => {
    const query = vi.fn();
    expect(keepCurrentPairs([], query)).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it('reads distinct ids in chunks of 500', () => {
    const ids = Array.from({ length: 1001 }, (_, i) => `c${i}`);
    const query = vi.fn((_sql: string, chunk: string[]) =>
      chunk.map((id) => ({ id }))
    );

    const current = selectCurrentEntityIds([...ids, 'c0'], query);

    expect(current.size).toBe(1001);
    expect(query.mock.calls.map((c) => c[1].length)).toEqual([500, 500, 1]);
  });
});
