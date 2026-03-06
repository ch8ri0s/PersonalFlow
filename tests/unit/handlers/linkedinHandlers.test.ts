/**
 * LinkedIn IPC Handlers Unit Tests
 * Tests for LinkedIn integration IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerLinkedInHandlers } from '../../../src/electron/handlers/migrated/linkedinHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

describe('LinkedIn IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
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

    mockServices = {
      linkedInService: {
        startOAuthFlow: vi.fn(),
        handleCallback: vi.fn(),
        getProfile: vi.fn(),
        getConnections: vi.fn(),
        refreshTokens: vi.fn(),
      },
      kgEntityService: {
        queryEntities: vi.fn(),
        deleteEntity: vi.fn(),
        updateEntity: vi.fn(),
      },
    } as any;

    registerLinkedInHandlers(factory, mockServices);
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
    it('should return not connected when service is unavailable', async () => {
      const noServiceServices = { kgEntityService: undefined } as any;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerLinkedInHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('linkedin:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.reason).toBe('Service not available');
    });

    it('should return not connected when no integration exists', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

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

      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: [integration] })
        // Token validity check
        .mockResolvedValueOnce({
          success: true,
          data: [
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
      (mockServices.linkedInService as any).startOAuthFlow = vi
        .fn()
        .mockResolvedValue({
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

    it('should return error when service is not available', async () => {
      const noServiceServices = {} as any;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerLinkedInHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('linkedin:startOAuth');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('LinkedIn service not available');
    });

    it('should return error when OAuth flow fails', async () => {
      (mockServices.linkedInService as any).startOAuthFlow = vi
        .fn()
        .mockResolvedValue({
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
      (mockServices.linkedInService as any).handleCallback = vi
        .fn()
        .mockResolvedValue({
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
      (mockServices.linkedInService as any).handleCallback = vi
        .fn()
        .mockResolvedValue({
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
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('linkedin:disconnect');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(false);
      expect(result.data.reason).toBe('No integration found');
    });

    it('should disconnect and clean up tokens', async () => {
      const integration = { id: 'int-123' };
      const tokenSetting = { id: 'token-1' };

      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValueOnce({ success: true, data: [integration] })
        .mockResolvedValueOnce({ success: true, data: [tokenSetting] });

      mockServices.kgEntityService!.deleteEntity = vi
        .fn()
        .mockResolvedValue({ success: true });
      mockServices.kgEntityService!.updateEntity = vi
        .fn()
        .mockResolvedValue({ success: true });

      const handler = registeredHandlers.get('linkedin:disconnect');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(true);
      expect(result.data.integration_id).toBe('int-123');
      expect(mockServices.kgEntityService!.deleteEntity).toHaveBeenCalledWith(
        'token-1'
      );
      expect(mockServices.kgEntityService!.updateEntity).toHaveBeenCalledWith(
        'int-123',
        expect.objectContaining({ status: 'disconnected' })
      );
    });
  });

  describe('linkedin:getUserProfile Handler', () => {
    it('should return error when service is not available', async () => {
      const noServiceServices = {} as any;
      const localHandlers = new Map<string, any>();
      const localFactory = {
        register: vi.fn((config: any) => {
          localHandlers.set(config.channel, config);
        }),
      } as any;

      registerLinkedInHandlers(localFactory, noServiceServices);

      const handler = localHandlers.get('linkedin:getUserProfile');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('LinkedIn service not available');
    });

    it('should return error when no connected integration', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('linkedin:getUserProfile');
      const result = await handler.handler();

      expect(result.success).toBe(false);
      expect(result.error).toBe('No connected LinkedIn integration found');
    });

    it('should return user profile successfully', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'int-123' }],
      });

      (mockServices.linkedInService as any).getProfile = vi
        .fn()
        .mockResolvedValue({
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
      (mockServices.linkedInService as any).getConnections = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [{ name: 'Jane Doe' }],
        });

      const handler = registeredHandlers.get('linkedin:getConnections');
      const result = await handler.handler({ integration_id: 'int-123' });

      expect(result.success).toBe(true);
      expect(result.data).toEqual([{ name: 'Jane Doe' }]);
    });

    it('should look up integration when no integration_id provided', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'int-456' }],
      });

      (mockServices.linkedInService as any).getConnections = vi
        .fn()
        .mockResolvedValue({
          success: true,
          data: [],
        });

      const handler = registeredHandlers.get('linkedin:getConnections');
      const result = await handler.handler({});

      expect(result.success).toBe(true);
      expect(
        (mockServices.linkedInService as any).getConnections
      ).toHaveBeenCalledWith('int-456');
    });

    it('should return error when no connected integration found', async () => {
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

      const handler = registeredHandlers.get('linkedin:getConnections');
      const result = await handler.handler({});

      expect(result.success).toBe(false);
      expect(result.error).toBe('No connected LinkedIn integration found');
    });
  });

  describe('linkedin:refreshConnection Handler', () => {
    it('should refresh connection successfully', async () => {
      mockServices.kgEntityService!.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: [{ id: 'int-123' }],
      });

      (mockServices.linkedInService as any).refreshTokens = vi
        .fn()
        .mockResolvedValue({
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
      mockServices.kgEntityService!.queryEntities = vi
        .fn()
        .mockResolvedValue({ success: true, data: [] });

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
