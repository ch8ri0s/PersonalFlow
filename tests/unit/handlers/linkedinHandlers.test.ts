/**
 * LinkedIn IPC Handlers Unit Tests
 * Tests for LinkedIn integration IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerLinkedInHandlers } from '../../../src/plugins/linkedin/handlers/linkedinHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { LinkedInService } from '../../../src/plugins/linkedin/services/LinkedInService';
import type { PluginContext } from '../../../src/plugins/core/types';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

describe('LinkedIn IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockLinkedinService: LinkedInService;
  let mockCtx: PluginContext;
  let registeredHandlers: Map<string, any>;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

    mockLinkedinService = {
      startOAuthFlow: vi.fn(),
      handleCallback: vi.fn(),
      getProfile: vi.fn(),
      getConnections: vi.fn(),
      refreshTokens: vi.fn(),
      disconnect: vi.fn().mockResolvedValue({ success: true }),
    } as any;

    mockCtx = {
      entityService: {
        queryEntities: vi.fn(),
        deleteEntity: vi.fn(),
        updateEntity: vi.fn(),
      },
      secureStorage: {
        getPassword: vi.fn().mockResolvedValue(null),
        setPassword: vi.fn(),
        deletePassword: vi.fn(),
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
        onWindowFocus: vi.fn(() => () => {}),
      },
    } as any;

    registerLinkedInHandlers(factory, mockLinkedinService, mockCtx);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'linkedin:getStatus',
        'linkedin:startOAuth',
        'linkedin:completeOAuth',
        'linkedin:disconnect',
        'linkedin:getUserProfile',
        'linkedin:getConnections',
        'linkedin:refreshConnection',
        'linkedin:searchWithManualSelection',
        'linkedin:getApiPort',
        'linkedin:healthCheck',
        'linkedin:getExtensionPath',
        'linkedin:openExtensionFolder',
        'linkedin:getCaptureDiagnostics',
      ]);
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
        properties: {
          status: 'connected',
          user_email: 'test@example.com',
        },
      };

      (mockCtx as any).entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [integration] },
      });
      (mockCtx as any).secureStorage.getPassword = vi.fn().mockResolvedValue(
        JSON.stringify({
          access_token: 'token-abc',
          expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        })
      );

      const handler = registeredHandlers.get('linkedin:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(true);
      expect(result.data.authenticated).toBe(true);
      expect(result.data.integration_id).toBe('int-123');
    });

    it('does not treat a connected Integration with no keychain grant as connected', async () => {
      (mockCtx as any).entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'int-123',
              properties: { status: 'connected', user_email: 'a@b.com' },
            },
          ],
        },
      });
      (mockCtx as any).secureStorage.getPassword = vi
        .fn()
        .mockResolvedValue(null);

      const handler = registeredHandlers.get('linkedin:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.reason).toBe('Reconnect required');
    });

    it('does not treat a leftover disconnected Integration as connected', async () => {
      (mockCtx as any).entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: {
          entities: [
            {
              id: 'int-old',
              properties: { status: 'disconnected', user_email: 'a@b.com' },
            },
          ],
        },
      });

      const handler = registeredHandlers.get('linkedin:getStatus');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.authenticated).toBe(false);
      expect(result.data.reason).toBe('OAuth disconnected');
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

      (mockCtx as any).entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [integration] },
      });

      const handler = registeredHandlers.get('linkedin:disconnect');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(true);
      expect(result.data.integration_id).toBe('int-123');
      expect(mockLinkedinService.disconnect).toHaveBeenCalledWith('int-123');
      expect(
        (mockCtx as any).entityService.deleteEntity
      ).not.toHaveBeenCalled();
    });

    it('disconnects every leftover LinkedIn identity Integration', async () => {
      (mockCtx as any).entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: {
          entities: [{ id: 'int-new' }, { id: 'int-old' }],
        },
      });

      const handler = registeredHandlers.get('linkedin:disconnect');
      const result = await handler.handler();

      expect(result.success).toBe(true);
      expect(mockLinkedinService.disconnect).toHaveBeenCalledWith('int-new');
      expect(mockLinkedinService.disconnect).toHaveBeenCalledWith('int-old');
    });

    it('still disconnects the other Integrations when one fails', async () => {
      (mockCtx as any).entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: {
          entities: [{ id: 'int-new' }, { id: 'int-old' }],
        },
      });
      vi.mocked(mockLinkedinService.disconnect).mockImplementation(
        async (id: string) =>
          id === 'int-new'
            ? { success: false, error: 'Keychain locked' }
            : { success: true }
      );

      const handler = registeredHandlers.get('linkedin:disconnect');
      const result = await handler.handler();

      expect(result).toEqual({ success: false, error: 'Keychain locked' });
      expect(mockLinkedinService.disconnect).toHaveBeenCalledWith('int-old');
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

  describe('linkedin:openExtensionFolder Handler', () => {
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
});
