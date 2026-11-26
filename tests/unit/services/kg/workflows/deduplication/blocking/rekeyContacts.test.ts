// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-301 / DW-302 / DW-299 / DW-345 — `rekeyContacts`: the ids are re-keyed
 * in one batch (current contacts recomputed, no-longer-current ones removed);
 * when the batch throws, every id is retried on its own and isolated, and the
 * return value counts the ids handled without error.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { logger } from '../../../../../../../src/utils/logger';
import { rekeyContacts } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/rekeyContacts';

/**
 * A rekeyer whose batch is all-or-nothing like the real one: it throws as
 * soon as any id of the batch would fail (nothing written), else succeeds.
 */
function makeService(current: Set<string>, failing: Set<string> = new Set()) {
  return {
    recomputeForEntities: vi.fn((ids: readonly string[]) => {
      const bad = ids.find(
        (id) => failing.has(id) || failing.has(`remove:${id}`)
      );
      if (bad) throw new Error(`batch ${bad}`);
      return {
        rekeyed: ids.filter((id) => current.has(id)),
        removed: ids.filter((id) => !current.has(id)),
      };
    }),
    recomputeForEntity: vi.fn((id: string) => {
      if (failing.has(id)) throw new Error(`recompute ${id}`);
      return current.has(id);
    }),
    removeForEntity: vi.fn((id: string) => {
      if (failing.has(`remove:${id}`)) throw new Error(`remove ${id}`);
    }),
  };
}

describe('rekeyContacts', () => {
  beforeEach(() => vi.clearAllMocks());

  it('re-keys the deduplicated ids in one batch', () => {
    const service = makeService(new Set(['a', 'b']));

    expect(rekeyContacts(service, ['a', 'b', 'a'], 'test')).toBe(2);
    expect(service.recomputeForEntities.mock.calls).toEqual([[['a', 'b']]]);
    expect(service.recomputeForEntity).not.toHaveBeenCalled();
    expect(service.removeForEntity).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('counts a no-longer-current id the batch removed as handled', () => {
    const service = makeService(new Set(['a']));
    const failed: string[] = [];

    expect(rekeyContacts(service, ['a', 'merged-loser'], 'test', failed)).toBe(
      2
    );
    expect(service.recomputeForEntities).toHaveBeenCalledWith([
      'a',
      'merged-loser',
    ]);
    expect(failed).toEqual([]);
  });

  it('falls back per contact when the batch throws: removes non-current ids, isolates failures', () => {
    const service = makeService(
      new Set(['a', 'c']),
      new Set(['b', 'remove:gone'])
    );

    const failed: string[] = [];
    expect(
      rekeyContacts(service, ['a', 'b', 'gone', 'c', 'loser'], 'merge', failed)
    ).toBe(3);
    expect(failed).toEqual(['b', 'gone']);
    expect(service.recomputeForEntity.mock.calls).toEqual([
      ['a'],
      ['b'],
      ['gone'],
      ['c'],
      ['loser'],
    ]);
    expect(service.removeForEntity).toHaveBeenCalledWith('loser');
    expect(logger.warn).toHaveBeenCalledWith(
      'merge: batched blocking-key re-key failed; retrying per contact',
      { contacts: 5, error: 'batch b' }
    );
    expect(logger.warn).toHaveBeenCalledWith(
      'merge: blocking-key re-key failed',
      { entityId: 'b', error: 'recompute b' }
    );
    expect(logger.warn).toHaveBeenCalledWith(
      'merge: blocking-key re-key failed',
      { entityId: 'gone', error: 'remove gone' }
    );
  });

  it('logs a non-Error throw as a string', () => {
    const service = makeService(new Set());
    service.recomputeForEntities.mockImplementation(() => {
      throw 'batch plain';
    });
    service.recomputeForEntity.mockImplementation(() => {
      throw 'plain';
    });

    expect(rekeyContacts(service, ['x'], 'op')).toBe(0);
    expect(logger.warn).toHaveBeenCalledWith(
      'op: batched blocking-key re-key failed; retrying per contact',
      { contacts: 1, error: 'batch plain' }
    );
    expect(logger.warn).toHaveBeenCalledWith('op: blocking-key re-key failed', {
      entityId: 'x',
      error: 'plain',
    });
  });

  it('returns 0 for no ids without touching the service', () => {
    const service = makeService(new Set());
    expect(rekeyContacts(service, [], 'op')).toBe(0);
    expect(service.recomputeForEntities).not.toHaveBeenCalled();
  });
});
