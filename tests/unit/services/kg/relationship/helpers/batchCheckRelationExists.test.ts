// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import type { IDatabaseAccess } from '../../../../../../src/types/IDatabaseAccess';
import { batchCheckRelationExists } from '../../../../../../src/services/kg/relationship/helpers/batchCheckRelationExists';

function makeDb(all: ReturnType<typeof vi.fn>): IDatabaseAccess {
  return { all } as unknown as IDatabaseAccess;
}

describe('batchCheckRelationExists', () => {
  it('returns an empty set without querying when there are no checks', async () => {
    const all = vi.fn();
    const result = await batchCheckRelationExists(makeDb(all), []);
    expect(result.size).toBe(0);
    expect(all).not.toHaveBeenCalled();
  });

  it('keys each returned row as from:to:type and binds three params per check', async () => {
    const all = vi
      .fn()
      .mockResolvedValue([
        { from_entity_id: 'a', to_entity_id: 'b', relation_type: 'works_at' },
      ]);
    const result = await batchCheckRelationExists(makeDb(all), [
      { from: 'a', to: 'b', type: 'works_at' },
      { from: 'a', to: 'c', type: 'knows' },
    ]);

    expect([...result]).toEqual(['a:b:works_at']);
    const [sql, params] = all.mock.calls[0];
    expect(sql.match(/UNION ALL/g)).toHaveLength(1);
    expect(sql).toContain('is_current = 1 AND deleted_at IS NULL');
    expect(params).toEqual(['a', 'b', 'works_at', 'a', 'c', 'knows']);
  });

  it('chunks checks into groups of 300 to stay under the SQLite parameter limit', async () => {
    const all = vi
      .fn()
      .mockResolvedValueOnce([
        { from_entity_id: 'f', to_entity_id: 't0', relation_type: 'r' },
      ])
      .mockResolvedValueOnce([
        { from_entity_id: 'f', to_entity_id: 't300', relation_type: 'r' },
      ]);
    const checks = Array.from({ length: 301 }, (_, i) => ({
      from: 'f',
      to: `t${i}`,
      type: 'r',
    }));

    const result = await batchCheckRelationExists(makeDb(all), checks);

    expect(all).toHaveBeenCalledTimes(2);
    expect(all.mock.calls[0][1]).toHaveLength(900);
    expect(all.mock.calls[1][1]).toEqual(['f', 't300', 'r']);
    expect(result).toEqual(new Set(['f:t0:r', 'f:t300:r']));
  });
});
