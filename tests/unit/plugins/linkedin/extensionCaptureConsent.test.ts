// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * `linkedin_extension_capture` Consent entity + gate tests.
 *
 * The load-bearing assertions here are the ANTI-PATTERN GUARDS: nothing in
 * this module may ever write `granted: true` except an explicit `grant()`.
 * A helper that lazily "initializes" consent on first use (because the
 * extension is installed, because a route was hit, because hydrate ran) is
 * exactly the fabricated audit trail this feature exists to prevent.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  EXTENSION_CAPTURE_CONSENT_TYPE,
  EXTENSION_CAPTURE_CONSENT_SCOPES,
  ExtensionCaptureConsentGate,
  getExtensionCaptureConsent,
  grantExtensionCaptureConsent,
  registerExtensionCaptureConsentHandlers,
  revokeExtensionCaptureConsent,
} from '../../../../src/plugins/linkedin/extensionCaptureConsent';
import type { EntityService } from '../../../../src/services/kg/EntityService.types';

/** In-memory Consent store — lets us prove the helpers only ever touch
 * `linkedin_extension_capture` rows, never another connector's. */
function createFakeEntityStore(
  seed: Array<{
    id: string;
    type: string;
    properties: Record<string, any>;
  }> = []
) {
  const entities = [...seed];
  let nextId = 1;

  const entityService = {
    createEntity: vi.fn(async (type: string, data: Record<string, any>) => {
      const entity = { id: `entity-${nextId++}`, type, properties: data };
      entities.push(entity);
      return { success: true, data: entity };
    }),
    updateEntity: vi.fn(async (id: string, updates: Record<string, any>) => {
      const entity = entities.find((e) => e.id === id);
      if (!entity) return { success: false, error: 'not found' };
      Object.assign(entity.properties, updates);
      return { success: true, data: entity };
    }),
    queryEntities: vi.fn(
      async (filter: { type: string; properties: Record<string, any> }) => {
        const matches = entities.filter((e) => {
          if (e.type !== filter.type) return false;
          return Object.entries(filter.properties).every(
            ([key, value]) => e.properties[key] === value
          );
        });
        return { success: true, data: { entities: matches } };
      }
    ),
    getEntity: vi.fn(),
  };

  return { entityService, entities };
}

const asEntityService = (fake: { entityService: unknown }) =>
  fake.entityService as unknown as EntityService;

/** A granted consent row for another connector — must never be touched. */
const dmaConsentRow = () => ({
  id: 'dma-consent',
  type: 'Consent',
  properties: {
    consent_type: 'linkedin_dma',
    granted: true,
    granted_at: new Date('2026-01-01T00:00:00Z'),
  },
});

const integrationConsentRow = () => ({
  id: 'integration-consent',
  type: 'Consent',
  properties: {
    consent_type: 'linkedin_integration',
    granted: true,
    granted_at: new Date('2026-01-01T00:00:00Z'),
  },
});

describe('getExtensionCaptureConsent', () => {
  it('returns null when no consent has ever been granted (seeded FALSE)', async () => {
    const fake = createFakeEntityStore();
    await expect(
      getExtensionCaptureConsent(asEntityService(fake))
    ).resolves.toBeNull();
  });

  it('does NOT write anything while reading an absent consent', async () => {
    const fake = createFakeEntityStore();
    await getExtensionCaptureConsent(asEntityService(fake));
    expect(fake.entityService.createEntity).not.toHaveBeenCalled();
    expect(fake.entityService.updateEntity).not.toHaveBeenCalled();
    expect(fake.entities).toHaveLength(0);
  });

  it('ignores another connector’s granted consents', async () => {
    const fake = createFakeEntityStore([
      dmaConsentRow(),
      integrationConsentRow(),
    ]);
    await expect(
      getExtensionCaptureConsent(asEntityService(fake))
    ).resolves.toBeNull();
  });

  it('returns the most recent grant when several exist', async () => {
    const fake = createFakeEntityStore([
      {
        id: 'old',
        type: 'Consent',
        properties: {
          consent_type: EXTENSION_CAPTURE_CONSENT_TYPE,
          granted: true,
          granted_at: new Date('2026-01-01T00:00:00Z'),
          granted_scopes: ['profile_name'],
        },
      },
      {
        id: 'new',
        type: 'Consent',
        properties: {
          consent_type: EXTENSION_CAPTURE_CONSENT_TYPE,
          granted: true,
          granted_at: new Date('2026-06-01T00:00:00Z'),
          granted_scopes: ['company'],
        },
      },
    ]);

    const snapshot = await getExtensionCaptureConsent(asEntityService(fake));
    expect(snapshot?.granted).toBe(true);
    expect(snapshot?.granted_scopes).toEqual(['company']);
  });

  it('fails CLOSED when the entity service throws', async () => {
    const fake = createFakeEntityStore();
    fake.entityService.queryEntities.mockRejectedValueOnce(new Error('boom'));
    await expect(
      getExtensionCaptureConsent(asEntityService(fake))
    ).resolves.toBeNull();
  });

  it('fails CLOSED when the entity service reports failure', async () => {
    const fake = createFakeEntityStore();
    fake.entityService.queryEntities.mockResolvedValueOnce({
      success: false,
      error: 'db down',
    } as any);
    await expect(
      getExtensionCaptureConsent(asEntityService(fake))
    ).resolves.toBeNull();
  });
});

