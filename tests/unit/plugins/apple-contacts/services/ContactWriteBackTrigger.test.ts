// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  registerContactWriteBackTrigger,
  computeChangedFields,
  type ContactWriteBackTriggerDeps,
} from '../../../../../src/plugins/apple-contacts/services/ContactWriteBackTrigger';
import { EntityEventEmitter } from '../../../../../src/services/kg/events/EntityEventEmitter';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

function makeContact(
  properties: Record<string, unknown>,
  id = 'contact-1'
): Entity {
  return { id, type: 'Contact', name: 'Test', properties } as Entity;
}

describe('computeChangedFields', () => {
  it('returns no changes when FIELD_MAP fields are identical', () => {
    const changes = computeChangedFields(
      { first_name: 'John', unrelated: 'x' },
      { first_name: 'John', unrelated: 'y' }
    );
    expect(changes).toEqual([]);
  });

  it('reports a changed FIELD_MAP field with old and new values', () => {
    const changes = computeChangedFields(
      { first_name: 'John' },
      { first_name: 'Jonathan' }
    );
    expect(changes).toEqual([
      { field: 'first_name', oldValue: 'John', newValue: 'Jonathan' },
    ]);
  });

  it('reports multiple changed fields', () => {
    const changes = computeChangedFields(
      { first_name: 'John', company: 'Acme' },
      { first_name: 'Jonathan', company: 'Acme Inc' }
    );
    expect(changes.map((c: { field: string }) => c.field).sort()).toEqual([
      'company',
      'first_name',
    ]);
  });

  it('treats undefined/null/missing as equivalent (no spurious change)', () => {
    const changes = computeChangedFields({ bio: undefined }, { bio: null });
    expect(changes).toEqual([]);
  });

  it('detects a change in an object-valued property instead of collapsing both sides to [object Object]', () => {
    const changes = computeChangedFields(
      { first_name: { nested: 'a' } },
      { first_name: { nested: 'b' } }
    );
    expect(changes).toEqual([
      {
        field: 'first_name',
        oldValue: JSON.stringify({ nested: 'a' }),
        newValue: JSON.stringify({ nested: 'b' }),
      },
    ]);
  });

  it('ignores fields outside FIELD_MAP', () => {
    const changes = computeChangedFields(
      { linkedin_url: 'old' },
      { linkedin_url: 'new' }
    );
    expect(changes).toEqual([]);
  });
});

describe('registerContactWriteBackTrigger', () => {
  let emitter: EntityEventEmitter;
  let deps: ContactWriteBackTriggerDeps;
  let enqueueSpy: ReturnType<typeof vi.fn>;
  let hasAppleSyncRecordSpy: ReturnType<typeof vi.fn>;
  let getSettingSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    emitter = new EntityEventEmitter();
    enqueueSpy = vi.fn().mockResolvedValue('entry-id');
    hasAppleSyncRecordSpy = vi.fn().mockResolvedValue(true);
    getSettingSpy = vi.fn().mockResolvedValue({ success: true, data: true });

    deps = {
      writeBackQueueService: {
        enqueue: enqueueSpy,
        hasAppleSyncRecord: hasAppleSyncRecordSpy,
      } as unknown as ContactWriteBackTriggerDeps['writeBackQueueService'],
      settingsService: { getSetting: getSettingSpy },
    };

    registerContactWriteBackTrigger(
      { onEntityEvent: emitter.on.bind(emitter) } as any,
      deps
    );
  });

  it('enqueues a write-back entry for each changed FIELD_MAP field', async () => {
    const oldEntity = makeContact({ first_name: 'John', last_name: 'Doe' });
    const entity = makeContact({ first_name: 'Jonathan', last_name: 'Doe' });

    await emitter.emitAsync('updated', {
      entity,
      oldEntity,
      timestamp: new Date(),
    });

    expect(enqueueSpy).toHaveBeenCalledOnce();
    expect(enqueueSpy).toHaveBeenCalledWith(
      'contact-1',
      'first_name',
      'John',
      'Jonathan'
    );
  });

  it('does not enqueue when the entity is not a Contact', async () => {
    const oldEntity = {
      id: 'org-1',
      type: 'Organization',
      properties: { first_name: 'a' },
    } as unknown as Entity;
    const entity = {
      id: 'org-1',
      type: 'Organization',
      properties: { first_name: 'b' },
    } as unknown as Entity;

    await emitter.emitAsync('updated', {
      entity,
      oldEntity,
      timestamp: new Date(),
    });

    expect(hasAppleSyncRecordSpy).not.toHaveBeenCalled();
    expect(enqueueSpy).not.toHaveBeenCalled();
  });

  it('does not enqueue when oldEntity is missing from the payload', async () => {
    const entity = makeContact({ first_name: 'Jonathan' });

    await emitter.emitAsync('updated', { entity, timestamp: new Date() });

    expect(enqueueSpy).not.toHaveBeenCalled();
  });

  it('does not enqueue when write-back is disabled', async () => {
    getSettingSpy.mockResolvedValue({ success: true, data: false });
    const oldEntity = makeContact({ first_name: 'John' });
    const entity = makeContact({ first_name: 'Jonathan' });

    await emitter.emitAsync('updated', {
      entity,
      oldEntity,
      timestamp: new Date(),
    });

    expect(hasAppleSyncRecordSpy).not.toHaveBeenCalled();
    expect(enqueueSpy).not.toHaveBeenCalled();
  });

  it('does not enqueue when the contact has no Apple sync record', async () => {
    hasAppleSyncRecordSpy.mockResolvedValue(false);
    const oldEntity = makeContact({ first_name: 'John' });
    const entity = makeContact({ first_name: 'Jonathan' });

    await emitter.emitAsync('updated', {
      entity,
      oldEntity,
      timestamp: new Date(),
    });

    expect(enqueueSpy).not.toHaveBeenCalled();
  });

  it('does not enqueue when no FIELD_MAP field actually changed', async () => {
    const oldEntity = makeContact({ first_name: 'John', unrelated: 'x' });
    const entity = makeContact({ first_name: 'John', unrelated: 'y' });

    await emitter.emitAsync('updated', {
      entity,
      oldEntity,
      timestamp: new Date(),
    });

    expect(enqueueSpy).not.toHaveBeenCalled();
  });

  it('logs and continues when one field enqueue fails, still enqueuing the rest', async () => {
    enqueueSpy
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce('entry-id');
    const oldEntity = makeContact({ first_name: 'John', last_name: 'Doe' });
    const entity = makeContact({
      first_name: 'Jonathan',
      last_name: 'Smith',
    });

    await expect(
      emitter.emitAsync('updated', {
        entity,
        oldEntity,
        timestamp: new Date(),
      })
    ).resolves.toBeUndefined();

    expect(enqueueSpy).toHaveBeenCalledTimes(2);
  });
});
