// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA consent tests (Story 59.1).
 *
 * Covers the pure expiry/threshold predicates plus the Consent-entity
 * helpers that must never cross the `linkedin_dma` / `linkedin_integration`
 * consent_type boundary (see `src/plugins/linkedin/dma/dmaConsent.ts`).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  computeDmaConsentExpiry,
  isDmaConsentExpired,
  isDmaConsentExpiringSoon,
  createDmaConsentEntity,
  getDmaConsent,
  revokeDmaConsent,
} from '../../../../../src/plugins/linkedin/dma/dmaConsent';
import { LinkedInDmaService } from '../../../../../src/plugins/linkedin/dma/LinkedInDmaService';
import { DMA_MAX_CONSENT_LIFETIME_DAYS } from '../../../../../src/plugins/linkedin/dma/dmaConstants';
import type { PluginContext } from '../../../../../src/plugins/core/types';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Minimal in-memory Consent entity store so revoke/create can be verified
 * to only ever touch `linkedin_dma` rows, never `linkedin_integration`. */
function createFakeEntityStore() {
  const entities: Array<{
    id: string;
    type: string;
    properties: Record<string, any>;
  }> = [];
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

describe('computeDmaConsentExpiry', () => {
  it('returns grantedAt + 365d when linkedInLifetimeMs is undefined', () => {
    const grantedAt = new Date('2026-01-01T00:00:00Z');
    const expiry = computeDmaConsentExpiry(grantedAt);
    expect(expiry.getTime()).toBe(
      grantedAt.getTime() + DMA_MAX_CONSENT_LIFETIME_DAYS * DAY_MS
    );
  });

  it('returns grantedAt + reportedLifetime when it is SHORTER than 365d', () => {
    const grantedAt = new Date('2026-01-01T00:00:00Z');
    const shortLifetimeMs = 30 * DAY_MS;
    const expiry = computeDmaConsentExpiry(grantedAt, shortLifetimeMs);
    expect(expiry.getTime()).toBe(grantedAt.getTime() + shortLifetimeMs);
  });

  it('caps at grantedAt + 365d when reportedLifetime is LONGER than 365d', () => {
    const grantedAt = new Date('2026-01-01T00:00:00Z');
    const longLifetimeMs = 900 * DAY_MS;
    const expiry = computeDmaConsentExpiry(grantedAt, longLifetimeMs);
    expect(expiry.getTime()).toBe(
      grantedAt.getTime() + DMA_MAX_CONSENT_LIFETIME_DAYS * DAY_MS
    );
  });
});

describe('isDmaConsentExpired', () => {
  it('is true once now is at or past expiresAt', () => {
    const now = new Date('2026-06-01T00:00:00Z');
    expect(isDmaConsentExpired('2026-06-01T00:00:00Z', now)).toBe(true);
    expect(isDmaConsentExpired('2026-05-01T00:00:00Z', now)).toBe(true);
  });

  it('is false while now is before expiresAt', () => {
    const now = new Date('2026-06-01T00:00:00Z');
    expect(isDmaConsentExpired('2026-07-01T00:00:00Z', now)).toBe(false);
  });

  it('is true when the stored expiry cannot be read (#801)', () => {
    expect(isDmaConsentExpired({} as unknown as string)).toBe(true);
    expect(isDmaConsentExpired(undefined as unknown as string)).toBe(true);
  });
});

describe('isDmaConsentExpiringSoon', () => {
  const now = new Date('2026-06-01T00:00:00Z');

  it('fires within the 30-day threshold', () => {
    const expiresAt = new Date(now.getTime() + 29 * DAY_MS);
    expect(isDmaConsentExpiringSoon(expiresAt, now)).toBe(true);
  });

  it('fires exactly at the 30-day threshold', () => {
    const expiresAt = new Date(now.getTime() + 30 * DAY_MS);
    expect(isDmaConsentExpiringSoon(expiresAt, now)).toBe(true);
  });

  it('does not fire at 31 days out', () => {
    const expiresAt = new Date(now.getTime() + 31 * DAY_MS);
    expect(isDmaConsentExpiringSoon(expiresAt, now)).toBe(false);
  });
});

describe('createDmaConsentEntity / getDmaConsent / revokeDmaConsent', () => {
  it('writes a Consent entity with consent_type linkedin_dma and granted_scopes', async () => {
    const { entityService } = createFakeEntityStore();

    await createDmaConsentEntity(entityService as any, {
      grantedScopes: ['r_dma_portability_3rd_party'],
    });

    expect(entityService.createEntity).toHaveBeenCalledWith(
      'Consent',
      expect.objectContaining({
        consent_type: 'linkedin_dma',
        granted: true,
        granted_scopes: ['r_dma_portability_3rd_party'],
      })
    );
  });

  it('revokes prior granted linkedin_dma consents but never touches linkedin_integration consents', async () => {
    const { entityService, entities } = createFakeEntityStore();

    // Seed one prior DMA consent and one unrelated extension consent.
    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_dma',
      granted: true,
    });
    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_integration',
      granted: true,
    });
    entityService.updateEntity.mockClear();

    await createDmaConsentEntity(entityService as any, {
      grantedScopes: ['r_dma_portability_3rd_party'],
    });

    // The newly created consent carries granted_scopes; the prior (seeded)
    // DMA consent does not — use that to distinguish them.
    const newDmaConsent = entities.find(
      (e) =>
        e.properties.consent_type === 'linkedin_dma' &&
        'granted_scopes' in e.properties
    );
    const priorDma = entities.find(
      (e) =>
        e.properties.consent_type === 'linkedin_dma' &&
        e.id !== newDmaConsent?.id
    );
    expect(newDmaConsent).toBeDefined();
    expect(priorDma?.properties.granted).toBe(false);
    expect(priorDma?.properties.revoked_at).toBeDefined();

    // The unrelated extension consent must be untouched.
    const extensionConsent = entities.find(
      (e) => e.properties.consent_type === 'linkedin_integration'
    );
    expect(extensionConsent?.properties.granted).toBe(true);
    expect(extensionConsent?.properties.revoked_at).toBeUndefined();
  });

  it('revokeDmaConsent only marks linkedin_dma consents, never linkedin_integration', async () => {
    const { entityService, entities } = createFakeEntityStore();

    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_dma',
      granted: true,
    });
    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_integration',
      granted: true,
    });

    await revokeDmaConsent(entityService as any);

    const dma = entities.find(
      (e) => e.properties.consent_type === 'linkedin_dma'
    );
    const extension = entities.find(
      (e) => e.properties.consent_type === 'linkedin_integration'
    );
    expect(dma?.properties.granted).toBe(false);
    expect(extension?.properties.granted).toBe(true);
  });

  it('getDmaConsent returns null when no granted linkedin_dma consent exists', async () => {
    const { entityService } = createFakeEntityStore();
    const consent = await getDmaConsent(entityService as any);
    expect(consent).toBeNull();
  });
});

