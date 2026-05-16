/**
 * LinkedIn IPC Handlers Unit Tests
 * Tests for LinkedIn integration IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerLinkedInHandlers } from '../../../src/plugins/linkedin/handlers/linkedinHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { LinkedInService } from '../../../src/plugins/linkedin/services/LinkedInService';
import type { ElectronConnectorContext } from '../../../src/plugins/core/ElectronConnectorContext';

describe('LinkedIn IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockLinkedinService: LinkedInService;
  let mockCtx: ElectronConnectorContext;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    registeredHandlers = new Map();

    factory = {
      register: vi.fn((config) => {
        registeredHandlers.set(config.channel, config);
      }),
      handle: vi.fn(),
      unregister: vi.fn(),
      unregisterAll: vi.fn(),
      getMetrics: vi.fn(),
      resetMetrics: vi.fn(),
    } as any;

    mockLinkedinService = {
      startOAuthFlow: vi.fn(),
      handleCallback: vi.fn(),
      getProfile: vi.fn(),
      getConnections: vi.fn(),
      refreshTokens: vi.fn(),
    } as any;

    mockCtx = {
      entityService: {
        queryEntities: vi.fn(),
        deleteEntity: vi.fn(),
        updateEntity: vi.fn(),
      },
      httpServer: {
        getPort: vi.fn().mockReturnValue(0),
      },
      electron: {
        openExternalUrl: vi.fn().mockResolvedValue(undefined),
        openPath: vi.fn().mockResolvedValue(''),
        getResourcePath: vi
          .fn()
          .mockResolvedValue(
            '/Applications/PersonalFLOW.app/Contents/Resources/extensions/linkedin'
          ),
        sendToRenderer: vi.fn(),
      },
    } as any;

    registerLinkedInHandlers(factory, mockLinkedinService, mockCtx);
  });

  describe('Handler Registration', () => {
    it('should register all 12 LinkedIn handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(12);
    });

    it('should register linkedin:getStatus handler', () => {
      expect(registeredHandlers.has('linkedin:getStatus')).toBe(true);
      expect(registeredHandlers.get('linkedin:getStatus').rateLimit).toEqual({
        maxRequests: 60,
        windowMs: 60000,
      });
    });

    it('should register linkedin:startOAuth handler', () => {
      expect(registeredHandlers.has('linkedin:startOAuth')).toBe(true);
      expect(registeredHandlers.get('linkedin:startOAuth').rateLimit).toEqual({
        maxRequests: 5,
        windowMs: 60000,
      });
    });

    it('should register linkedin:completeOAuth handler', () => {
      expect(registeredHandlers.has('linkedin:completeOAuth')).toBe(true);
    });

    it('should register linkedin:disconnect handler', () => {
      expect(registeredHandlers.has('linkedin:disconnect')).toBe(true);
    });

    it('should register linkedin:getUserProfile handler', () => {
      expect(registeredHandlers.has('linkedin:getUserProfile')).toBe(true);
    });

    it('should register linkedin:getConnections handler', () => {
      expect(registeredHandlers.has('linkedin:getConnections')).toBe(true);
    });

    it('should register linkedin:refreshConnection handler', () => {
      expect(registeredHandlers.has('linkedin:refreshConnection')).toBe(true);
    });
  });

  describe('linkedin:getStatus Handler', () => {
    // "service unavailable" test removed — plugin architecture guarantees services are provided

    it('should return not connected when no integration exists', async () => {
      (mockCtx as any).entityService.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      const handler = registeredHandlers.get('linkedin:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.reason).toBe('No integration configured');
    });

    it('should return connected status when integration exists with valid tokens', async () => {
      const integration = {
        id: 'int-123',
        created_at: '2026-01-01',
        properties: { user_email: 'test@example.com' },
      };

      (mockCtx as any).entityService.queryEntities = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [integration] },
        })
        // Token validity check
        .mockResolvedValueOnce({
          success: true,
          data: {
            entities: [
              {
                properties: {
                  value: {
                    access_token: 'token-abc',
                    expires_at: new Date(
                      Date.now() + 60 * 60 * 1000
                    ).toISOString(),
                  },
                },
              },
            ],
          },
        });

      const handler = registeredHandlers.get('linkedin:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(true);
      expect(result.data.authenticated).toBe(true);
      expect(result.data.integration_id).toBe('int-123');
    });
  });

  describe('linkedin:startOAuth Handler', () => {
    it('should start OAuth flow successfully', async () => {
      (mockLinkedinService as any).startOAuthFlow = vi.fn().mockResolvedValue({
        success: true,
        data: {
          auth_url: 'https://linkedin.com/oauth',
          state: 'state-123',
          integration_id: 'int-123',
        },
      });

      const handler = registeredHandlers.get('linkedin:startOAuth');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.auth_url).toBe('https://linkedin.com/oauth');
      expect(result.data.state).toBe('state-123');
    });

    // "service not available" test removed — plugin architecture guarantees services are provided

    it('should return error when OAuth flow fails', async () => {
      (mockLinkedinService as any).startOAuthFlow = vi.fn().mockResolvedValue({
        success: false,
        error: 'OAuth initiation failed',
      });

      const handler = registeredHandlers.get('linkedin:startOAuth');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('OAuth initiation failed');
    });
  });

  describe('linkedin:completeOAuth Handler', () => {
    it('should complete OAuth flow successfully', async () => {
      (mockLinkedinService as any).handleCallback = vi.fn().mockResolvedValue({
        success: true,
        data: {
          integration_id: 'int-123',
          email: 'user@example.com',
        },
      });

      const handler = registeredHandlers.get('linkedin:completeOAuth');
      const result = await handler.handler({
        code: 'auth-code-123',
        state: 'state-123',
      });

      expect(result.success).toBe(true);
      expect(result.data.authenticated).toBe(true);
      expect(result.data.email).toBe('user@example.com');
    });

    it('should return error when callback fails', async () => {
      (mockLinkedinService as any).handleCallback = vi.fn().mockResolvedValue({
        success: false,
        error: 'Invalid auth code',
      });

      const handler = registeredHandlers.get('linkedin:completeOAuth');
      const result = await handler.handler({
        code: 'bad-code',
        state: 'state-123',
      });

      expect(result.success).toBe(false);
      expect(result.error).toBe('Invalid auth code');
    });
  });

  describe('linkedin:disconnect Handler', () => {
    it('should disconnect when no integration found', async () => {
      (mockCtx as any).entityService.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      const handler = registeredHandlers.get('linkedin:disconnect');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(false);
      expect(result.data.reason).toBe('No integration found');
    });

    it('should disconnect and clean up tokens', async () => {
      const integration = { id: 'int-123' };
      const tokenSetting = { id: 'token-1' };

      (mockCtx as any).entityService.queryEntities = vi
        .fn()
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [integration] },
        })
        .mockResolvedValueOnce({
          success: true,
          data: { entities: [tokenSetting] },
        });

      (mockCtx as any).entityService.deleteEntity = vi
        .fn()
        .mockResolvedValue({ success: true });
      (mockCtx as any).entityService.updateEntity = vi
        .fn()
        .mockResolvedValue({ success: true });

      const handler = registeredHandlers.get('linkedin:disconnect');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(true);
      expect(result.data.integration_id).toBe('int-123');
      expect((mockCtx as any).entityService.deleteEntity).toHaveBeenCalledWith(
        'token-1'
      );
      expect((mockCtx as any).entityService.updateEntity).toHaveBeenCalledWith(
        'int-123',
        expect.objectContaining({ status: 'disconnected' })
      );
    });
  });

  describe('linkedin:getUserProfile Handler', () => {
    // "service not available" test removed — plugin architecture guarantees services are provided

    it('should return error when no connected integration', async () => {
      (mockCtx as any).entityService.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      const handler = registeredHandlers.get('linkedin:getUserProfile');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('No connected LinkedIn integration found');
    });

    it('should return user profile successfully', async () => {
      (mockCtx as any).entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [{ id: 'int-123' }] },
      });

      (mockLinkedinService as any).getProfile = vi.fn().mockResolvedValue({
        success: true,
        data: { name: 'John Doe', headline: 'Developer' },
      });

      const handler = registeredHandlers.get('linkedin:getUserProfile');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.name).toBe('John Doe');
    });
  });

  describe('linkedin:getConnections Handler', () => {
    it('should get connections with provided integration_id', async () => {
      (mockLinkedinService as any).getConnections = vi.fn().mockResolvedValue({
        success: true,
        data: [{ name: 'Jane Doe' }],
      });

      const handler = registeredHandlers.get('linkedin:getConnections');
      const result = await handler.handler({ integration_id: 'int-123' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([{ name: 'Jane Doe' }]);
    });

    it('should look up integration when no integration_id provided', async () => {
      (mockCtx as any).entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [{ id: 'int-456' }] },
      });

      (mockLinkedinService as any).getConnections = vi.fn().mockResolvedValue({
        success: true,
        data: [],
      });

      const handler = registeredHandlers.get('linkedin:getConnections');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect((mockLinkedinService as any).getConnections).toHaveBeenCalledWith(
        'int-456'
      );
    });

    it('should return error when no connected integration found', async () => {
      (mockCtx as any).entityService.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      const handler = registeredHandlers.get('linkedin:getConnections');
      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('No connected LinkedIn integration found');
    });
  });

  describe('linkedin:refreshConnection Handler', () => {
    it('should refresh connection successfully', async () => {
      (mockCtx as any).entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [{ id: 'int-123' }] },
      });

      (mockLinkedinService as any).refreshTokens = vi.fn().mockResolvedValue({
        success: true,
        data: { expires_at: '2026-12-31' },
      });

      const handler = registeredHandlers.get('linkedin:refreshConnection');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.refreshed).toBe(true);
      expect(result.data.expires_at).toBe('2026-12-31');
    });

    it('should return error when no connected integration', async () => {
      (mockCtx as any).entityService.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: { entities: [] } });

      const handler = registeredHandlers.get('linkedin:refreshConnection');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('No connected LinkedIn integration found');
    });
  });

  describe('linkedin:getApiPort Handler', () => {
    it('should return the current OAuth callback port', async () => {
      const handler = registeredHandlers.get('linkedin:getApiPort');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data).toHaveProperty('port');
      expect(typeof result.data.port).toBe('number');
    });
  });

  describe('linkedin:healthCheck Handler', () => {
    it('should return error when API server is not running (port 0)', async () => {
      // getOAuthCallbackPort returns 0 when server is not running
      const handler = registeredHandlers.get('linkedin:healthCheck');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('API server not running');
    });
  });

  describe('linkedin:getExtensionPath Handler', () => {
    it('should be registered with correct channel', () => {
      expect(registeredHandlers.has('linkedin:getExtensionPath')).toBe(true);
      expect(
        registeredHandlers.get('linkedin:getExtensionPath').rateLimit
          .maxRequests
      ).toBe(20);
    });
  });

  describe('linkedin:openExtensionFolder Handler', () => {
    it('should be registered with correct channel', () => {
      expect(registeredHandlers.has('linkedin:openExtensionFolder')).toBe(true);
      expect(
        registeredHandlers.get('linkedin:openExtensionFolder').rateLimit
          .maxRequests
      ).toBe(10);
    });

    it('should return resolved path in data on success', async () => {
      const handler = registeredHandlers.get(
        'linkedin:openExtensionFolder'
      ).handler;
      const result = await handler({});
      expect(result).toEqual({
        success: true,
        data: {
          path: '/Applications/PersonalFLOW.app/Contents/Resources/extensions/linkedin',
        },
      });
    });

    it('should return path in data even on openPath failure', async () => {
      // shell.openPath returns a non-empty error string on failure
      (mockCtx as any).electron.openPath.mockResolvedValueOnce(
        'No such file or directory'
      );
      const handler = registeredHandlers.get(
        'linkedin:openExtensionFolder'
      ).handler;
      const result = await handler({});
      expect(result.success).toBe(false);
      expect(result.error).toContain('No such file or directory');
      // Renderer needs the path so the user can still copy and paste it
      expect(result.data).toEqual({
        path: '/Applications/PersonalFLOW.app/Contents/Resources/extensions/linkedin',
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have high limits for status checks', () => {
      expect(
        registeredHandlers.get('linkedin:getStatus').rateLimit.maxRequests
      ).toBe(60);
    });

    it('should have strict limits for OAuth operations', () => {
      expect(
        registeredHandlers.get('linkedin:startOAuth').rateLimit.maxRequests
      ).toBe(5);
      expect(
        registeredHandlers.get('linkedin:completeOAuth').rateLimit.maxRequests
      ).toBe(5);
      expect(
        registeredHandlers.get('linkedin:disconnect').rateLimit.maxRequests
      ).toBe(5);
    });

    it('should have moderate limits for data operations', () => {
      expect(
        registeredHandlers.get('linkedin:getUserProfile').rateLimit.maxRequests
      ).toBe(20);
      expect(
        registeredHandlers.get('linkedin:getConnections').rateLimit.maxRequests
      ).toBe(10);
      expect(
        registeredHandlers.get('linkedin:refreshConnection').rateLimit
          .maxRequests
      ).toBe(10);
    });
  });
});
