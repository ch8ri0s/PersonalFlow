// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for RelationshipEventEmitter and CommonRelationshipHooks.
 *
 * The emitter is the fan-out point for every relationship mutation
 * (afterCreate / afterUpdate / afterDelete). Two behaviours are load-bearing:
 *   1. emitAsync must run ALL listeners and swallow individual failures — a
 *      throwing or rejecting hook must never abort the mutation or the sibling
 *      hooks (error isolation via Promise.allSettled).
 *   2. The exact payload shape ({ relation, userId, timestamp, oldRelation? })
 *      is what downstream reactors read; a dropped/renamed field is silent.
 * CommonRelationshipHooks build SQL against a duck-typed db; we assert on the
 * prepared SQL and bound parameters with a capturing fake.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  RelationshipEventEmitter,
  CommonRelationshipHooks,
  type RelationshipEventPayload,
} from '../../../../../src/services/kg/events/RelationshipEventEmitter';
import type { Relation } from '../../../../../src/services/kg/RelationshipService.types';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const sampleRelation: Relation = {
  id: 'rel-1',
  from_entity_id: 'contact-1',
  to_entity_id: 'company-1',
  relation_type: 'works_at',
  properties: { is_current: true },
  confidence: 1,
  is_current: true,
};

function payload(
  overrides: Partial<RelationshipEventPayload> = {}
): RelationshipEventPayload {
  return {
    relation: sampleRelation,
    userId: 'user-9',
    timestamp: new Date('2026-06-01T00:00:00.000Z'),
    ...overrides,
  };
}

describe('RelationshipEventEmitter.emitAsync', () => {
  it('invokes a subscribed handler once with the exact payload fields', async () => {
    const emitter = new RelationshipEventEmitter();
    const handler = vi.fn();
    emitter.on('afterCreate', handler);

    await emitter.emitAsync('afterCreate', payload());

    expect(handler).toHaveBeenCalledTimes(1);
    const received = handler.mock.calls[0][0] as RelationshipEventPayload;
    expect(received.relation).toBe(sampleRelation);
    expect(received.userId).toBe('user-9');
    expect(received.timestamp.toISOString()).toBe('2026-06-01T00:00:00.000Z');
  });

  it('awaits async handlers before resolving', async () => {
    const emitter = new RelationshipEventEmitter();
    const order: string[] = [];
    emitter.on('afterUpdate', async () => {
      await Promise.resolve();
      order.push('handler-done');
    });

    await emitter.emitAsync('afterUpdate', payload());
    order.push('emit-returned');

    expect(order).toEqual(['handler-done', 'emit-returned']);
  });

  it('does NOT invoke handlers registered for a different event', async () => {
    const emitter = new RelationshipEventEmitter();
    const afterDelete = vi.fn();
    emitter.on('afterDelete', afterDelete);

    await emitter.emitAsync('afterCreate', payload());

    expect(afterDelete).not.toHaveBeenCalled();
  });

  it('isolates a synchronous throw: sibling handlers still run', async () => {
    const emitter = new RelationshipEventEmitter();
    const failing = vi.fn(() => {
      throw new Error('sync-boom');
    });
    const succeeding = vi.fn();
    emitter.on('afterCreate', failing);
    emitter.on('afterCreate', succeeding);

    await expect(
      emitter.emitAsync('afterCreate', payload())
    ).resolves.toBeUndefined();
    expect(failing).toHaveBeenCalledTimes(1);
    expect(succeeding).toHaveBeenCalledTimes(1);
  });

  it('isolates an async rejection: sibling handlers still run and emit resolves', async () => {
    const emitter = new RelationshipEventEmitter();
    const rejecting = vi.fn(() => Promise.reject(new Error('async-boom')));
    const succeeding = vi.fn();
    emitter.on('afterCreate', rejecting);
    emitter.on('afterCreate', succeeding);

    await expect(
      emitter.emitAsync('afterCreate', payload())
    ).resolves.toBeUndefined();
    expect(rejecting).toHaveBeenCalledTimes(1);
    expect(succeeding).toHaveBeenCalledTimes(1);
  });

  it('carries oldRelation through for update/delete diffs', async () => {
    const emitter = new RelationshipEventEmitter();
    const handler = vi.fn();
    emitter.on('afterUpdate', handler);
    const oldRelation: Relation = {
      ...sampleRelation,
      properties: { is_current: false },
    };

    await emitter.emitAsync('afterUpdate', payload({ oldRelation }));

    expect(handler.mock.calls[0][0].oldRelation).toBe(oldRelation);
  });
});

