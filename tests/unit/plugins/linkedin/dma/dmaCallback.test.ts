// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA OAuth callback tests (Story 59.1).
 *
 * `handleDmaCallback` is the second half of the DMA OAuth flow: it exchanges
 * the authorization code (PKCE, no client_secret) for tokens, stores them
 * under the DMA-only keychain account, flips the DMA Integration to
 * 'connected', and writes a fresh `linkedin_dma` Consent entity. None of
 * this may touch the extension's `linkedin_integration` consent or its
 * `personalflow-linkedin-oauth` keychain account.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LinkedInDmaService } from '../../../../../src/plugins/linkedin/dma/LinkedInDmaService';
import type { PluginContext } from '../../../../../src/plugins/core/types';

function createMockDmaContext(
  overrides: Partial<PluginContext> = {}
): PluginContext {
  return {
    entityService: {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'dma-consent-1', properties: {} },
      }),
      getEntity: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'dma-integration-1', properties: {} },
      }),
      updateEntity: vi.fn().mockResolvedValue({ success: true }),
      queryEntities: vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } }),
    } as any,
    relationshipService: {} as any,
    searchService: {} as any,
    transactionManager: {} as any,
    settings: { get: vi.fn(), set: vi.fn() } as any,
    ipcFactory: { register: vi.fn(), unregister: vi.fn() } as any,
    settingsService: {
      getSetting: vi.fn().mockResolvedValue({
        success: true,
        data: {
          integration_id: 'dma-integration-1',
          code_verifier: 'test-verifier',
          initiated_at: new Date(),
          expires_at: new Date(Date.now() + 10 * 60 * 1000),
        },
      }),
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
      setPassword: vi.fn().mockResolvedValue(undefined),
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

describe('LinkedInDmaService.handleDmaCallback', () => {
  beforeEach(() => {
    global.fetch = vi.fn();
  });

  it('exchanges the code, stores DMA-only tokens, connects, and writes a linkedin_dma consent', async () => {
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({
        access_token: 'dma-access-token',
        expires_in: 5184000,
        scope: 'r_dma_portability_3rd_party',
      }),
    });

    const ctx = createMockDmaContext();
    const service = new LinkedInDmaService(ctx);

    const result = await service.handleDmaCallback('auth-code', 'state-abc');

    expect(result.success).toBe(true);
    expect(result.data).toEqual({
      integration_id: 'dma-integration-1',
      connected: true,
    });

    // Token exchange used PKCE (code_verifier) and no client_secret.
    const [, fetchInit] = (global.fetch as any).mock.calls[0];
    const body = fetchInit.body as string;
    expect(body).toContain('code_verifier=test-verifier');
    expect(body).not.toContain('client_secret');

    // Tokens stored under the DMA-only keychain account, never the
    // extension's.
    expect(ctx.secureStorage.setPassword).toHaveBeenCalledWith(
      'personalflow-linkedin-dma-oauth',
      'dma-integration-1',
      expect.any(String)
    );
    expect(ctx.secureStorage.setPassword).not.toHaveBeenCalledWith(
      'personalflow-linkedin-oauth',
      expect.anything(),
      expect.anything()
    );

    // Integration flipped to connected.
    expect(ctx.entityService.updateEntity).toHaveBeenCalledWith(
      'dma-integration-1',
      expect.objectContaining({ status: 'connected' })
    );

    // Consent written for linkedin_dma with the DMA scope, nothing else.
    expect(ctx.entityService.createEntity).toHaveBeenCalledWith(
      'Consent',
      expect.objectContaining({
        consent_type: 'linkedin_dma',
        granted_scopes: ['r_dma_portability_3rd_party'],
      })
    );

    // OAuth state consumed.
    expect(ctx.settingsService.deleteSetting).toHaveBeenCalledWith(
      'dma_oauth_state_state-abc'
    );
  });

  it('does not call any LinkedIn profile/email endpoint', async () => {
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'dma-access-token' }),
    });

    const ctx = createMockDmaContext();
    const service = new LinkedInDmaService(ctx);
    await service.handleDmaCallback('auth-code', 'state-abc');

    const calledUrls = (global.fetch as any).mock.calls.map((call: unknown[]) =>
      String(call[0])
    );
    expect(calledUrls.some((url: string) => url.includes('/v2/me'))).toBe(
      false
    );
    expect(calledUrls.some((url: string) => url.includes('emailAddress'))).toBe(
      false
    );
  });

  it('fails without creating a consent entity when the OAuth state is invalid/expired', async () => {
    const ctx = createMockDmaContext({
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({ success: false }),
        setSetting: vi.fn(),
        deleteSetting: vi.fn(),
      } as any,
    });
    const service = new LinkedInDmaService(ctx);

    const result = await service.handleDmaCallback('auth-code', 'bad-state');

    expect(result.success).toBe(false);
    expect(ctx.entityService.createEntity).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fails the token exchange when the code_verifier is missing (PKCE required)', async () => {
    const ctx = createMockDmaContext({
      settingsService: {
        getSetting: vi.fn().mockResolvedValue({
          success: true,
          data: {
            integration_id: 'dma-integration-1',
            // no code_verifier
            initiated_at: new Date(),
            expires_at: new Date(Date.now() + 10 * 60 * 1000),
          },
        }),
        setSetting: vi.fn(),
        deleteSetting: vi.fn(),
      } as any,
    });
    const service = new LinkedInDmaService(ctx);

    const result = await service.handleDmaCallback('auth-code', 'state-abc');

    expect(result.success).toBe(false);
    expect(result.error).toContain('PKCE');
    expect(ctx.entityService.createEntity).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('propagates a failed token exchange without storing tokens or writing consent', async () => {
    (global.fetch as any).mockResolvedValue({
      ok: false,
      text: async () => 'invalid_grant',
    });

    const ctx = createMockDmaContext();
    const service = new LinkedInDmaService(ctx);

    const result = await service.handleDmaCallback('auth-code', 'state-abc');

    expect(result.success).toBe(false);
    expect(ctx.secureStorage.setPassword).not.toHaveBeenCalled();
    expect(ctx.entityService.createEntity).not.toHaveBeenCalled();
  });

  it('refuses a callback after Disconnect so the DMA grant cannot come back', async () => {
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'dma-access-token' }),
    });
    const ctx = createMockDmaContext();
    (ctx.entityService.getEntity as any).mockResolvedValue({
      success: true,
      data: {
        id: 'dma-integration-1',
        properties: { status: 'disconnected' },
      },
    });
    const service = new LinkedInDmaService(ctx);

    const result = await service.handleDmaCallback('auth-code', 'state-abc');

    expect(result.success).toBe(false);
    expect(result.error).toContain('Invalid or expired OAuth state');
    expect(global.fetch).not.toHaveBeenCalled();
    expect(ctx.secureStorage.setPassword).not.toHaveBeenCalled();
    expect(ctx.entityService.createEntity).not.toHaveBeenCalled();
  });

  it('drops a DMA keychain write if Disconnect lands during the callback', async () => {
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'dma-access-token' }),
    });
    const ctx = createMockDmaContext();
    (ctx.entityService.getEntity as any)
      .mockResolvedValueOnce({
        success: true,
        data: { id: 'dma-integration-1', properties: { status: 'pending' } },
      })
      .mockResolvedValueOnce({
        success: true,
        data: { id: 'dma-integration-1', properties: { status: 'pending' } },
      })
      .mockResolvedValueOnce({
        success: true,
        data: {
          id: 'dma-integration-1',
          properties: { status: 'disconnected' },
        },
      });
    const service = new LinkedInDmaService(ctx);

    const result = await service.handleDmaCallback('auth-code', 'state-abc');

    expect(result.success).toBe(false);
    expect(ctx.secureStorage.setPassword).toHaveBeenCalled();
    expect(ctx.secureStorage.deletePassword).toHaveBeenCalledWith(
      'personalflow-linkedin-dma-oauth',
      'dma-integration-1'
    );
    expect(ctx.entityService.updateEntity).not.toHaveBeenCalled();
    expect(ctx.entityService.createEntity).not.toHaveBeenCalled();
  });
});