describe('grantExtensionCaptureConsent', () => {
  it('writes a granted Consent entity with the disclosed scopes', async () => {
    const fake = createFakeEntityStore();
    await grantExtensionCaptureConsent(asEntityService(fake));

    expect(fake.entityService.createEntity).toHaveBeenCalledWith(
      'Consent',
      expect.objectContaining({
        consent_type: EXTENSION_CAPTURE_CONSENT_TYPE,
        granted: true,
        revocable: true,
        granted_scopes: [...EXTENSION_CAPTURE_CONSENT_SCOPES],
      })
    );
  });

  it('discloses email/phone capture in the recorded scopes', () => {
    expect([...EXTENSION_CAPTURE_CONSENT_SCOPES]).toContain(
      'contact_info_email_phone'
    );
  });

  it('revokes a previous grant so exactly one row is current', async () => {
    const fake = createFakeEntityStore();
    await grantExtensionCaptureConsent(asEntityService(fake));
    await grantExtensionCaptureConsent(asEntityService(fake));

    const granted = fake.entities.filter(
      (e) =>
        e.properties.consent_type === EXTENSION_CAPTURE_CONSENT_TYPE &&
        e.properties.granted === true
    );
    expect(granted).toHaveLength(1);
    // The superseded row survives as audit history, marked revoked.
    expect(fake.entities).toHaveLength(2);
  });

  it('never touches another connector’s consents', async () => {
    const fake = createFakeEntityStore([
      dmaConsentRow(),
      integrationConsentRow(),
    ]);
    await grantExtensionCaptureConsent(asEntityService(fake));

    expect(
      fake.entities.find((e) => e.id === 'dma-consent')?.properties.granted
    ).toBe(true);
    expect(
      fake.entities.find((e) => e.id === 'integration-consent')?.properties
        .granted
    ).toBe(true);
  });
});

describe('revokeExtensionCaptureConsent', () => {
  it('flips granted to false and stamps revoked_at', async () => {
    const fake = createFakeEntityStore();
    await grantExtensionCaptureConsent(asEntityService(fake));
    await revokeExtensionCaptureConsent(asEntityService(fake));

    const row = fake.entities[0];
    expect(row.properties.granted).toBe(false);
    expect(row.properties.revoked_at).toBeInstanceOf(Date);
  });

  it('never touches another connector’s consents', async () => {
    const fake = createFakeEntityStore([
      dmaConsentRow(),
      integrationConsentRow(),
    ]);
    await revokeExtensionCaptureConsent(asEntityService(fake));

    expect(fake.entityService.updateEntity).not.toHaveBeenCalled();
  });
});