describe('RelationshipEventEmitter subscription management', () => {
  it('once() is one-shot under emitAsync', async () => {
    const emitter = new RelationshipEventEmitter();
    const handler = vi.fn();
    emitter.once('afterCreate', handler);

    await emitter.emitAsync('afterCreate', payload());
    await emitter.emitAsync('afterCreate', payload());

    expect(handler).toHaveBeenCalledTimes(1);
    expect(emitter.getHandlerCount('afterCreate')).toBe(0);
  });

  it('once() handler still receives the exact payload on its single firing', async () => {
    const emitter = new RelationshipEventEmitter();
    const handler = vi.fn();
    emitter.once('afterCreate', handler);

    await emitter.emitAsync('afterCreate', payload());

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].relation).toBe(sampleRelation);
  });

  it('a once() listener does not suppress sibling on() listeners on the same event', async () => {
    const emitter = new RelationshipEventEmitter();
    const onceHandler = vi.fn();
    const onHandler = vi.fn();
    emitter.once('afterCreate', onceHandler);
    emitter.on('afterCreate', onHandler);

    await emitter.emitAsync('afterCreate', payload());
    await emitter.emitAsync('afterCreate', payload());

    expect(onceHandler).toHaveBeenCalledTimes(1);
    expect(onHandler).toHaveBeenCalledTimes(2);
  });

  it('off() unregisters a previously registered handler', async () => {
    const emitter = new RelationshipEventEmitter();
    const handler = vi.fn();
    emitter.on('afterDelete', handler);
    emitter.off('afterDelete', handler);

    await emitter.emitAsync('afterDelete', payload());

    expect(handler).not.toHaveBeenCalled();
  });

  it('getHandlerCount and getRegisteredEvents reflect current subscriptions', () => {
    const emitter = new RelationshipEventEmitter();
    emitter.on('afterCreate', () => {});
    emitter.on('afterCreate', () => {});
    emitter.on('afterDelete', () => {});

    expect(emitter.getHandlerCount('afterCreate')).toBe(2);
    expect(emitter.getHandlerCount('afterUpdate')).toBe(0);
    expect(emitter.getRegisteredEvents().sort()).toEqual([
      'afterCreate',
      'afterDelete',
    ]);
  });

  it('removeAllListeners clears every subscription for an event', async () => {
    const emitter = new RelationshipEventEmitter();
    const handler = vi.fn();
    emitter.on('afterCreate', handler);
    emitter.removeAllListeners('afterCreate');

    await emitter.emitAsync('afterCreate', payload());

    expect(handler).not.toHaveBeenCalled();
    expect(emitter.getHandlerCount('afterCreate')).toBe(0);
  });
});

// ── CommonRelationshipHooks ──────────────────────────────────────────────────

/** Records every prepare(sql) plus the run/get params for assertions. */
function makeCapturingDb(getResult: unknown = { count: 0 }) {
  const runs: Array<{ sql: string; params: unknown[] }> = [];
  const gets: Array<{ sql: string; params: unknown[] }> = [];
  const db = {
    runs,
    gets,
    prepare(sql: string) {
      return {
        run: (...params: unknown[]) => {
          runs.push({ sql, params });
          return { changes: 1 };
        },
        get: (...params: unknown[]) => {
          gets.push({ sql, params });
          return getResult;
        },
      };
    },
  };
  return db;
}

