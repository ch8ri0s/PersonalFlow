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
  projectContactMethodsUnion,
  type AppleWriteBackTapHydration,
} from '../../../../../src/plugins/apple-contacts/sync/AppleWriteBackTap';
import type { ContactSourceRecord } from '../../../../../src/repositories/ContactSourceRecordRepository';
import type { PluginEntityChange } from '../../../../../src/plugins/core/types';
import type { Entity } from '../../../../../src/types/kg/entity.types';
import type { RawRecord } from '../../../../../src/services/kg/sync/SyncConnector.types';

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

function makeDeps(
  records: ContactSourceRecord[],
  contactHydration?: AppleWriteBackTapHydration | null
) {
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
    contactHydration,
  });
  return { tap, localStore, triggerSync, sourceRecordRepo };
}

/** Fake hydration port that resolves to a hydrated contact carrying the given
 * `emails`/`phones` under `properties`. */
function hydrationReturning(
  properties: Record<string, unknown>
): AppleWriteBackTapHydration {
  return {
    hydrateContact: vi
      .fn()
      .mockResolvedValue({ success: true, data: { id: 'e1', properties } }),
  } as unknown as AppleWriteBackTapHydration;
}

/** Fake hydration port that reports failure (port wired but hydration failed). */
function hydrationFailing(): AppleWriteBackTapHydration {
  return {
    hydrateContact: vi
      .fn()
      .mockResolvedValue({ success: false, error: 'boom' }),
  } as unknown as AppleWriteBackTapHydration;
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

describe('AppleWriteBackTap.handleChange — emails/phones union (F1/F2)', () => {
  // The default change() keeps scalars identical to the stored payload, so
  // any write these tests observe is driven SOLELY by the methods family.
  const noScalarChange = () =>
    change({
      entity: entity({ first_name: 'Ann', last_name: 'Lee', company: 'Acme' }),
    });

  it('unions a brand-new KG email into the payload methods and triggers a sync', async () => {
    const hydration = hydrationReturning({
      emails: [
        {
          id: 'em2',
          address: 'anna@personal.test',
          is_primary: false,
          type: 'home',
        },
      ],
      phones: [],
    });
    const { tap, localStore, triggerSync } = makeDeps(
      [appleRecord()],
      hydration
    );

    await tap.handleChange(noScalarChange());

    expect(localStore.write).toHaveBeenCalledTimes(1);
    const written = localStore.write.mock.calls[0][0];
    // Apple-only entry preserved byte-for-byte; KG email appended with its label.
    expect(written.payload.methods).toEqual([
      { method_type: 'email', value: 'ann@acme.test' },
      {
        method_type: 'email',
        subtype: 'home',
        value: 'anna@personal.test',
        is_primary: false,
      },
    ]);
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('does not re-add a KG email already present on the Apple side (case-insensitive match) → no write', async () => {
    const hydration = hydrationReturning({
      emails: [
        { id: 'em', address: 'ANN@ACME.test', is_primary: false, type: 'work' },
      ],
      phones: [],
    });
    const { tap, localStore, triggerSync } = makeDeps(
      [appleRecord()],
      hydration
    );

    await tap.handleChange(noScalarChange());

    expect(localStore.write).not.toHaveBeenCalled();
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it('empty hydration is a no-op: never clears the methods family (F2b)', async () => {
    const hydration = hydrationReturning({ emails: [], phones: [] });
    const { tap, localStore, triggerSync } = makeDeps(
      [appleRecord()],
      hydration
    );

    await tap.handleChange(noScalarChange());

    expect(localStore.write).not.toHaveBeenCalled();
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it('skips the methods family entirely when hydration fails, still projecting a scalar change', async () => {
    const hydration = hydrationFailing();
    const { tap, localStore } = makeDeps([appleRecord()], hydration);

    await tap.handleChange(
      change({
        entity: entity({
          first_name: 'Anna',
          last_name: 'Lee',
          company: 'Acme',
        }),
      })
    );

    const written = localStore.write.mock.calls[0][0];
    expect(written.payload.first_name).toBe('Anna'); // scalar projected
    // Methods left exactly as stored — never dirtied by a failed hydration.
    expect(written.payload.methods).toEqual([
      { method_type: 'email', value: 'ann@acme.test' },
    ]);
  });
});

describe('AppleWriteBackTap.handleChange — sentinel + null-base guards (F3)', () => {
  it('does not write when an empty KG field matches an empty stored field (no churn — F3a)', async () => {
    const rec = appleRecord({
      payload: {
        ident: 'apple-ident-1',
        container_id: 'container-1',
        first_name: 'Ann',
        last_name: 'Lee',
        organization: 'Acme',
        note: '', // stored empty string
        methods: [{ method_type: 'email', value: 'ann@acme.test' }],
        addresses: [],
      } as unknown as RawRecord,
    });
    const { tap, localStore, triggerSync } = makeDeps([rec]);

    await tap.handleChange(
      change({
        entity: entity({
          first_name: 'Ann',
          last_name: 'Lee',
          company: 'Acme',
          bio: '', // incoming empty — normalizes equal to stored '' (was a churn bug)
        }),
      })
    );

    expect(localStore.write).not.toHaveBeenCalled();
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it('skips the write when the stored Apple payload is null (never projects onto a near-empty base — F3b)', async () => {
    const rec = appleRecord({ payload: null as unknown as RawRecord });
    const { tap, localStore, triggerSync } = makeDeps([rec]);

    await tap.handleChange(
      change({
        entity: entity({
          first_name: 'Anna',
          last_name: 'Lee',
          company: 'Acme',
        }),
      })
    );

    expect(localStore.write).not.toHaveBeenCalled();
    expect(triggerSync).not.toHaveBeenCalled();
  });
});

describe('projectContactMethodsUnion (additive methods union)', () => {
  it('returns false and leaves methods untouched when hydrated is null', () => {
    const base = {
      ident: 'i1',
      methods: [{ method_type: 'email', value: 'a@x.test' }],
    } as unknown as RawRecord;

    expect(projectContactMethodsUnion(base, null)).toBe(false);
    expect(base.methods).toEqual([{ method_type: 'email', value: 'a@x.test' }]);
  });

  it('preserves non-email/phone families (address) untouched while unioning a new email', () => {
    const base = {
      ident: 'i1',
      methods: [
        { method_type: 'address', value: '123 Main St' },
        { method_type: 'email', value: 'a@x.test' },
      ],
    } as unknown as RawRecord;

    const changed = projectContactMethodsUnion(base, {
      emails: [
        { id: 'e', address: 'b@x.test', is_primary: false, type: 'home' },
      ],
      phones: [],
    } as any);

    expect(changed).toBe(true);
    expect(base.methods).toEqual([
      { method_type: 'address', value: '123 Main St' },
      { method_type: 'email', value: 'a@x.test' },
      {
        method_type: 'email',
        subtype: 'home',
        value: 'b@x.test',
        is_primary: false,
      },
    ]);
  });

  it('unions phones by digits-only key (cosmetic formatting is not a new number)', () => {
    const base = {
      ident: 'i1',
      methods: [
        {
          method_type: 'phone',
          subtype: 'Work Direct',
          value: '(555) 123-4567',
        },
      ],
    } as unknown as RawRecord;

    const changed = projectContactMethodsUnion(base, {
      emails: [],
      phones: [
        { id: 'p1', number: '5551234567', is_primary: false, type: 'mobile' }, // same digits
        { id: 'p2', number: '+15559876543', is_primary: false, type: 'main' }, // new
      ],
    } as any);

    expect(changed).toBe(true);
    expect(base.methods).toEqual([
      { method_type: 'phone', subtype: 'Work Direct', value: '(555) 123-4567' },
      {
        method_type: 'phone',
        subtype: 'main',
        value: '+15559876543',
        is_primary: false,
      },
    ]);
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

  it('does not dirty a field when a stored empty string and an incoming empty both normalize to absent (F3a)', () => {
    const existing = {
      ident: 'i1',
      first_name: 'Ann',
      note: '', // stored empty string
      organization: 'Acme',
    };
    // Old behavior: `note: ''` vs normalized `null` compared unequal → churn.
    const result = projectMappedFields(existing, 'i1', {
      first_name: 'Ann',
      bio: '',
      company: 'Acme',
    });
    expect(result).toBeNull();
  });
});
