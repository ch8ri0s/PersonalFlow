// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * DW-365 — after-commit callbacks share the graph-change scope's semantics.
 *
 * `deferToCommit(fn)` runs `fn` at once outside any scope; inside one it is
 * buffered, handed up on a nested commit, run on the outermost commit, and
 * dropped on discard. A failing callback is logged and never fails the commit
 * or the callbacks queued after it.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { logger } from '../../../../../src/utils/logger';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import {
  createRecordingGraphChangePort,
  deferToCommit,
  openGraphChangeScope,
  withAfterCommitDelivery,
} from '../../../../../src/services/kg/graphChange';

function createDbDouble() {
  const log: string[] = [];
  return {
    log,
    beginTransaction: vi.fn(() => log.push('BEGIN')),
    commit: vi.fn(() => log.push('COMMIT')),
    rollback: vi.fn(() => log.push('ROLLBACK')),
    withTransaction: vi.fn(<T>(fn: () => T): T => {
      log.push('BEGIN');
      try {
        const result = fn();
        log.push('COMMIT');
        return result;
      } catch (error) {
        log.push('ROLLBACK');
        throw error;
      }
    }),
  };
}

describe('deferToCommit (DW-365)', () => {
  beforeEach(() => {
    vi.mocked(logger.warn).mockClear();
  });

  it('runs at once when no scope is open', () => {
    const fn = vi.fn();
    deferToCommit(fn, 'test');
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('inside an async transaction: not called before COMMIT, called once after it', async () => {
    const db = createDbDouble();
    const tm = new TransactionManager(db as never);
    const fn = vi.fn(() => db.log.push('CALLBACK'));

    await tm.withTransaction(async () => {
      deferToCommit(fn, 'test');
      await Promise.resolve();
      expect(fn).not.toHaveBeenCalled();
    });

    expect(fn).toHaveBeenCalledTimes(1);
    expect(db.log).toEqual(['BEGIN', 'COMMIT', 'CALLBACK']);
  });

  it('inside an async transaction that rolls back: never called', async () => {
    const tm = new TransactionManager(createDbDouble() as never);
    const fn = vi.fn();

    await expect(
      tm.withTransaction(async () => {
        deferToCommit(fn, 'test');
        throw new Error('roll back');
      })
    ).rejects.toThrow('roll back');

    expect(fn).not.toHaveBeenCalled();
  });

  it('inside a sync transaction: called after COMMIT, dropped on ROLLBACK', () => {
    const db = createDbDouble();
    const tm = new TransactionManager(db as never);
    const committed = vi.fn(() => db.log.push('CALLBACK'));
    const rolledBack = vi.fn();

    tm.withTransactionSync(() => deferToCommit(committed, 'test'));
    expect(() =>
      tm.withTransactionSync(() => {
        deferToCommit(rolledBack, 'test');
        throw new Error('roll back');
      })
    ).toThrow('roll back');

    expect(committed).toHaveBeenCalledTimes(1);
    expect(db.log.slice(0, 3)).toEqual(['BEGIN', 'COMMIT', 'CALLBACK']);
    expect(rolledBack).not.toHaveBeenCalled();
  });

  it('a nested commit is held until the outer commit', () => {
    const outer = openGraphChangeScope();
    const fn = vi.fn();

    outer.run(() => {
      const nested = openGraphChangeScope();
      nested.run(() => deferToCommit(fn, 'test'));
      nested.commit();
      expect(fn).not.toHaveBeenCalled();
    });
    outer.commit();

    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('a nested discard drops only its own callbacks', () => {
    const outer = openGraphChangeScope();
    const kept = vi.fn();
    const dropped = vi.fn();

    outer.run(() => {
      deferToCommit(kept, 'kept');
      const nested = openGraphChangeScope();
      nested.run(() => deferToCommit(dropped, 'dropped'));
      nested.discard();
    });
    outer.commit();

    expect(kept).toHaveBeenCalledTimes(1);
    expect(dropped).not.toHaveBeenCalled();
  });

  it('keeps emission order with graph changes in the same scope', () => {
    const recording = createRecordingGraphChangePort();
    const port = withAfterCommitDelivery(recording);
    const order: string[] = [];
    const scope = openGraphChangeScope();

    scope.run(() => {
      port.emit({
        entity_type: 'Contact',
        operation: 'created',
        entity_ids: ['c-1'],
      });
      deferToCommit(
        () => order.push(`callback after ${recording.changes.length}`),
        'order'
      );
      port.emit({
        entity_type: 'Contact',
        operation: 'updated',
        entity_ids: ['c-1'],
      });
    });
    expect(recording.changes).toEqual([]);
    scope.commit();

    expect(order).toEqual(['callback after 1']);
    expect(recording.changes).toHaveLength(2);
  });

  it('a throwing callback is logged; the commit succeeds and later callbacks run', async () => {
    const tm = new TransactionManager(createDbDouble() as never);
    const later = vi.fn();

    const result = await tm.withTransaction(async () => {
      deferToCommit(() => {
        throw new Error('listener exploded');
      }, 'exploding');
      deferToCommit(later, 'later');
      return 'committed';
    });

    expect(result).toBe('committed');
    expect(later).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalledWith(
      'After-commit callback failed',
      expect.objectContaining({
        callback: 'exploding',
        error: 'listener exploded',
      })
    );
  });

  it('a rejected callback promise is logged, never unhandled', async () => {
    deferToCommit(() => Promise.reject(new Error('async failure')), 'async');

    await vi.waitFor(() =>
      expect(logger.warn).toHaveBeenCalledWith(
        'After-commit callback failed',
        expect.objectContaining({ callback: 'async', error: 'async failure' })
      )
    );
  });
});