describe('ExtensionCaptureConsentGate', () => {
  it('starts closed before anything is read', () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));
    expect(gate.isGranted()).toBe(false);
  });

  // --- ANTI-PATTERN GUARDS -------------------------------------------------

  it('hydrate() NEVER writes a consent record when none exists', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));

    await gate.hydrate();

    expect(fake.entityService.createEntity).not.toHaveBeenCalled();
    expect(fake.entityService.updateEntity).not.toHaveBeenCalled();
    expect(fake.entities).toHaveLength(0);
    expect(gate.isGranted()).toBe(false);
  });

  it('repeated hydrate()/isGranted()/snapshot() never fabricate a grant', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));

    for (let i = 0; i < 5; i++) {
      await gate.hydrate();
      gate.isGranted();
      await gate.snapshot();
    }

    expect(fake.entityService.createEntity).not.toHaveBeenCalled();
    const grantedWrites = fake.entityService.createEntity.mock.calls.filter(
      ([, data]: any[]) => data?.granted === true
    );
    expect(grantedWrites).toHaveLength(0);
    expect(gate.isGranted()).toBe(false);
  });

  it('grant() is the ONLY call that ever writes granted: true', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));

    await gate.hydrate();
    await gate.snapshot();
    gate.isGranted();
    gate.reset();
    await gate.revoke();
    expect(fake.entityService.createEntity).not.toHaveBeenCalled();

    await gate.grant();
    expect(fake.entityService.createEntity).toHaveBeenCalledTimes(1);
    expect(fake.entityService.createEntity).toHaveBeenCalledWith(
      'Consent',
      expect.objectContaining({ granted: true })
    );
  });

  // -------------------------------------------------------------------------

  it('hydrate() opens the gate when a stored grant exists', async () => {
    const fake = createFakeEntityStore([
      {
        id: 'stored',
        type: 'Consent',
        properties: {
          consent_type: EXTENSION_CAPTURE_CONSENT_TYPE,
          granted: true,
          granted_at: new Date('2026-01-01T00:00:00Z'),
        },
      },
    ]);
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));

    await gate.hydrate();

    expect(gate.isGranted()).toBe(true);
  });

  it('hydrate() fails CLOSED when the read throws', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));
    await gate.grant();
    expect(gate.isGranted()).toBe(true);

    fake.entityService.queryEntities.mockRejectedValueOnce(new Error('boom'));
    await gate.hydrate();

    expect(gate.isGranted()).toBe(false);
  });

  it('grant() then revoke() re-closes the gate', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));

    await gate.grant();
    expect(gate.isGranted()).toBe(true);

    await gate.revoke();
    expect(gate.isGranted()).toBe(false);

    // And it stays closed across a fresh hydrate from the store.
    await gate.hydrate();
    expect(gate.isGranted()).toBe(false);
  });

  it('reset() closes the warm cache without touching the stored consent', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));
    await gate.grant();

    gate.reset();

    expect(gate.isGranted()).toBe(false);
    // The Consent entity itself is untouched — a reload re-opens the gate.
    await gate.hydrate();
    expect(gate.isGranted()).toBe(true);
  });

  it('snapshot() reports a closed default when nothing is stored', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));

    const snapshot = await gate.snapshot();

    expect(snapshot.granted).toBe(false);
    expect(snapshot.granted_at).toBeNull();
    expect(snapshot.revocable).toBe(true);
  });

  it('snapshot() re-syncs the warm cache with the store', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));
    await gate.grant();

    // Someone revokes underneath us (e.g. a second window).
    await revokeExtensionCaptureConsent(asEntityService(fake));
    await gate.snapshot();

    expect(gate.isGranted()).toBe(false);
  });
});

describe('registerExtensionCaptureConsentHandlers', () => {
  let registered: Array<{ channel: string; handler: any; schema?: any }>;
  let factory: any;

  beforeEach(() => {
    registered = [];
    factory = {
      register: vi.fn((config: any) => registered.push(config)),
    };
  });

  it('registers exactly the read + write channels', () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));

    const channels = registerExtensionCaptureConsentHandlers(factory, gate);

    expect(channels).toEqual([
      'linkedin:getExtensionCaptureConsent',
      'linkedin:setExtensionCaptureConsent',
    ]);
  });

  it('the read channel does not grant anything', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));
    registerExtensionCaptureConsentHandlers(factory, gate);

    const result = await registered[0].handler({}, {} as any, {} as any);

    expect(result.success).toBe(true);
    expect(result.data.granted).toBe(false);
    expect(fake.entityService.createEntity).not.toHaveBeenCalled();
  });

  it('the write channel grants on { granted: true } and revokes on false', async () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));
    registerExtensionCaptureConsentHandlers(factory, gate);
    const setHandler = registered[1].handler;

    const granted = await setHandler({ granted: true }, {} as any, {} as any);
    expect(granted.data.granted).toBe(true);
    expect(gate.isGranted()).toBe(true);

    const revoked = await setHandler({ granted: false }, {} as any, {} as any);
    expect(revoked.data.granted).toBe(false);
    expect(gate.isGranted()).toBe(false);
  });

  it('the write channel rejects a non-boolean payload at the Zod boundary', () => {
    const fake = createFakeEntityStore();
    const gate = new ExtensionCaptureConsentGate(asEntityService(fake));
    registerExtensionCaptureConsentHandlers(factory, gate);

    expect(() => registered[1].schema.parse({ granted: 'yes' })).toThrow();
    expect(() => registered[1].schema.parse({})).toThrow();
  });
});
