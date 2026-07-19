// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 53.7 (AC1) -- AppleWriteBackTap projects a post-commit KG contact edit
 * onto the Apple connector's local side.
 *
 * Proves: apple-linked update -> per-field payload projection + engine trigger;
 * unlinked contact -> no-op (never fabricates a record); unmapped-field edit ->
 * no write (no spurious upload); delete -> tombstone. Native-module-free.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  AppleWriteBackTap,
  projectMappedFields,
} from '../../../../../src/plugins/apple-contacts/sync/AppleWriteBackTap';
import type { ContactSourceRecord } from '../../../../../src/repositories/ContactSourceRecordRepository';
import type { PluginEntityChange } from '../../../../../src/plugins/core/types';
import type { Entity } from '../../../../../src/types/kg/entity.types';

function appleRecord(
  over: Partial<ContactSourceRecord> = {}
): ContactSourceRecord {
  return {
    id: 'sr-1',
    entityId: 'e1',
    connector: 'apple',
    remoteId: 'apple-ident-1',
    payload: {
      ident: 'apple-ident-1',
      container_id: 'container-1',
      first_name: 'Ann',
      last_name: 'Lee',
      organization: 'Acme',
      note: null,
      methods: [{ method_type: 'email', value: 'ann@acme.test' }],
      addresses: [],
    },
    provenance: { source: 'apple', method: 'sync-engine' },
    observedAt: 1,
    ...over,
  } as ContactSourceRecord;
}

function entity(properties: Record<string, unknown>): Entity {
  return {
    id: 'e1',
    type: 'Contact',
    name: 'Ann Lee',
    properties,
    confidence: 1,
    is_current: 1,
  } as Entity;
}

function change(over: Partial<PluginEntityChange>): PluginEntityChange {
  return {
    operation: 'updated',
    entityId: 'e1',
    entityType: 'Contact',
    entity: entity({ first_name: 'Ann', last_name: 'Lee', company: 'Acme' }),
    ...over,
  };
}

function makeDeps(records: ContactSourceRecord[]) {
  const localStore = {
    write: vi.fn().mockResolvedValue(undefined),
    tombstone: vi.fn().mockResolvedValue(undefined),
  };
  const triggerSync = vi.fn();
  const sourceRecordRepo = { getByEntity: vi.fn().mockReturnValue(records) };
  const tap = new AppleWriteBackTap({
    sourceRecordRepo,
    localStore,
    triggerSync,
  });
  return { tap, localStore, triggerSync, sourceRecordRepo };
}

describe('AppleWriteBackTap.handleChange', () => {
  it('writes the projected payload and triggers a sync when a mapped field changed', async () => {
    const { tap, localStore, triggerSync } = makeDeps([appleRecord()]);

    await tap.handleChange(
      change({
        entity: entity({
          first_name: 'Anna',
          last_name: 'Lee',
          company: 'Acme',
        }),
      })
    );

    expect(localStore.write).toHaveBeenCalledTimes(1);
    const written = localStore.write.mock.calls[0][0];
    expect(written.ident).toBe('apple-ident-1');
    // Only the changed mapped field moved; unmanaged fields preserved intact.
    expect(written.payload).toMatchObject({
      ident: 'apple-ident-1',
      container_id: 'container-1',
      first_name: 'Anna',
      last_name: 'Lee',
      organization: 'Acme',
      methods: [{ method_type: 'email', value: 'ann@acme.test' }],
    });
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('maps KG company -> organization and bio -> note', async () => {
    const { tap, localStore } = makeDeps([appleRecord()]);

    await tap.handleChange(
      change({
        entity: entity({
          first_name: 'Ann',
          last_name: 'Lee',
          company: 'Globex',
          bio: 'VIP',
        }),
      })
    );

    const written = localStore.write.mock.calls[0][0];
    expect(written.payload.organization).toBe('Globex');
    expect(written.payload.note).toBe('VIP');
  });

  it('is a NO-OP for an unlinked contact (no apple source record)', async () => {
    const { tap, localStore, triggerSync } = makeDeps([]);

    await tap.handleChange(change({}));

    expect(localStore.write).not.toHaveBeenCalled();
    expect(localStore.tombstone).not.toHaveBeenCalled();
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it('is a NO-OP when the linked apple record is tombstoned', async () => {
    const tombstoned = appleRecord({
      provenance: {
        source: 'apple',
        method: 'sync-engine-tombstone',
        deleted: true,
      },
    });
    const { tap, localStore } = makeDeps([tombstoned]);

    await tap.handleChange(change({}));

    expect(localStore.write).not.toHaveBeenCalled();
  });

  it('does NOT write when no mapped field changed (unmapped-field edit)', async () => {
    const { tap, localStore, triggerSync } = makeDeps([appleRecord()]);

    // Same mapped values as the stored payload; only an unmapped field differs.
    await tap.handleChange(
      change({
        entity: entity({
          first_name: 'Ann',
          last_name: 'Lee',
          company: 'Acme',
          linkedin_url: 'https://linkedin.test/ann', // unmapped
        }),
      })
    );

    expect(localStore.write).not.toHaveBeenCalled();
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it('tombstones on delete and triggers a sync', async () => {
    const { tap, localStore, triggerSync } = makeDeps([appleRecord()]);

    await tap.handleChange(change({ operation: 'deleted', entity: undefined }));

    expect(localStore.tombstone).toHaveBeenCalledWith('apple-ident-1');
    expect(localStore.write).not.toHaveBeenCalled();
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('onEntityChange never throws even when the local store rejects', async () => {
    const { tap, localStore } = makeDeps([appleRecord()]);
    localStore.write.mockRejectedValue(new Error('db locked'));

    // Fire-and-forget subscriber must swallow the error.
    expect(() =>
      tap.onEntityChange(
        change({
          entity: entity({
            first_name: 'Zed',
            last_name: 'Lee',
            company: 'Acme',
          }),
        })
      )
    ).not.toThrow();
  });
});

describe('projectMappedFields (per-field, never spread-merge)', () => {
  it('returns null when nothing mapped changed', () => {
    const existing = {
      ident: 'i1',
      first_name: 'Ann',
      last_name: 'Lee',
      organization: 'Acme',
    };
    const result = projectMappedFields(existing, 'i1', {
      first_name: 'Ann',
      last_name: 'Lee',
      company: 'Acme',
    });
    expect(result).toBeNull();
  });

  it('clears a mapped field on the Apple side when KG explicitly emptied it', () => {
    const existing = { ident: 'i1', first_name: 'Ann', organization: 'Acme' };
    const result = projectMappedFields(existing, 'i1', {
      first_name: 'Ann',
      company: '',
    });
    expect(result).not.toBeNull();
    expect(result!.organization).toBeNull();
  });

  it('preserves unmanaged fields and pins the ident when projecting onto a null base', () => {
    const result = projectMappedFields(null, 'i9', { first_name: 'New' });
    expect(result).toMatchObject({ ident: 'i9', first_name: 'New' });
  });
});
