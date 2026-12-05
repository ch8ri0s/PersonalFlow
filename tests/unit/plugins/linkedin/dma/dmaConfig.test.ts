// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA OAuth config tests (Story 59.1).
 *
 * Verifies the DMA scope is exactly `r_dma_portability_3rd_party`, that it's
 * built as a fresh array on every call (never a shared/mutated reference
 * with the extension's scope array), and that the resulting auth URL is
 * PKCE (S256) with no client_secret — mirroring the extension's RFC 8252
 * OAuth flow in `../../../../src/plugins/linkedin/services/LinkedInService.ts`.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LinkedInDmaService } from '../../../../../src/plugins/linkedin/dma/LinkedInDmaService';
import { DMA_SCOPE } from '../../../../../src/plugins/linkedin/dma/dmaConstants';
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

describe('LinkedInDmaService — OAuth config', () => {
  let ctx: PluginContext;
  let service: LinkedInDmaService;

  beforeEach(() => {
    ctx = createMockDmaContext();
    service = new LinkedInDmaService(ctx);
  });

  it('yields scopes exactly [r_dma_portability_3rd_party]', async () => {
    const config = await service.getDmaOAuthConfig();
    expect(config.scopes).toEqual([DMA_SCOPE]);
    expect(config.scopes).toHaveLength(1);
  });

  it('never reuses or mutates a shared scopes array across calls', async () => {
    const first = await service.getDmaOAuthConfig();
    const second = await service.getDmaOAuthConfig();

    expect(first.scopes).not.toBe(second.scopes);
    first.scopes.push('mutated');
    expect(second.scopes).toEqual([DMA_SCOPE]);
  });

  it('never includes extension scopes (r_liteprofile, r_emailaddress, w_member_social)', async () => {
    const config = await service.getDmaOAuthConfig();
    expect(config.scopes).not.toContain('r_liteprofile');
    expect(config.scopes).not.toContain('r_emailaddress');
    expect(config.scopes).not.toContain('w_member_social');
  });

  it('builds an auth URL with code_challenge_method=S256 and no client_secret', async () => {
    const result = await service.startDmaOAuthFlow();

    expect(result.success).toBe(true);
    expect(ctx.electron.openExternalUrl).toHaveBeenCalledTimes(1);

    const authUrl = (ctx.electron.openExternalUrl as any).mock
      .calls[0][0] as string;
    const url = new URL(authUrl);

    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('scope')).toBe(DMA_SCOPE);
    expect(url.searchParams.has('client_secret')).toBe(false);
    expect(authUrl).not.toContain('client_secret');
  });
});
