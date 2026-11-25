// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-301 / DW-302 / DW-299 — `rekeyContacts`: each id is recomputed from
 * stored state, a no-longer-current id has its key row removed, every id is
 * isolated, and the return value counts the ids handled without error.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { logger } from '../../../../../../../src/utils/logger';
import { rekeyContacts } from '../../../../../../../src/services/kg/workflows/deduplication/blocking/rekeyContacts';

function makeService(current: Set<string>, failing: Set<string> = new Set()) {
  return {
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

  it('recomputes each current contact once, deduplicating ids', () => {
    const service = makeService(new Set(['a', 'b']));

    expect(rekeyContacts(service, ['a', 'b', 'a'], 'test')).toBe(2);
    expect(service.recomputeForEntity.mock.calls).toEqual([['a'], ['b']]);
    expect(service.removeForEntity).not.toHaveBeenCalled();
  });

  it('removes the key row of an id that is no longer a current contact', () => {
    const service = makeService(new Set(['a']));

    expect(rekeyContacts(service, ['a', 'merged-loser'], 'test')).toBe(2);
    expect(service.removeForEntity).toHaveBeenCalledWith('merged-loser');
  });

  it('isolates a failing id, logs it, and keeps going', () => {
    const service = makeService(
      new Set(['a', 'c']),
      new Set(['b', 'remove:gone'])
    );

    const failed: string[] = [];
    expect(
      rekeyContacts(service, ['a', 'b', 'gone', 'c'], 'merge', failed)
    ).toBe(2);
    expect(failed).toEqual(['b', 'gone']);
    expect(service.recomputeForEntity).toHaveBeenCalledWith('c');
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
    service.recomputeForEntity.mockImplementation(() => {
      throw 'plain';
    });

    expect(rekeyContacts(service, ['x'], 'op')).toBe(0);
    expect(logger.warn).toHaveBeenCalledWith('op: blocking-key re-key failed', {
      entityId: 'x',
      error: 'plain',
    });
  });

  it('returns 0 for no ids', () => {
    expect(rekeyContacts(makeService(new Set()), [], 'op')).toBe(0);
  });
});
