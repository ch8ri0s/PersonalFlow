// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaService.pullConnectionsSnapshot gating tests (Story 59.2, AC9).
 *
 * Mirrors `dmaDisconnect.test.ts`'s mocking style: an in-memory entity store
 * scoped to Integration + Consent, and the real `getDmaStatus`/`getDmaConsent`/
 * `checkDmaEligibility`/`getValidDmaAccessToken` helpers exercised for real —
 * only the pull machinery itself (`LinkedInDmaSnapshotIngest` and its
 * repository/client dependencies) is mocked, since that's covered by
 * `LinkedInDmaSnapshotIngest.test.ts` and `LinkedInDmaSnapshotClient.test.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LinkedInDmaService } from '../../../../../src/plugins/linkedin/dma/LinkedInDmaService';
import type { PluginContext } from '../../../../../src/plugins/core/types';

const runPullMock = vi.fn();
const ingestConstructorSpy = vi.fn();

vi.mock(
  '../../../../../src/plugins/linkedin/dma/LinkedInDmaSnapshotIngest',
  () => ({
    LinkedInDmaSnapshotIngest: class {
      constructor(deps: any) {
        ingestConstructorSpy(deps);
      }
      runPull(token: string, options?: unknown) {
        return runPullMock(token, options);
      }
    },
  })
);
vi.mock(
  '../../../../../src/plugins/linkedin/dma/LinkedInDmaSnapshotClient',
  () => ({ LinkedInDmaSnapshotClient: class {} })
);
vi.mock(
  '../../../../../src/repositories/LinkedInDmaSnapshotRepository',
  () => ({ LinkedInDmaSnapshotRepository: class {} })
);
vi.mock(
  '../../../../../src/repositories/ContactSourceRecordRepository',
  () => ({
    ContactSourceRecordRepository: class {},
  })
);

const lifecycleRecordMock = vi.fn();
vi.mock(
  '../../../../../src/repositories/LinkedInDmaLifecycleEventRepository',
  () => ({
    LinkedInDmaLifecycleEventRepository: class {
      record(event: string, detail?: string | null) {
        return lifecycleRecordMock(event, detail);
      }
    },
  })
);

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
    getEntity: vi.fn(async (id: string) => {
      const entity = entities.find((e) => e.id === id);
      return entity
        ? { success: true, data: entity }
        : { success: false, error: 'not found' };
    }),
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
      getPassword: vi.fn().mockResolvedValue(
        JSON.stringify({
          access_token: 'valid-dma-token',
          token_type: 'Bearer',
          expires_in: 5184000,
          expires_at: new Date(Date.now() + 5184000 * 1000).toISOString(),
        })
      ),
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

describe('LinkedInDmaService.pullConnectionsSnapshot', () => {
  beforeEach(() => {
    runPullMock.mockReset();
    ingestConstructorSpy.mockReset();
    lifecycleRecordMock.mockReset();
  });

  /** A DMA connector past every gate: connected Integration + granted,
   * non-expired Consent. Shared by the errorKind-reaction tests below. */
  async function connectedStore() {
    const store = createFakeEntityStore();
    const integration = await store.entityService.createEntity('Integration', {
      provider: 'linkedin_dma',
      integration_type: 'linkedin_dma',
      status: 'connected',
    });
    await store.entityService.createEntity('Consent', {
      consent_type: 'linkedin_dma',
      granted: true,
      granted_at: new Date(),
      expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000),
    });
    return { ...store, integrationId: integration.data.id };
  }

  function settingValue(ctx: PluginContext, key: string): unknown {
    const calls = (ctx.settingsService.setSetting as any).mock.calls as Array<
      [{ key: string; value: unknown }]
    >;
    const match = calls.filter(([arg]) => arg.key === key).pop();
    return match ? match[0].value : undefined;
  }

  it('refuses cleanly with a typed reason when not connected (no throw)', async () => {
    const { entityService } = createFakeEntityStore();
    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    const result = await service.pullConnectionsSnapshot();

    expect(result.success).toBe(false);
    expect(result.code).toBe('not_connected');
    expect(ingestConstructorSpy).not.toHaveBeenCalled();
  });

  it('refuses cleanly with a typed reason when consent has expired', async () => {
    const { entityService } = createFakeEntityStore();
    await entityService.createEntity('Integration', {
      provider: 'linkedin_dma',
      integration_type: 'linkedin_dma',
      status: 'connected',
    });
    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_dma',
      granted: true,
      granted_at: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000),
      expires_at: new Date(Date.now() - 1000), // already expired
    });

    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    const result = await service.pullConnectionsSnapshot();

    expect(result.success).toBe(false);
    expect(result.code).toBe('consent_expired');
    expect(ingestConstructorSpy).not.toHaveBeenCalled();
  });

  it('refuses cleanly with a typed reason when consent has been revoked (no granted consent)', async () => {
    const { entityService } = createFakeEntityStore();
    await entityService.createEntity('Integration', {
      provider: 'linkedin_dma',
      integration_type: 'linkedin_dma',
      status: 'connected',
    });
    // No Consent entity at all -> getDmaConsent() returns null.

    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    const result = await service.pullConnectionsSnapshot();

    expect(result.success).toBe(false);
    expect(result.code).toBe('consent_revoked');
    expect(ingestConstructorSpy).not.toHaveBeenCalled();
  });

  it('refuses cleanly with a typed reason when geo-ineligible', async () => {
    const { entityService } = createFakeEntityStore();
    await entityService.createEntity('Integration', {
      provider: 'linkedin_dma',
      integration_type: 'linkedin_dma',
      status: 'connected',
    });
    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_dma',
      granted: true,
      granted_at: new Date(),
      expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000),
    });

    const ctx = createMockDmaContext(entityService, {
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: false }), // not attested
        setSetting: vi.fn().mockResolvedValue({ success: true }),
        deleteSetting: vi.fn().mockResolvedValue({ success: true }),
      } as any,
    });
    const service = new LinkedInDmaService(ctx);

    const result = await service.pullConnectionsSnapshot();

    expect(result.success).toBe(false);
    expect(result.code).toBe('not_eligible');
    expect(ingestConstructorSpy).not.toHaveBeenCalled();
  });

  it('runs the pull and returns its result when every gate passes', async () => {
    runPullMock.mockResolvedValue({
      snapshotId: 'snap-1',
      status: 'complete',
      connectionsSeen: 2,
      recordsInserted: 2,
      recordsUpdated: 0,
      recordsSkipped: 0,
      truncated: false,
      quotaState: { backoffEvents: 0 },
    });

    const { entityService } = createFakeEntityStore();
    await entityService.createEntity('Integration', {
      provider: 'linkedin_dma',
      integration_type: 'linkedin_dma',
      status: 'connected',
    });
    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_dma',
      granted: true,
      granted_at: new Date(),
      expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000),
    });

    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    const result = await service.pullConnectionsSnapshot();

    expect(result.success).toBe(true);
    expect(result.data?.status).toBe('complete');
    expect(result.data?.snapshotId).toBe('snap-1');
    expect(ingestConstructorSpy).toHaveBeenCalledTimes(1);
    expect(runPullMock).toHaveBeenCalledWith('valid-dma-token', {
      trigger: 'manual',
    });
  });

  it('returns a well-formed result (not a throw) when the pull itself fails mid-run', async () => {
    runPullMock.mockResolvedValue({
      snapshotId: 'snap-2',
      status: 'failed',
      connectionsSeen: 1,
      recordsInserted: 1,
      recordsUpdated: 0,
      recordsSkipped: 0,
      truncated: false,
      quotaState: { backoffEvents: 3 },
      error: 'exhausted backoff attempts',
    });

    const { entityService } = createFakeEntityStore();
    await entityService.createEntity('Integration', {
      provider: 'linkedin_dma',
      integration_type: 'linkedin_dma',
      status: 'connected',
    });
    await entityService.createEntity('Consent', {
      consent_type: 'linkedin_dma',
      granted: true,
      granted_at: new Date(),
      expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000),
    });

    const ctx = createMockDmaContext(entityService);
    const service = new LinkedInDmaService(ctx);

    const result = await service.pullConnectionsSnapshot();

    // The ServiceResult itself is success:true (orchestration completed and
    // returned a typed audit result) even though the underlying pull's
    // OWN status is 'failed' — callers distinguish via `data.status`.
    expect(result.success).toBe(true);
    expect(result.data?.status).toBe('failed');
  });

  describe('trigger threading (Story 59.4, AC8)', () => {
    it('defaults to trigger "manual" when no options are passed', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-manual',
        status: 'complete',
        connectionsSeen: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsSkipped: 0,
        truncated: false,
        quotaState: { backoffEvents: 0 },
      });

      const { entityService } = createFakeEntityStore();
      await entityService.createEntity('Integration', {
        provider: 'linkedin_dma',
        integration_type: 'linkedin_dma',
        status: 'connected',
      });
      await entityService.createEntity('Consent', {
        consent_type: 'linkedin_dma',
        granted: true,
        granted_at: new Date(),
        expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000),
      });

      const ctx = createMockDmaContext(entityService);
      const service = new LinkedInDmaService(ctx);

      await service.pullConnectionsSnapshot();

      expect(runPullMock).toHaveBeenCalledWith('valid-dma-token', {
        trigger: 'manual',
      });
    });
    it('threads trigger "scheduled" through to runPull', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-scheduled',
        status: 'complete',
        connectionsSeen: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsSkipped: 0,
        truncated: false,
        quotaState: { backoffEvents: 0 },
      });

      const { entityService } = createFakeEntityStore();
      await entityService.createEntity('Integration', {
        provider: 'linkedin_dma',
        integration_type: 'linkedin_dma',
        status: 'connected',
      });
      await entityService.createEntity('Consent', {
        consent_type: 'linkedin_dma',
        granted: true,
        granted_at: new Date(),
        expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000),
      });

      const ctx = createMockDmaContext(entityService);
      const service = new LinkedInDmaService(ctx);

      await service.pullConnectionsSnapshot({ trigger: 'scheduled' });

      expect(runPullMock).toHaveBeenCalledWith('valid-dma-token', {
        trigger: 'scheduled',
      });
    });
  });

  describe('revocation handling (Story 59.4, AC6)', () => {
    it('marks the Integration consent_revoked and revokes the Consent entity when errorKind is auth_revoked', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-revoked',
        status: 'failed',
        connectionsSeen: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsSkipped: 0,
        truncated: false,
        quotaState: { backoffEvents: 0 },
        error: 'HTTP 401',
        errorKind: 'auth_revoked',
      });

      const { entityService, entities } = createFakeEntityStore();
      const integration = await entityService.createEntity('Integration', {
        provider: 'linkedin_dma',
        integration_type: 'linkedin_dma',
        status: 'connected',
      });
      await entityService.createEntity('Consent', {
        consent_type: 'linkedin_dma',
        granted: true,
        granted_at: new Date(),
        expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000),
      });

      const ctx = createMockDmaContext(entityService);
      const service = new LinkedInDmaService(ctx);

      const result = await service.pullConnectionsSnapshot();

      expect(result.success).toBe(true);
      expect(result.data?.status).toBe('failed');
      expect(result.data?.errorKind).toBe('auth_revoked');

      const updatedIntegration = entities.find(
        (e) => e.id === integration.data.id
      );
      expect(updatedIntegration?.properties.status).toBe('consent_revoked');
      expect(updatedIntegration?.properties.revoked_detected_at).toBeDefined();

      const consent = entities.find((e) => e.type === 'Consent');
      expect(consent?.properties.granted).toBe(false);
    });

    it('does NOT mark revoked on a transient failure (errorKind "other")', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-transient',
        status: 'failed',
        connectionsSeen: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsSkipped: 0,
        truncated: false,
        quotaState: { backoffEvents: 3 },
        error: 'network error',
        errorKind: 'other',
      });

      const { entityService, entities } = createFakeEntityStore();
      const integration = await entityService.createEntity('Integration', {
        provider: 'linkedin_dma',
        integration_type: 'linkedin_dma',
        status: 'connected',
      });
      await entityService.createEntity('Consent', {
        consent_type: 'linkedin_dma',
        granted: true,
        granted_at: new Date(),
        expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000),
      });

      const ctx = createMockDmaContext(entityService);
      const service = new LinkedInDmaService(ctx);

      await service.pullConnectionsSnapshot();

      const updatedIntegration = entities.find(
        (e) => e.id === integration.data.id
      );
      expect(updatedIntegration?.properties.status).toBe('connected');
      const consent = entities.find((e) => e.type === 'Consent');
      expect(consent?.properties.granted).toBe(true);
    });
  });

  describe('single-flight (Story 59.4, AC7 — manual pull path)', () => {
    async function connectedService() {
      const { entityService } = createFakeEntityStore();
      await entityService.createEntity('Integration', {
        provider: 'linkedin_dma',
        integration_type: 'linkedin_dma',
        status: 'connected',
      });
      await entityService.createEntity('Consent', {
        consent_type: 'linkedin_dma',
        granted: true,
        granted_at: new Date(),
        expires_at: new Date(Date.now() + 400 * 24 * 60 * 60 * 1000),
      });
      return new LinkedInDmaService(createMockDmaContext(entityService));
    }

    it('refuses a second concurrent pull with code pull_in_flight and never starts a second runPull', async () => {
      let releaseFirst!: (value: unknown) => void;
      runPullMock.mockReturnValueOnce(
        new Promise((resolve) => {
          releaseFirst = resolve;
        })
      );

      const service = await connectedService();

      const firstPromise = service.pullConnectionsSnapshot();
      // Let the first call get past the gates and into runPull.
      await vi.waitFor(() => expect(runPullMock).toHaveBeenCalledTimes(1));

      const second = await service.pullConnectionsSnapshot();
      expect(second.success).toBe(false);
      expect(second.code).toBe('pull_in_flight');
      expect(runPullMock).toHaveBeenCalledTimes(1);

      releaseFirst({
        snapshotId: 'snap-held',
        status: 'complete',
        connectionsSeen: 1,
        recordsInserted: 1,
        recordsUpdated: 0,
        quotaState: { backoffEvents: 0 },
      });
      const first = await firstPromise;
      expect(first.success).toBe(true);
      expect(first.data?.snapshotId).toBe('snap-held');
      expect(first.data?.status).toBe('complete');
    });

    it('releases the guard after a pull finishes — the next pull runs normally', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-again',
        status: 'complete',
        connectionsSeen: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        quotaState: { backoffEvents: 0 },
      });

      const service = await connectedService();

      const first = await service.pullConnectionsSnapshot();
      expect(first.success).toBe(true);

      const second = await service.pullConnectionsSnapshot();
      expect(second.success).toBe(true);
      expect(second.data?.snapshotId).toBe('snap-again');
      expect(runPullMock).toHaveBeenCalledTimes(2);
    });
  });

  describe('HTTP 403 / forbidden is region_blocked, NOT revocation', () => {
    function forbiddenResult() {
      return {
        snapshotId: 'snap-403',
        status: 'failed',
        connectionsSeen: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsSkipped: 0,
        truncated: false,
        quotaState: { backoffEvents: 0 },
        error: 'HTTP 403',
        errorKind: 'forbidden',
      };
    }

    it('does NOT call handleConsentRevoked and leaves consent + Integration intact', async () => {
      runPullMock.mockResolvedValue(forbiddenResult());

      const { entityService, entities, integrationId } = await connectedStore();
      const ctx = createMockDmaContext(entityService);
      const service = new LinkedInDmaService(ctx);
      const revokeSpy = vi.spyOn(service, 'handleConsentRevoked');

      const result = await service.pullConnectionsSnapshot();

      // THE POINT: a 403 is not attributable from the wire alone (regional
      // ineligibility vs. a withdrawn app permission). Destroying local
      // consent state over it forces a reconnect loop that cannot succeed.
      expect(revokeSpy).not.toHaveBeenCalled();

      expect(result.success).toBe(true);
      expect(result.data?.errorKind).toBe('forbidden');

      const integration = entities.find((e) => e.id === integrationId);
      expect(integration?.properties.status).toBe('connected');
      expect(integration?.properties.revoked_detected_at).toBeUndefined();
      expect(
        entities.find((e) => e.type === 'Consent')?.properties.granted
      ).toBe(true);
    });

    it('persists the durable dma_region_blocked_at marker', async () => {
      runPullMock.mockResolvedValue(forbiddenResult());

      const { entityService } = await connectedStore();
      const ctx = createMockDmaContext(entityService);

      await new LinkedInDmaService(ctx).pullConnectionsSnapshot();

      expect(typeof settingValue(ctx, 'dma_region_blocked_at')).toBe('string');
    });

    it('appends a region_blocked audit row for a MANUAL pull only (the scheduler owns the scheduled one)', async () => {
      runPullMock.mockResolvedValue(forbiddenResult());

      const { entityService } = await connectedStore();
      const ctx = createMockDmaContext(entityService);
      await new LinkedInDmaService(ctx).pullConnectionsSnapshot();
      expect(lifecycleRecordMock).toHaveBeenCalledWith('region_blocked', null);

      lifecycleRecordMock.mockReset();
      const { entityService: es2 } = await connectedStore();
      const ctx2 = createMockDmaContext(es2);
      await new LinkedInDmaService(ctx2).pullConnectionsSnapshot({
        trigger: 'scheduled',
      });
      expect(lifecycleRecordMock).not.toHaveBeenCalled();
    });

    it('clears the marker once a pull completes again', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-ok',
        status: 'complete',
        connectionsSeen: 4,
        recordsInserted: 4,
        recordsUpdated: 0,
        recordsSkipped: 0,
        truncated: false,
        quotaState: { backoffEvents: 0 },
      });

      const { entityService } = await connectedStore();
      const ctx = createMockDmaContext(entityService);

      await new LinkedInDmaService(ctx).pullConnectionsSnapshot();

      expect(settingValue(ctx, 'dma_region_blocked_at')).toBeNull();
    });
  });

  describe('schema_mismatch is an app-side bug, not a user state', () => {
    it('leaves consent, the Integration marker, and the 403 marker untouched', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-schema',
        status: 'failed',
        connectionsSeen: 0,
        recordsInserted: 0,
        recordsUpdated: 0,
        recordsSkipped: 0,
        truncated: false,
        quotaState: { backoffEvents: 0 },
        error: 'unrecognized CONNECTIONS field keys',
        errorKind: 'schema_mismatch',
      });

      const { entityService, entities, integrationId } = await connectedStore();
      const ctx = createMockDmaContext(entityService);
      const service = new LinkedInDmaService(ctx);
      const revokeSpy = vi.spyOn(service, 'handleConsentRevoked');

      await service.pullConnectionsSnapshot();

      expect(revokeSpy).not.toHaveBeenCalled();
      const integration = entities.find((e) => e.id === integrationId);
      expect(integration?.properties.status).toBe('connected');
      expect(
        entities.find((e) => e.type === 'Consent')?.properties.granted
      ).toBe(true);
      expect(settingValue(ctx, 'dma_region_blocked_at')).toBeUndefined();
      expect(lifecycleRecordMock).not.toHaveBeenCalled();
    });
  });

  describe('truncation surfacing', () => {
    it('persists the synced count when the run stopped at the per-run cap', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-truncated',
        status: 'complete',
        connectionsSeen: 2000,
        recordsInserted: 2000,
        recordsUpdated: 0,
        quotaState: { backoffEvents: 0 },
        truncated: true,
        recordsSkipped: 0,
      });

      const { entityService } = await connectedStore();
      const ctx = createMockDmaContext(entityService);

      await new LinkedInDmaService(ctx).pullConnectionsSnapshot();

      expect(settingValue(ctx, 'dma_last_pull_truncated_count')).toBe(2000);
    });

    it('clears the count when a later run is not truncated', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-full',
        status: 'complete',
        connectionsSeen: 12,
        recordsInserted: 12,
        recordsUpdated: 0,
        recordsSkipped: 0,
        quotaState: { backoffEvents: 0 },
        truncated: false,
      });

      const { entityService } = await connectedStore();
      const ctx = createMockDmaContext(entityService);

      await new LinkedInDmaService(ctx).pullConnectionsSnapshot();

      expect(settingValue(ctx, 'dma_last_pull_truncated_count')).toBeNull();
    });

    it('records the count from the run that was actually truncated, not the connection cap constant', async () => {
      runPullMock.mockResolvedValue({
        snapshotId: 'snap-partial',
        status: 'complete',
        connectionsSeen: 137,
        recordsInserted: 130,
        recordsUpdated: 0,
        recordsSkipped: 7,
        truncated: true,
        quotaState: { backoffEvents: 0 },
      });

      const { entityService } = await connectedStore();
      const ctx = createMockDmaContext(entityService);

      await new LinkedInDmaService(ctx).pullConnectionsSnapshot();

      expect(settingValue(ctx, 'dma_last_pull_truncated_count')).toBe(137);
    });
  });
});
