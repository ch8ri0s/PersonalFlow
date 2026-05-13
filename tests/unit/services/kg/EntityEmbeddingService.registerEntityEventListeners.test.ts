// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 45.3 — proves registerEntityEventListeners destructures the
 * EntityEventPayload envelope correctly for both 'created' and 'updated'.
 *
 * Pre-fix bug: the 'created' handler was typed `(entity: Entity)` and
 * passed the whole envelope (including timestamp) to handleEntityCreated,
 * so handleEntityCreated received `{entity, timestamp}` and treated it as
 * an Entity — entity.id and entity.type were undefined, shouldGenerateEmbedding
 * returned false, and every contact create silently skipped embedding.
 *
 * The 'updated' handler had the right destructuring but with a hand-written
 * type that didn't include `timestamp`. The narrow EntityEventSubscriber
 * interface introduced in Story 45.3 forces the canonical EntityEventPayload
 * type so any future drift trips the compiler at the call site.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { EntityEmbeddingService } from '../../../../src/services/kg/EntityEmbeddingService';
import { EntityEventEmitter } from '../../../../src/services/kg/events/EntityEventEmitter';
import type { Entity } from '../../../../src/services/kg/EntityService.types';

describe('EntityEmbeddingService.registerEntityEventListeners', () => {
  let svc: EntityEmbeddingService;
  let emitter: EntityEventEmitter;
  let handleCreatedSpy: ReturnType<typeof vi.fn>;
  let handleUpdatedSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    emitter = new EntityEventEmitter();
    svc = new EntityEmbeddingService(undefined as any);
    handleCreatedSpy = vi.fn().mockResolvedValue(undefined);
    handleUpdatedSpy = vi.fn().mockResolvedValue(undefined);
    (
      svc as unknown as { handleEntityCreated: typeof handleCreatedSpy }
    ).handleEntityCreated = handleCreatedSpy;
    (
      svc as unknown as { handleEntityUpdated: typeof handleUpdatedSpy }
    ).handleEntityUpdated = handleUpdatedSpy;
    svc.registerEntityEventListeners({
      onEntityEvent: emitter.on.bind(emitter),
    });
  });

  it('passes the unwrapped Entity to handleEntityCreated when emitter sends EntityEventPayload', async () => {
    const entity = { id: 'ent-1', type: 'Contact', name: 'Alice' } as Entity;

    await emitter.emitAsync('created', { entity, timestamp: new Date() });

    expect(handleCreatedSpy).toHaveBeenCalledOnce();
    expect(handleCreatedSpy).toHaveBeenCalledWith(entity);
    // Defense in depth — pre-fix bug path would have called it with the envelope
    // (an object whose `id` property is undefined). Asserting on `id` directly
    // catches any future regression where the wrapper destructures wrong again.
    const received = handleCreatedSpy.mock.calls[0][0] as Entity;
    expect(received.id).toBe('ent-1');
    expect(received.type).toBe('Contact');
  });

  it('passes both entity and oldEntity to handleEntityUpdated', async () => {
    const entity = {
      id: 'ent-1',
      type: 'Contact',
      name: 'Alice (new)',
    } as Entity;
    const oldEntity = {
      id: 'ent-1',
      type: 'Contact',
      name: 'Alice (old)',
    } as Entity;

    await emitter.emitAsync('updated', {
      entity,
      oldEntity,
      timestamp: new Date(),
    });

    expect(handleUpdatedSpy).toHaveBeenCalledOnce();
    expect(handleUpdatedSpy).toHaveBeenCalledWith(entity, oldEntity);
  });

  it('skips handleEntityUpdated when oldEntity is missing on the payload', async () => {
    // Defensive guard: updateEntity always emits oldEntity in production, but
    // the listener should not crash if a hypothetical future emit omits it.
    const entity = { id: 'ent-1', type: 'Contact' } as Entity;

    await emitter.emitAsync('updated', { entity, timestamp: new Date() });

    expect(handleUpdatedSpy).not.toHaveBeenCalled();
  });

  it('logs and swallows errors from handleEntityCreated to keep the emitter loop alive', async () => {
    handleCreatedSpy.mockRejectedValueOnce(new Error('boom'));
    const entity = { id: 'ent-2', type: 'Contact' } as Entity;

    await expect(
      emitter.emitAsync('created', { entity, timestamp: new Date() })
    ).resolves.toBeUndefined();
  });
});