describe('CommonRelationshipHooks.updateEntityTimestamps', () => {
  it('bumps updated_at for BOTH endpoints of the relation', async () => {
    const db = makeCapturingDb();
    const hook = CommonRelationshipHooks.updateEntityTimestamps(db);

    await hook(payload());

    expect(db.runs).toHaveLength(1);
    expect(db.runs[0].sql).toContain('UPDATE entities');
    expect(db.runs[0].sql).toContain('SET updated_at = ?');
    // params: [now, from_entity_id, to_entity_id]
    expect(db.runs[0].params[1]).toBe('contact-1');
    expect(db.runs[0].params[2]).toBe('company-1');
  });
});

describe('CommonRelationshipHooks.logToObservations', () => {
  it('writes an observation for the from_entity with a system observer when no userId', async () => {
    const db = makeCapturingDb();
    const hook = CommonRelationshipHooks.logToObservations(db);

    await hook(payload({ userId: undefined }));

    expect(db.runs).toHaveLength(1);
    const { sql, params } = db.runs[0];
    expect(sql).toContain('INSERT INTO observations');
    // params order: id, entity_id, observed_at, observer_type, type, data, created_at
    expect(params[1]).toBe('contact-1');
    expect(params[3]).toBe('system');
    expect(params[4]).toBe('relationship_changed');
    const data = JSON.parse(params[5] as string);
    expect(data.relation_id).toBe('rel-1');
    expect(data.relation_type).toBe('works_at');
  });

  it('records a user observer and a property diff when oldRelation is present', async () => {
    const db = makeCapturingDb();
    const hook = CommonRelationshipHooks.logToObservations(db);
    const oldRelation: Relation = {
      ...sampleRelation,
      properties: { is_current: false },
    };

    await hook(payload({ oldRelation }));

    const { params } = db.runs[0];
    expect(params[3]).toBe('user');
    const data = JSON.parse(params[5] as string);
    expect(data.changes).toEqual({
      old_properties: { is_current: false },
      new_properties: { is_current: true },
    });
  });
});

describe('CommonRelationshipHooks.validateConsistency', () => {
  it('warns when a second current works_at already exists for the contact', async () => {
    const { logger } = await import('../../../../../src/utils/logger');
    const db = makeCapturingDb({ count: 1 });
    const hook = CommonRelationshipHooks.validateConsistency(db);

    await hook(payload());

    // Guard query excludes the row itself via id != ?
    expect(db.gets[0].sql).toContain("relation_type = 'works_at'");
    expect(db.gets[0].sql).toContain('id != ?');
    expect(db.gets[0].params).toEqual(['contact-1', 'rel-1']);
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('multiple current employments')
    );
  });

  it('does not query at all for a works_at whose properties.is_current is falsy', async () => {
    const db = makeCapturingDb({ count: 0 });
    const hook = CommonRelationshipHooks.validateConsistency(db);

    await hook(
      payload({
        relation: { ...sampleRelation, properties: { is_current: false } },
      })
    );

    expect(db.gets).toHaveLength(0);
  });
});

describe('CommonRelationshipHooks.cleanupOrphanedEntities', () => {
  it('logs an orphan when the to_entity is a contact-method type with no remaining relations', async () => {
    const { logger } = await import('../../../../../src/utils/logger');
    // First get() → relation count (0 remaining); the hook then queries entity type.
    const db = {
      calls: 0,
      prepare(sql: string) {
        return {
          get: () => {
            db.calls += 1;
            return sql.includes('COUNT(*)') ? { count: 0 } : { type: 'Email' };
          },
        };
      },
    };
    const hook = CommonRelationshipHooks.cleanupOrphanedEntities(
      db as unknown as never
    );

    await hook(payload());

    expect(logger.info).toHaveBeenCalledWith(
      expect.stringContaining('Orphaned Email detected')
    );
  });

  it('stays silent when the to_entity still has relations', async () => {
    const { logger } = await import('../../../../../src/utils/logger');
    vi.mocked(logger.info).mockClear();
    const db = makeCapturingDb({ count: 2 });
    const hook = CommonRelationshipHooks.cleanupOrphanedEntities(db);

    await hook(payload());

    expect(logger.info).not.toHaveBeenCalled();
  });
});
