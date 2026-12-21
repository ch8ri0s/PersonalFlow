// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA disconnect tests (Story 59.1).
 *
 * `disconnectDma` must delete ONLY `DMA_KEYCHAIN_SERVICE` passwords (never
 * the extension's 'personalflow-linkedin-oauth'), revoke `linkedin_dma`
 * consent while leaving `linkedin_integration` consents and `linkedin`
 * Integration entities untouched, and only delete source records when
 * explicitly requested.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LinkedInDmaService } from '../../../../../src/plugins/linkedin/dma/LinkedInDmaService';
import { DMA_KEYCHAIN_SERVICE } from '../../../../../src/plugins/linkedin/dma/dmaConstants';
import type { PluginContext } from '../../../../../src/plugins/core/types';

const deleteBySourceConnectorMock = vi.fn();

vi.mock(
  '../../../../../src/repositories/ContactSourceRecordRepository',
  () => ({
    ContactSourceRecordRepository: class {
      deleteBySourceConnector(connector: string) {
        return deleteBySourceConnectorMock(connector);
      }
    },
  })
);

/** In-memory entity store scoped to Integration + Consent so we can assert
 * the extension's rows are genuinely untouched, not just "not asserted". */
function createFakeEntityStore() {
  const entities: Array<{
    id: string;
    type: string;
    properties: Record<string, any>;
  }> = [];

  const entityService = {
    createEntity: vi.fn(async (type: string, data: Record<string, any>) => {
      const entity = {
        id: `entity-${entities.length + 1}`,
        type,
        properties: data,
      };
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

function createMockDmaContext(
  entityService: any,
  overrides: Partial<PluginContext> = {}
): PluginContext {
  return {
    entityService,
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
    db: { prepare: vi.fn() } as any,
    connectorRegistry: { register: vi.fn(), unregister: vi.fn() } as any,
    secureStorage: {
      getPassword: vi.fn(),
      setPassword: vi.fn(),
      deletePassword: vi.fn().mockResolvedValue(true),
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

describe('LinkedInDmaService.disconnectDma', () => {
  beforeEach(() => {
    deleteBySourceConnectorMock.mockClear();
  });

  it('deletes ONLY DMA_KEYCHAIN_SERVICE passwords, never the extension keychain entry', async () => {
    const { entityService, entities } = createFakeEntityStore();
    // Seed a DMA integration to disconnect.
    await entityService.createEntity('Integration', {
      provider: 'linkedin_dma',
      integration_type: 'linkedin_dma',
      status: 'connected',
    });

    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    const result = await service.disconnectDma({ deleteSourceRecords: false });

    expect(result.success).toBe(true);
    expect(ctx.secureStorage.deletePassword).toHaveBeenCalledWith(
      DMA_KEYCHAIN_SERVICE,
      expect.any(String)
    );
    for (const call of (ctx.secureStorage.deletePassword as any).mock.calls) {
      expect(call[0]).not.toBe('personalflow-linkedin-oauth');
    }
  });

  it('marks linkedin_dma consent revoked but leaves linkedin_integration consents and linkedin Integration entities untouched', async () => {
    const { entityService, entities } = createFakeEntityStore();

    await entityService.createEntity('Integration', {
      provider: 'linkedin_dma',
      integration_type: 'linkedin_dma',
      status: 'connected',
    });
    // Extension-owned rows that must survive untouched.
    await entityService.createEntity('Integration', {
      provider: 'linkedin',
      integration_type: 'linkedin',
      status: 'connected',
    });
    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_dma',
      granted: true,
    });
    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_integration',
      granted: true,
    });

    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    await service.disconnectDma({ deleteSourceRecords: false });

    const dmaConsent = entities.find(
      (e) =>
        e.type === 'Consent' && e.properties.consent_type === 'linkedin_dma'
    );
    const extensionConsent = entities.find(
      (e) =>
        e.type === 'Consent' &&
        e.properties.consent_type === 'linkedin_integration'
    );
    const extensionIntegration = entities.find(
      (e) => e.type === 'Integration' && e.properties.provider === 'linkedin'
    );
    const dmaIntegration = entities.find(
      (e) =>
        e.type === 'Integration' && e.properties.provider === 'linkedin_dma'
    );

    expect(dmaConsent?.properties.granted).toBe(false);
    expect(extensionConsent?.properties.granted).toBe(true);
    expect(extensionIntegration?.properties.status).toBe('connected');
    expect(dmaIntegration?.properties.status).toBe('disconnected');
  });

  it('does NOT delete source records when deleteSourceRecords is false', async () => {
    const { entityService } = createFakeEntityStore();
    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    const result = await service.disconnectDma({ deleteSourceRecords: false });

    expect(deleteBySourceConnectorMock).not.toHaveBeenCalled();
    expect(result.data?.source_records_deleted).toBe(false);
  });

  it('does NOT delete source records when deleteSourceRecords is omitted-equivalent (false)', async () => {
    const { entityService } = createFakeEntityStore();
    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    await service.disconnectDma({ deleteSourceRecords: false });

    expect(deleteBySourceConnectorMock).not.toHaveBeenCalled();
  });

  it('DOES delete source records only when deleteSourceRecords is true and ctx.db is present', async () => {
    const { entityService } = createFakeEntityStore();
    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    const result = await service.disconnectDma({ deleteSourceRecords: true });

    expect(deleteBySourceConnectorMock).toHaveBeenCalledWith('linkedin_api');
    expect(result.data?.source_records_deleted).toBe(true);
  });

  it('does NOT delete source records when deleteSourceRecords is true but ctx.db is null', async () => {
    const { entityService } = createFakeEntityStore();
    const ctx = createMockDmaContext(entityService, { db: null });
    const service = new LinkedInDmaService(ctx);

    const result = await service.disconnectDma({ deleteSourceRecords: true });

    expect(deleteBySourceConnectorMock).not.toHaveBeenCalled();
    expect(result.data?.source_records_deleted).toBe(false);
  });
});
