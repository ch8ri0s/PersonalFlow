// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Story 80.1 (AD-28) — the Electron adapter of `GraphChangePort`.
 *
 * It turns `{ entity_type, operation, entity_ids }` into `kg:change`
 * broadcasts (lowercase `entityType`) and coalesces per tick: one broadcast
 * per `(entity_type, operation)` with the ids merged.
 */
import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../src/electron/windowManager', () => ({
  getMainWindow: vi.fn().mockReturnValue(null),
}));
vi.mock('../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  createAppGraphChangePort,
  createElectronGraphChangePort,
} from '../../../../src/electron/graphChange/ElectronGraphChangePort';
import { broadcastKgChange } from '../../../../src/electron/handlers/utils/kgChangeBroadcast';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';

/** A scheduler the test drains by hand, standing in for "end of tick". */
function manualScheduler() {
  const queue: Array<() => void> = [];
  return {
    schedule: (fn: () => void) => {
      queue.push(fn);
    },
    pending: () => queue.length,
    drain: () => {
      while (queue.length > 0) queue.shift()!();
    },
  };
}

describe('createElectronGraphChangePort (Story 80.1)', () => {
  it('AC-001: broadcasts kg:change through broadcastKgChange with a lowercase entityType', () => {
    const broadcast = vi.fn();
    const tick = manualScheduler();
    const port = createElectronGraphChangePort({
      broadcast,
      schedule: tick.schedule,
    });

    port.emit({
      entity_type: 'Contact',
      operation: 'updated',
      entity_ids: ['c-1'],
    });
    expect(broadcast).not.toHaveBeenCalled();
    tick.drain();

    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast).toHaveBeenCalledWith({
      entityType: 'contact',
      operation: 'updated',
      entityId: 'c-1',
      entityIds: ['c-1'],
    });
  });

  it('AC-001: defaults to the shared broadcastKgChange helper', () => {
    // Identity check on the default wiring, without a real window.
    expect(createElectronGraphChangePort.defaultBroadcast).toBe(
      broadcastKgChange
    );
  });

  it('AC-008: 500 emissions of one (entity_type, operation) in a tick produce one broadcast with merged ids', () => {
    const broadcast = vi.fn();
    const tick = manualScheduler();
    const port = createElectronGraphChangePort({
      broadcast,
      schedule: tick.schedule,
    });

    const ids = Array.from({ length: 500 }, (_, i) => `c-${i}`);
    for (const id of ids) {
      port.emit({
        entity_type: 'contact',
        operation: 'created',
        entity_ids: [id],
      });
    }
    // Duplicates merge too.
    port.emit({
      entity_type: 'CONTACT',
      operation: 'created',
      entity_ids: ['c-0'],
    });

    expect(tick.pending()).toBe(1);
    tick.drain();

    expect(broadcast).toHaveBeenCalledTimes(1);
    const payload = broadcast.mock.calls[0]![0];
    expect(payload.entityType).toBe('contact');
    expect(payload.operation).toBe('created');
    expect(payload.entityId).toBe('c-0');
    expect(payload.entityIds).toEqual(ids);
  });

  it('AC-008: different (entity_type, operation) keys broadcast separately; a new tick starts a new batch', () => {
    const broadcast = vi.fn();
    const tick = manualScheduler();
    const port = createElectronGraphChangePort({
      broadcast,
      schedule: tick.schedule,
    });

    port.emit({
      entity_type: 'contact',
      operation: 'created',
      entity_ids: ['c-1'],
    });
    port.emit({
      entity_type: 'contact',
      operation: 'deleted',
      entity_ids: ['c-2'],
    });
    port.emit({
      entity_type: 'suggestion',
      operation: 'created',
      entity_ids: ['s-1'],
    });
    tick.drain();
    expect(broadcast).toHaveBeenCalledTimes(3);

    port.emit({
      entity_type: 'contact',
      operation: 'created',
      entity_ids: ['c-3'],
    });
    tick.drain();
    expect(broadcast).toHaveBeenCalledTimes(4);
    expect(broadcast.mock.calls[3]![0].entityIds).toEqual(['c-3']);
  });

  it('a change with no ids still broadcasts, with an empty entityId', () => {
    const broadcast = vi.fn();
    const tick = manualScheduler();
    const port = createElectronGraphChangePort({
      broadcast,
      schedule: tick.schedule,
    });

    port.emit({ entity_type: 'tag', operation: 'updated', entity_ids: [] });
    tick.drain();

    expect(broadcast).toHaveBeenCalledWith({
      entityType: 'tag',
      operation: 'updated',
      entityId: '',
      entityIds: [],
    });
  });

  it('one failing broadcast does not stop the others in the same tick', () => {
    const broadcast = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error('window gone');
      })
      .mockImplementation(() => undefined);
    const tick = manualScheduler();
    const port = createElectronGraphChangePort({
      broadcast,
      schedule: tick.schedule,
    });

    port.emit({
      entity_type: 'contact',
      operation: 'created',
      entity_ids: ['c-1'],
    });
    port.emit({
      entity_type: 'company',
      operation: 'created',
      entity_ids: ['co-1'],
    });
    expect(() => tick.drain()).not.toThrow();
    expect(broadcast).toHaveBeenCalledTimes(2);
  });

  it('AC-007: by default an emission outside a scope reaches the renderer on the same event-loop turn', async () => {
    const broadcast = vi.fn();
    const port = createElectronGraphChangePort({ broadcast });

    port.emit({
      entity_type: 'contact',
      operation: 'updated',
      entity_ids: ['c-1'],
    });
    await Promise.resolve();
    expect(broadcast).not.toHaveBeenCalled();
    await new Promise((resolve) => setImmediate(resolve));
    expect(broadcast).toHaveBeenCalledTimes(1);
  });
});

describe('createAppGraphChangePort (composition-root wiring)', () => {
  it('AC-003/AC-010: wraps the Electron adapter with after-commit delivery', async () => {
    const broadcast = vi.fn();
    const tick = manualScheduler();
    const port = createAppGraphChangePort({
      broadcast,
      schedule: tick.schedule,
    });
    const db = {
      beginTransaction: vi.fn(),
      commit: vi.fn(),
      rollback: vi.fn(),
    };
    const tm = new TransactionManager(db as never);

    await tm.withTransaction(async () => {
      port.emit({
        entity_type: 'contact',
        operation: 'updated',
        entity_ids: ['c-1'],
      });
      tick.drain();
      expect(broadcast).not.toHaveBeenCalled();
    });
    tick.drain();

    expect(broadcast).toHaveBeenCalledTimes(1);
    expect(broadcast.mock.calls[0]![0].entityId).toBe('c-1');
  });
});
