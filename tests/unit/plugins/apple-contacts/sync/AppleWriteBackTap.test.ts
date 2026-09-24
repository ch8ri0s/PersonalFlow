// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Story 53.7 (AC1) -- AppleWriteBackTap projects a post-commit KG contact edit
 * onto the Apple connector's local side.
 *
 * Proves: apple-linked update -> per-field payload projection + engine trigger;
 * unlinked contact -> no-op (never fabricates a record); unmapped-field edit ->
 * no write (no spurious upload); delete -> tombstone; restore/update of a
 * tombstoned row -> revive via write(). Native-module-free.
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
  contactHydration?: AppleWriteBackTapHydration | null,
  // Consent gate (ported from Side A). Default ENABLED so the behavioral suites
  // below exercise the projection path; the dedicated gate suite overrides this
  // to prove the disabled + fail-closed no-op. Same `getSetting` mechanism the
  // queue path, the `macContacts:*` handlers, and the auto-sync drain consult.
  writeBackEnabled: boolean | 'throw' = true
) {
  const localStore = {
    write: vi.fn().mockResolvedValue(undefined),
    tombstone: vi.fn().mockResolvedValue(undefined),
  };
  const triggerSync = vi.fn();
  const sourceRecordRepo = { getByEntity: vi.fn().mockReturnValue(records) };
  const getSetting = vi.fn(async (key: string) => {
    expect(key).toBe('macContacts.writeBackEnabled');
    if (writeBackEnabled === 'throw') throw new Error('settings unavailable');
    return { success: true, data: writeBackEnabled };
  });
  const settingsService = { getSetting };
  const tap = new AppleWriteBackTap({
    sourceRecordRepo,
    localStore,
    triggerSync,
    contactHydration,
    settingsService,
  });
  return { tap, localStore, triggerSync, sourceRecordRepo, getSetting };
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

/** Every `localStore.write` keyed by the ident it targeted. `getByEntity` has
 * no `ORDER BY`, so multi-ident assertions must bind a payload to its own
 * ident rather than to a call index — otherwise the test pins a row order
 * production does not guarantee. */
function writtenPayloadsByIdent(localStore: {
  write: ReturnType<typeof vi.fn>;
}): Map<string, RawRecord> {
  return new Map(
    localStore.write.mock.calls.map(
      (call: [{ ident: string; payload: RawRecord }]) => [
        call[0].ident,
        call[0].payload,
      ]
    )
  );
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

  it('revives a tombstoned apple record on restore/update so undo does not DELETE_REMOTE', async () => {
    const tombstoned = appleRecord({
      provenance: {
        source: 'apple',
        method: 'sync-engine-tombstone',
        deleted: true,
      },
    });
    const { tap, localStore, triggerSync } = makeDeps([tombstoned]);

    await tap.handleChange(change({}));

    expect(localStore.write).toHaveBeenCalledTimes(1);
    expect(localStore.write).toHaveBeenCalledWith({
      ident: 'apple-ident-1',
      payload: expect.objectContaining({
        ident: 'apple-ident-1',
        first_name: 'Ann',
        last_name: 'Lee',
      }),
    });
    expect(localStore.tombstone).not.toHaveBeenCalled();
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('revives a tombstone even when the restore event carries no properties', async () => {
    const tombstoned = appleRecord({
      provenance: {
        source: 'apple',
        method: 'sync-engine-tombstone',
        deleted: true,
      },
    });
    const { tap, localStore, triggerSync } = makeDeps([tombstoned]);

    await tap.handleChange(
      change({
        entity: { ...entity({}), properties: undefined } as Entity,
      })
    );

    expect(localStore.write).toHaveBeenCalledTimes(1);
    expect(localStore.write.mock.calls[0][0].payload).toMatchObject({
      ident: 'apple-ident-1',
      first_name: 'Ann',
    });
    expect(triggerSync).toHaveBeenCalledTimes(1);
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

  it('does not tombstone a delete after the apple row was reassigned off the loser', async () => {
    const { tap, localStore, triggerSync } = makeDeps([]);

    await tap.handleChange(change({ operation: 'deleted', entity: undefined }));

    expect(localStore.tombstone).not.toHaveBeenCalled();
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it('projects a mapped edit onto every live apple ident after a two-card merge', async () => {
    const second = appleRecord({
      id: 'sr-2',
      remoteId: 'apple-ident-2',
      payload: {
        ident: 'apple-ident-2',
        container_id: 'container-2',
        first_name: 'Ann',
        last_name: 'Lee',
        organization: 'Acme',
      },
    });
    const { tap, localStore, triggerSync } = makeDeps([appleRecord(), second]);

    await tap.handleChange(
      change({
        entity: entity({
          first_name: 'Anna',
          last_name: 'Lee',
          company: 'Acme',
        }),
      })
    );

    // `getByEntity` has no ORDER BY, so bind each payload to its OWN ident
    // rather than to a call index — the assertion must not encode a row
    // order the repository does not guarantee.
    const writesByIdent = writtenPayloadsByIdent(localStore);
    expect([...writesByIdent.keys()]).toEqual(
      expect.arrayContaining(['apple-ident-1', 'apple-ident-2'])
    );
    expect(writesByIdent.size).toBe(2);
    expect(writesByIdent.get('apple-ident-1')?.first_name).toBe('Anna');
    expect(writesByIdent.get('apple-ident-2')?.first_name).toBe('Anna');
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('tombstones every live apple ident after a two-card merge', async () => {
    const second = appleRecord({
      id: 'sr-2',
      remoteId: 'apple-ident-2',
      payload: {
        ident: 'apple-ident-2',
        container_id: 'container-2',
        first_name: 'Ann',
        last_name: 'Lee',
      },
    });
    const { tap, localStore, triggerSync } = makeDeps([appleRecord(), second]);

    await tap.handleChange(change({ operation: 'deleted', entity: undefined }));

    expect(localStore.tombstone).toHaveBeenCalledTimes(2);
    expect(localStore.tombstone).toHaveBeenCalledWith('apple-ident-1');
    expect(localStore.tombstone).toHaveBeenCalledWith('apple-ident-2');
    expect(localStore.write).not.toHaveBeenCalled();
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('revives every tombstoned apple ident on undo so no leftover DELETE_REMOTE remains', async () => {
    const tombstoneProvenance = {
      source: 'apple',
      method: 'sync-engine-tombstone',
      deleted: true,
    };
    const first = appleRecord({ provenance: tombstoneProvenance });
    const second = appleRecord({
      id: 'sr-2',
      remoteId: 'apple-ident-2',
      payload: {
        ident: 'apple-ident-2',
        container_id: 'container-2',
        first_name: 'Ann',
        last_name: 'Lee',
      },
      provenance: tombstoneProvenance,
    });
    const { tap, localStore, triggerSync } = makeDeps([first, second]);

    await tap.handleChange(change({}));

    const writtenIdents = [...writtenPayloadsByIdent(localStore).keys()];
    expect(writtenIdents).toEqual(
      expect.arrayContaining(['apple-ident-1', 'apple-ident-2'])
    );
    expect(writtenIdents).toHaveLength(2);
    expect(localStore.tombstone).not.toHaveBeenCalled();
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('revives a leftover tombstone even when another apple ident is still live', async () => {
    const leftover = appleRecord({
      id: 'sr-2',
      remoteId: 'apple-ident-2',
      payload: {
        ident: 'apple-ident-2',
        container_id: 'container-2',
        first_name: 'Ann',
        last_name: 'Lee',
        organization: 'Acme',
      },
      provenance: {
        source: 'apple',
        method: 'sync-engine-tombstone',
        deleted: true,
      },
    });
    const { tap, localStore, triggerSync } = makeDeps([
      appleRecord(),
      leftover,
    ]);

    // No mapped-field change on the live card — the leftover tombstone must
    // still be written so undo cannot leave a DELETE_REMOTE pending.
    await tap.handleChange(change({}));

    expect(localStore.write).toHaveBeenCalledTimes(1);
    expect(localStore.write).toHaveBeenCalledWith({
      ident: 'apple-ident-2',
      payload: expect.objectContaining({ ident: 'apple-ident-2' }),
    });
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('still tombstones and syncs the remaining idents when one tombstone rejects', async () => {
    const second = appleRecord({ id: 'sr-2', remoteId: 'apple-ident-2' });
    const { tap, localStore, triggerSync } = makeDeps([appleRecord(), second]);
    localStore.tombstone
      .mockRejectedValueOnce(new Error('db locked'))
      .mockResolvedValueOnce(undefined);

    await expect(
      tap.handleChange(change({ operation: 'deleted', entity: undefined }))
    ).rejects.toThrow(/1 of 2 apple ident\(s\) not tombstoned/);

    // The rejection must not abort the loop — a half-tombstoned survivor is
    // the split-state the multi-ident fix exists to prevent.
    expect(localStore.tombstone).toHaveBeenCalledTimes(2);
    expect(localStore.tombstone).toHaveBeenCalledWith('apple-ident-1');
    expect(localStore.tombstone).toHaveBeenCalledWith('apple-ident-2');
    // The ident that DID land still needs the engine run.
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('still revives and syncs the remaining idents when one write rejects', async () => {
    const tombstoneProvenance = {
      source: 'apple',
      method: 'sync-engine-tombstone',
      deleted: true,
    };
    const second = appleRecord({
      id: 'sr-2',
      remoteId: 'apple-ident-2',
      payload: { ident: 'apple-ident-2', first_name: 'Ann', last_name: 'Lee' },
      provenance: tombstoneProvenance,
    });
    const { tap, localStore, triggerSync } = makeDeps([
      appleRecord({ provenance: tombstoneProvenance }),
      second,
    ]);
    localStore.write
      .mockRejectedValueOnce(new Error('db locked'))
      .mockResolvedValueOnce(undefined);

    await expect(tap.handleChange(change({}))).rejects.toThrow(
      /1 of 2 apple ident\(s\) not written/
    );

    expect(localStore.write).toHaveBeenCalledTimes(2);
    // The revive that succeeded must not be stranded without an engine run.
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

describe('AppleWriteBackTap.handleChange — consent gate (ported from Side A)', () => {
  // Side A guarantee #1, ported into the engine tap: write-back only projects
  // KG edits onto Apple when `macContacts.writeBackEnabled` is on. The gate is
  // re-read PER edit (main-process), never cached at construction, and the tap
  // no-ops entirely when disabled — no local-store write, no tombstone, no
  // engine trigger.
  it('no-ops entirely on an update when the consent gate is disabled', async () => {
    const { tap, localStore, triggerSync, getSetting } = makeDeps(
      [appleRecord()],
      undefined,
      false // gate OFF
    );

    await tap.handleChange(
      change({
        entity: entity({
          first_name: 'Anna',
          last_name: 'Lee',
          company: 'Acme',
        }),
      })
    );

    expect(getSetting).toHaveBeenCalledWith('macContacts.writeBackEnabled');
    expect(localStore.write).not.toHaveBeenCalled();
    expect(localStore.tombstone).not.toHaveBeenCalled();
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it('no-ops on a delete when the consent gate is disabled (never tombstones)', async () => {
    const { tap, localStore, triggerSync } = makeDeps(
      [appleRecord()],
      undefined,
      false // gate OFF
    );

    await tap.handleChange(change({ operation: 'deleted', entity: undefined }));

    expect(localStore.tombstone).not.toHaveBeenCalled();
    expect(localStore.write).not.toHaveBeenCalled();
    expect(triggerSync).not.toHaveBeenCalled();
  });

  it('fail-closed: a settings read that throws is treated as disabled (no write)', async () => {
    const { tap, localStore, triggerSync } = makeDeps(
      [appleRecord()],
      undefined,
      'throw' // gate read throws
    );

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

  it('projects and triggers a sync when the consent gate is enabled', async () => {
    const { tap, localStore, triggerSync, getSetting } = makeDeps(
      [appleRecord()],
      undefined,
      true // gate ON
    );

    await tap.handleChange(
      change({
        entity: entity({
          first_name: 'Anna',
          last_name: 'Lee',
          company: 'Acme',
        }),
      })
    );

    expect(getSetting).toHaveBeenCalledWith('macContacts.writeBackEnabled');
    expect(localStore.write).toHaveBeenCalledTimes(1);
    expect(triggerSync).toHaveBeenCalledTimes(1);
  });

  it('no-ops when no settings port is wired at all (fail-closed default)', async () => {
    // Construct the tap directly WITHOUT a settingsService: an unwired gate is
    // treated as disabled, so the tap never writes without an affirmative
    // consent read.
    const localStore = {
      write: vi.fn().mockResolvedValue(undefined),
      tombstone: vi.fn().mockResolvedValue(undefined),
    };
    const triggerSync = vi.fn();
    const tap = new AppleWriteBackTap({
      sourceRecordRepo: {
        getByEntity: vi.fn().mockReturnValue([appleRecord()]),
      },
      localStore,
      triggerSync,
    });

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
