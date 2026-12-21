// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Story 80.1 (AD-28) — after-commit delivery of graph changes.
 *
 * Services emit through an injected `GraphChangePort`. The composition root
 * wraps the outward port with `withAfterCommitDelivery`, so an emission made
 * inside a `TransactionManager` scope is buffered and delivered only after
 * the outermost COMMIT, and dropped on ROLLBACK. Fact ids refer to
 * docs/05-implementation/2026-10-18-graph-change-port/facts.yaml.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { TransactionManager } from '../../../../../src/services/kg/TransactionManager';
import {
  createRecordingGraphChangePort,
  NOOP_GRAPH_CHANGE_PORT,
  withAfterCommitDelivery,
  type GraphChange,
} from '../../../../../src/services/kg/graphChange';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

/** Minimal IDatabaseAccess double: tracks BEGIN / COMMIT / ROLLBACK order. */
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

const contactUpdated = (id: string): GraphChange => ({
  entity_type: 'contact',
  operation: 'updated',
  entity_ids: [id],
});

describe('withAfterCommitDelivery + TransactionManager (Story 80.1)', () => {
  let db: ReturnType<typeof createDbDouble>;
  let tm: TransactionManager;
  let recording: ReturnType<typeof createRecordingGraphChangePort>;
  let port: ReturnType<typeof withAfterCommitDelivery>;

  beforeEach(() => {
    db = createDbDouble();
    tm = new TransactionManager(db as never);
    recording = createRecordingGraphChangePort();
    port = withAfterCommitDelivery(recording);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('AC-009: the recording port records exactly what was emitted, in order', () => {
    recording.emit(contactUpdated('c-1'));
    recording.emit({
      entity_type: 'relation',
      operation: 'created',
      entity_ids: ['r-1'],
    });

    expect(recording.changes).toEqual([
      contactUpdated('c-1'),
      { entity_type: 'relation', operation: 'created', entity_ids: ['r-1'] },
    ]);
    recording.clear();
    expect(recording.changes).toEqual([]);
  });

  it('AC-009: the no-op port accepts emissions and does nothing', () => {
    expect(() =>
      NOOP_GRAPH_CHANGE_PORT.emit(contactUpdated('c-1'))
    ).not.toThrow();
  });

  it('AC-007: an emission outside any transaction scope is delivered synchronously', () => {
    port.emit(contactUpdated('c-1'));
    expect(recording.changes).toEqual([contactUpdated('c-1')]);
  });

  it('AC-003: an emission inside withTransaction is delivered only after COMMIT', async () => {
    let seenInside: GraphChange[] | undefined;
    const result = await tm.withTransaction(async () => {
      port.emit(contactUpdated('c-1'));
      seenInside = [...recording.changes];
      return 'ok';
    });

    expect(result).toBe('ok');
    expect(seenInside).toEqual([]);
    expect(db.log).toEqual(['BEGIN', 'COMMIT']);
    expect(recording.changes).toEqual([contactUpdated('c-1')]);
  });

  it('AC-004: an emission inside a scope that rolls back is never delivered', async () => {
    await expect(
      tm.withTransaction(async () => {
        port.emit(contactUpdated('c-1'));
        throw new Error('constraint failed');
      })
    ).rejects.toThrow('constraint failed');

    expect(db.log).toEqual(['BEGIN', 'ROLLBACK']);
    expect(recording.changes).toEqual([]);
  });

  it('AC-006: the scope holds across awaits, including timer-backed ones', async () => {
    await tm.withTransaction(async () => {
      await Promise.resolve();
      await new Promise((resolve) => setTimeout(resolve, 1));
      port.emit(contactUpdated('c-1'));
      await new Promise((resolve) => setImmediate(resolve));
      port.emit(contactUpdated('c-2'));
      expect(recording.changes).toEqual([]);
    });

    expect(recording.changes).toEqual([
      contactUpdated('c-1'),
      contactUpdated('c-2'),
    ]);
  });

  it('AC-005: a committed inner scope is delivered only when the outermost scope commits', async () => {
    let afterInner: GraphChange[] | undefined;
    await tm.withTransaction(async () => {
      port.emit(contactUpdated('outer-1'));
      await tm.withTransaction(async () => {
        port.emit(contactUpdated('inner-1'));
      });
      afterInner = [...recording.changes];
    });

    expect(afterInner).toEqual([]);
    expect(recording.changes).toEqual([
      contactUpdated('outer-1'),
      contactUpdated('inner-1'),
    ]);
  });

  it('AC-005: an inner rollback drops only the inner emissions', async () => {
    await tm.withTransaction(async () => {
      port.emit(contactUpdated('outer-1'));
      await expect(
        tm.withTransaction(async () => {
          port.emit(contactUpdated('inner-1'));
          throw new Error('inner failed');
        })
      ).rejects.toThrow('inner failed');
      port.emit(contactUpdated('outer-2'));
    });

    expect(recording.changes).toEqual([
      contactUpdated('outer-1'),
      contactUpdated('outer-2'),
    ]);
  });

  it('AC-005: an outer rollback drops the emissions of an inner scope that committed', async () => {
    await expect(
      tm.withTransaction(async () => {
        await tm.withTransaction(async () => {
          port.emit(contactUpdated('inner-1'));
        });
        throw new Error('outer failed');
      })
    ).rejects.toThrow('outer failed');

    expect(recording.changes).toEqual([]);
  });

  it('AC-014: a retried attempt does not deliver emissions of the attempt that rolled back', async () => {
    vi.useFakeTimers();
    let attempt = 0;
    const run = tm.withTransaction(async () => {
      attempt += 1;
      port.emit(contactUpdated(`attempt-${attempt}`));
      if (attempt === 1) {
        throw { code: 'SQLITE_BUSY', message: 'database is locked' };
      }
      return attempt;
    });
    await vi.runAllTimersAsync();

    await expect(run).resolves.toBe(2);
    expect(recording.changes).toEqual([contactUpdated('attempt-2')]);
  });

  it('AC-014: a failed COMMIT discards that attempt before retrying', async () => {
    vi.useFakeTimers();
    db.commit.mockImplementationOnce(() => {
      db.log.push('COMMIT');
      throw { code: 'SQLITE_BUSY', message: 'commit is busy' };
    });
    let attempt = 0;

    const run = tm.withTransaction(async () => {
      attempt += 1;
      port.emit(contactUpdated(`attempt-${attempt}`));
      return attempt;
    });
    await vi.runAllTimersAsync();

    await expect(run).resolves.toBe(2);
    expect(db.log).toEqual(['BEGIN', 'COMMIT', 'ROLLBACK', 'BEGIN', 'COMMIT']);
    expect(recording.changes).toEqual([contactUpdated('attempt-2')]);
  });

  it('AC-014: a failed synchronous COMMIT discards that attempt before retrying', () => {
    db.withTransaction.mockImplementationOnce(<T>(fn: () => T): T => {
      db.log.push('BEGIN');
      fn();
      db.log.push('COMMIT');
      db.log.push('ROLLBACK');
      throw { code: 'SQLITE_BUSY', message: 'commit is busy' };
    });
    let attempt = 0;

    const result = tm.withTransactionSync(() => {
      attempt += 1;
      port.emit(contactUpdated(`attempt-${attempt}`));
      return attempt;
    });

    expect(result).toBe(2);
    expect(db.log).toEqual(['BEGIN', 'COMMIT', 'ROLLBACK', 'BEGIN', 'COMMIT']);
    expect(recording.changes).toEqual([contactUpdated('attempt-2')]);
  });

  it('AC-003/AC-004: withTransactionSync delivers after commit and drops on rollback', () => {
    const value = tm.withTransactionSync(() => {
      port.emit(contactUpdated('sync-1'));
      expect(recording.changes).toEqual([]);
      return 7;
    });
    expect(value).toBe(7);
    expect(recording.changes).toEqual([contactUpdated('sync-1')]);

    recording.clear();
    expect(() =>
      tm.withTransactionSync(() => {
        port.emit(contactUpdated('sync-2'));
        throw new Error('sync failed');
      })
    ).toThrow('sync failed');
    expect(recording.changes).toEqual([]);
  });

  it('a port that throws during delivery does not fail the committed transaction', async () => {
    const throwing = withAfterCommitDelivery({
      emit: () => {
        throw new Error('renderer gone');
      },
    });

    await expect(
      tm.withTransaction(async () => {
        throwing.emit(contactUpdated('c-1'));
        return 'committed';
      })
    ).resolves.toBe('committed');
    expect(() => throwing.emit(contactUpdated('c-2'))).not.toThrow();
  });

  it('two wrapped ports share one scope and each receives only its own emissions', async () => {
    const other = createRecordingGraphChangePort();
    const otherPort = withAfterCommitDelivery(other);

    await tm.withTransaction(async () => {
      port.emit(contactUpdated('a'));
      otherPort.emit(contactUpdated('b'));
    });

    expect(recording.changes).toEqual([contactUpdated('a')]);
    expect(other.changes).toEqual([contactUpdated('b')]);
  });
});
