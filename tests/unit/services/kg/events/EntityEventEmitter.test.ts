// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { EntityEventEmitter } from '../../../../../src/services/kg/events/EntityEventEmitter';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';

const sampleEntity: Entity = {
  id: 'ent-1',
  type: 'Contact',
  name: 'Jane Doe',
  properties: {},
  is_current: 1 as any,
  created_at: '2026-05-07T00:00:00Z',
  updated_at: '2026-05-07T00:00:00Z',
};

describe('EntityEventEmitter', () => {
  it('invokes a subscribed handler when matching event is emitted', async () => {
    const emitter = new EntityEventEmitter();
    const handler = vi.fn();
    emitter.on('created', handler);

    await emitter.emitAsync('created', {
      entity: sampleEntity,
      timestamp: new Date(),
    });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].entity).toEqual(sampleEntity);
  });

  it('invokes multiple handlers for the same event', async () => {
    const emitter = new EntityEventEmitter();
    const a = vi.fn();
    const b = vi.fn();
    emitter.on('created', a);
    emitter.on('created', b);

    await emitter.emitAsync('created', {
      entity: sampleEntity,
      timestamp: new Date(),
    });

    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('does NOT invoke handlers for non-matching events', async () => {
    const emitter = new EntityEventEmitter();
    const handler = vi.fn();
    emitter.on('updated', handler);

    await emitter.emitAsync('created', {
      entity: sampleEntity,
      timestamp: new Date(),
    });

    expect(handler).not.toHaveBeenCalled();
  });

  it('isolates handler errors: one throwing handler does NOT prevent another from running (AC: handler isolation)', async () => {
    const emitter = new EntityEventEmitter();
    const failing = vi.fn(() => {
      throw new Error('boom');
    });
    const succeeding = vi.fn();
    emitter.on('created', failing);
    emitter.on('created', succeeding);

    await emitter.emitAsync('created', {
      entity: sampleEntity,
      timestamp: new Date(),
    });

    expect(failing).toHaveBeenCalledTimes(1);
    expect(succeeding).toHaveBeenCalledTimes(1);
  });

  it('isolates async handler rejections: a rejected promise does NOT prevent another handler from running', async () => {
    const emitter = new EntityEventEmitter();
    const rejecting = vi.fn(() => Promise.reject(new Error('async-boom')));
    const succeeding = vi.fn();
    emitter.on('created', rejecting);
    emitter.on('created', succeeding);

    await emitter.emitAsync('created', {
      entity: sampleEntity,
      timestamp: new Date(),
    });

    expect(rejecting).toHaveBeenCalledTimes(1);
    expect(succeeding).toHaveBeenCalledTimes(1);
  });

  it('off() unregisters a previously registered handler', async () => {
    const emitter = new EntityEventEmitter();
    const handler = vi.fn();
    emitter.on('created', handler);
    emitter.off('created', handler);

    await emitter.emitAsync('created', {
      entity: sampleEntity,
      timestamp: new Date(),
    });

    expect(handler).not.toHaveBeenCalled();
  });

  it('passes oldEntity through on updated events', async () => {
    const emitter = new EntityEventEmitter();
    const handler = vi.fn();
    emitter.on('updated', handler);

    const oldEntity = { ...sampleEntity, name: 'Jane Old' };
    await emitter.emitAsync('updated', {
      entity: sampleEntity,
      oldEntity,
      timestamp: new Date(),
    });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler.mock.calls[0][0].oldEntity).toEqual(oldEntity);
  });

  it('getRegisteredEvents returns event names with subscribers', () => {
    const emitter = new EntityEventEmitter();
    emitter.on('created', () => {});
    emitter.on('deleted', () => {});

    const events = emitter.getRegisteredEvents().sort();

    expect(events).toEqual(['created', 'deleted']);
  });

  it('getHandlerCount returns the count of handlers for a specific event', () => {
    const emitter = new EntityEventEmitter();
    emitter.on('created', () => {});
    emitter.on('created', () => {});

    expect(emitter.getHandlerCount('created')).toBe(2);
    expect(emitter.getHandlerCount('updated')).toBe(0);
  });
});