describe('LinkedInDmaService.getDmaStatus — expired consent', () => {
  function createMockDmaContext(
    overrides: Partial<PluginContext> = {}
  ): PluginContext {
    return {
      entityService: {} as any,
      relationshipService: {} as any,
      searchService: {} as any,
      transactionManager: {} as any,
      settings: { get: vi.fn(), set: vi.fn() } as any,
      ipcFactory: { register: vi.fn(), unregister: vi.fn() } as any,
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
        setSetting: vi.fn().mockResolvedValue({ success: true }),
        deleteSetting: vi.fn().mockResolvedValue({ success: true }),
      } as any,
      suggestionRepository: {} as any,
      auditLogService: null,
      consentService: { getConsent: vi.fn() } as any,
      activityRegistryService: null,
      db: null,
      connectorRegistry: { register: vi.fn(), unregister: vi.fn() } as any,
      secureStorage: {
        getPassword: vi.fn(),
        setPassword: vi.fn(),
        deletePassword: vi.fn(),
      } as any,
      contactWorkflowService: {} as any,
      oauth: {
        startLoopbackServer: vi.fn(),
        registerCallback: vi.fn(),
        unregisterCallback: vi.fn(),
        registerLinkedinImportHandler: vi.fn(),
        clearLinkedinImportHandler: vi.fn(),
      } as any,
      httpServer: {
        getPort: vi.fn(() => 8080),
        registerRoutes: vi.fn(),
        unregisterRoutes: vi.fn(),
      } as any,
      electron: {
        openExternalUrl: vi.fn(),
        openPath: vi.fn(),
        getResourcePath: vi.fn(),
        sendToRenderer: vi.fn(),
        onWindowFocus: vi.fn(() => () => {}),
      } as any,
      secureConfig: { getOAuthCredential: vi.fn() } as any,
      captureReconciler: null,
      ...overrides,
    };
  }

  let ctx: PluginContext;

  beforeEach(() => {
    ctx = createMockDmaContext();
  });

  it('reports status "expired" and connected:false for a connected Integration whose consent is expired', async () => {
    const now = new Date('2026-07-17T00:00:00Z');
    const expiredAt = new Date(now.getTime() - DAY_MS).toISOString();
    const grantedAt = new Date(now.getTime() - 400 * DAY_MS).toISOString();

    ctx.entityService = {
      queryEntities: vi.fn(
        async (filter: { type: string; properties: Record<string, any> }) => {
          if (filter.type === 'Integration') {
            return {
              success: true,
              data: {
                entities: [
                  {
                    id: 'dma-integration-1',
                    properties: { status: 'connected' },
                  },
                ],
              },
            };
          }
          if (filter.type === 'Consent') {
            return {
              success: true,
              data: {
                entities: [
                  {
                    id: 'consent-1',
                    properties: {
                      consent_type: 'linkedin_dma',
                      granted: true,
                      granted_at: grantedAt,
                      expires_at: expiredAt,
                    },
                  },
                ],
              },
            };
          }
          return { success: true, data: { entities: [] } };
        }
      ),
    } as any;

    const service = new LinkedInDmaService(ctx);
    const status = await service.getDmaStatus();

    expect(status.status).toBe('expired');
    expect(status.connected).toBe(false);
    expect(status.consent?.expired).toBe(true);
  });
});
