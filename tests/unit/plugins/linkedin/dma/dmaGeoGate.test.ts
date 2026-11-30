// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA geo-eligibility gate tests (Story 59.1).
 *
 * `checkDmaEligibility` is the MAIN-PROCESS enforcement point:
 * `LinkedInDmaService.startDmaOAuthFlow` must refuse to start OAuth (no
 * Integration entity, no browser opened) when the user hasn't attested
 * their EEA/CH location, even for a direct IPC invocation that bypasses
 * the UI prompt.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkDmaEligibility } from '../../../../../src/plugins/linkedin/dma/dmaGeoGate';
import { LinkedInDmaService } from '../../../../../src/plugins/linkedin/dma/LinkedInDmaService';
import { DMA_ATTESTATION_SETTING_KEY } from '../../../../../src/plugins/linkedin/dma/dmaConstants';
import type { PluginContext } from '../../../../../src/plugins/core/types';

function createMockDmaContext(
  overrides: Partial<PluginContext> = {}
): PluginContext {
  return {
    entityService: {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'dma-integration-1', properties: {} },
      }),
      getEntity: vi.fn(),
      updateEntity: vi.fn(),
      queryEntities: vi.fn(),
    } as any,
    relationshipService: {} as any,
    searchService: {} as any,
    transactionManager: {} as any,
    settings: { get: vi.fn(), set: vi.fn() } as any,
    ipcFactory: { register: vi.fn(), unregister: vi.fn() } as any,
    settingsService: {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: false }),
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
      startLoopbackServer: vi
        .fn()
        .mockResolvedValue('http://127.0.0.1:54321/callback'),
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
      openExternalUrl: vi.fn().mockResolvedValue(undefined),
      openPath: vi.fn().mockResolvedValue(''),
      getResourcePath: vi.fn().mockResolvedValue('/tmp/extensions/linkedin'),
      sendToRenderer: vi.fn(),
      onWindowFocus: vi.fn(() => () => {}),
    } as any,
    secureConfig: {
      getOAuthCredential: vi.fn().mockResolvedValue('dma-client-id'),
    } as any,
    captureReconciler: null,
    ...overrides,
  };
}

describe('checkDmaEligibility', () => {
  it('is ineligible when the attestation setting is not true', async () => {
    const settingsService = {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: false }),
    } as any;

    const result = await checkDmaEligibility(settingsService);
    expect(result.eligible).toBe(false);
    expect(result.reason).toBe('not_attested');
    expect(settingsService.getSetting).toHaveBeenCalledWith(
      DMA_ATTESTATION_SETTING_KEY
    );
  });

  it('is ineligible when the attestation setting read fails', async () => {
    const settingsService = {
      getSetting: vi.fn().mockResolvedValue({ success: false }),
    } as any;

    const result = await checkDmaEligibility(settingsService);
    expect(result.eligible).toBe(false);
  });

  it('is eligible when the attestation setting is exactly true', async () => {
    const settingsService = {
      getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
    } as any;

    const result = await checkDmaEligibility(settingsService);
    expect(result.eligible).toBe(true);
    expect(result.reason).toBe('attested');
  });
});

describe('LinkedInDmaService.startDmaOAuthFlow — geo gate enforcement', () => {
  it('returns success:false and creates NO Integration entity when not attested', async () => {
    const ctx = createMockDmaContext(); // getSetting -> data: false (not attested)
    const service = new LinkedInDmaService(ctx);

    const result = await service.startDmaOAuthFlow();

    expect(result.success).toBe(false);
    expect(result.error).toBeTruthy();
    expect(ctx.entityService.createEntity).not.toHaveBeenCalled();
  });

  it('does NOT open a browser or start the loopback server when not attested', async () => {
    const ctx = createMockDmaContext();
    const service = new LinkedInDmaService(ctx);

    await service.startDmaOAuthFlow();

    expect(ctx.electron.openExternalUrl).not.toHaveBeenCalled();
    expect(ctx.oauth.startLoopbackServer).not.toHaveBeenCalled();
    expect(ctx.oauth.registerCallback).not.toHaveBeenCalled();
  });

  it('succeeds and opens the browser when attested', async () => {
    const ctx = createMockDmaContext({
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: true, data: true }),
        setSetting: vi.fn().mockResolvedValue({ success: true }),
        deleteSetting: vi.fn().mockResolvedValue({ success: true }),
      } as any,
    });
    const service = new LinkedInDmaService(ctx);

    const result = await service.startDmaOAuthFlow();

    expect(result.success).toBe(true);
    expect(ctx.entityService.createEntity).toHaveBeenCalledTimes(1);
    expect(ctx.oauth.startLoopbackServer).toHaveBeenCalledTimes(1);
    expect(ctx.electron.openExternalUrl).toHaveBeenCalledTimes(1);
  });
});
