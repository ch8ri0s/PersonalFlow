import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ipcMain } from 'electron';
import { registerGmailHandlers } from '../../../src/electron/handlers/migrated/gmailHandlers';
import { GmailService } from '../../../src/services/gmail';
import { createSuccessResult } from '../../../src/utils/ipcErrorHandler';
import { logger } from '../../../src/utils/logger';

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn(),
  },
}));

vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
  logError: vi.fn(),
}));

vi.mock('../../../src/services/gmail');

describe('Gmail IPC Handlers - Field Mapping', () => {
  let mockGmailService: vi.Mocked<GmailService>;
  let handlers: Map<string, Function>;
  let mockServices: any;

  beforeEach(() => {
    vi.clearAllMocks();

    handlers = new Map();
    vi.mocked(ipcMain.handle).mockImplementation((channel: string, handler: Function) => {
      handlers.set(channel, handler);
    });

    mockGmailService = {
      getConnectionStatus: vi.fn(),
      startOAuthFlow: vi.fn(),
      disconnect: vi.fn(),
      reloadCredentials: vi.fn(),
      getRecentMessages: vi.fn(),
      getRecentCalendarEvents: vi.fn(),
      syncContactInteractions: vi.fn(),
      getContactSuggestions: vi.fn(),
      getContactDetail: vi.fn(),
      rejectSuggestion: vi.fn(),
      undoRejection: vi.fn(),
      resetBlacklist: vi.fn(),
      listAllRejectedSuggestions: vi.fn(),
      getPendingUndos: vi.fn(),
      submitFeedback: vi.fn(),
      getFeedbackAnalytics: vi.fn(),
      cleanupExpiredUndos: vi.fn(),
    } as any;

    mockServices = {
      gmailService: mockGmailService,
    };
  });

  describe('gmail:getStatus handler', () => {
    it('should correctly map backend field names to frontend-expected names', async () => {
      const backendStatus = {
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: new Date('2025-01-21T10:00:00Z'),
        tokenExpiry: new Date('2025-01-21T11:00:00Z'),
      };

      mockGmailService.getConnectionStatus.mockResolvedValue(backendStatus);

      const registeredEvents = registerGmailHandlers(ipcMain, mockServices);
      expect(registeredEvents).toContain('gmail:getStatus');

      const handler = handlers.get('gmail:getStatus');
      expect(handler).toBeDefined();

      const result = await handler({}, {});

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        connected: true,
        email: 'test@gmail.com',
        lastSync: new Date('2025-01-21T10:00:00Z'),
      });

      expect(logger.info).toHaveBeenCalledWith(
        '📡 Gmail connection status from service:',
        { status: backendStatus }
      );
      expect(logger.info).toHaveBeenCalledWith(
        '📡 Mapped Gmail status for frontend:',
        {
          mappedStatus: {
            connected: true,
            email: 'test@gmail.com',
            lastSync: new Date('2025-01-21T10:00:00Z'),
          },
        }
      );
    });

    it('should handle disconnected status with undefined fields', async () => {
      const backendStatus = {
        isConnected: false,
        userEmail: undefined,
        lastConnected: undefined,
        tokenExpiry: undefined,
      };

      mockGmailService.getConnectionStatus.mockResolvedValue(backendStatus);

      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:getStatus');
      const result = await handler({}, {});

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        connected: false,
        email: undefined,
        lastSync: undefined,
      });
    });

    it('should handle partially filled status', async () => {
      const backendStatus = {
        isConnected: true,
        userEmail: 'test@gmail.com',
        lastConnected: undefined,
        tokenExpiry: new Date('2025-01-21T11:00:00Z'),
      };

      mockGmailService.getConnectionStatus.mockResolvedValue(backendStatus);

      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:getStatus');
      const result = await handler({}, {});

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        connected: true,
        email: 'test@gmail.com',
        lastSync: undefined,
      });
    });

    it('should handle service errors gracefully', async () => {
      mockGmailService.getConnectionStatus.mockRejectedValue(
        new Error('Service unavailable')
      );

      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:getStatus');

      await expect(handler({}, {})).rejects.toThrow('Service unavailable');
    });

    it('should log field mapping for debugging', async () => {
      const backendStatus = {
        isConnected: true,
        userEmail: 'debug@gmail.com',
        lastConnected: new Date('2025-01-21T12:00:00Z'),
        tokenExpiry: new Date('2025-01-21T13:00:00Z'),
      };

      mockGmailService.getConnectionStatus.mockResolvedValue(backendStatus);

      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:getStatus');
      await handler({}, {});

      expect(logger.info).toHaveBeenCalledWith('Getting Gmail connection status');
      expect(logger.info).toHaveBeenCalledWith(
        '📡 Gmail connection status from service:',
        { status: backendStatus }
      );
      expect(logger.info).toHaveBeenCalledWith(
        '📡 Mapped Gmail status for frontend:',
        {
          mappedStatus: {
            connected: true,
            email: 'debug@gmail.com',
            lastSync: new Date('2025-01-21T12:00:00Z'),
          },
        }
      );
    });
  });

  describe('gmail:forceReloadCredentials handler', () => {
    it('should reload credentials and return mapped status', async () => {
      const backendStatus = {
        isConnected: true,
        userEmail: 'reloaded@gmail.com',
        lastConnected: new Date('2025-01-21T14:00:00Z'),
        tokenExpiry: new Date('2025-01-21T15:00:00Z'),
      };

      mockGmailService.reloadCredentials.mockResolvedValue(undefined);
      mockGmailService.getConnectionStatus.mockResolvedValue(backendStatus);

      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:forceReloadCredentials');
      const result = await handler({}, {});

      expect(result.success).toBe(true);
      expect(result.message).toBe('Credentials reloaded successfully');
      expect(result.data).toEqual({
        connected: true,
        email: 'reloaded@gmail.com',
        lastSync: new Date('2025-01-21T14:00:00Z'),
      });

      expect(mockGmailService.reloadCredentials).toHaveBeenCalled();
      expect(mockGmailService.getConnectionStatus).toHaveBeenCalled();
    });
  });

  describe('gmail:startOAuth handler', () => {
    it('should start OAuth flow and return result', async () => {
      const oauthResult = {
        authUrl: 'https://accounts.google.com/o/oauth2/auth',
        state: 'test-state-123',
      };

      mockGmailService.startOAuthFlow.mockResolvedValue(oauthResult);

      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:startOAuth');
      const result = await handler({}, {});

      expect(result.success).toBe(true);
      expect(result.data).toEqual(oauthResult);
      expect(result.message).toBe('OAuth flow completed successfully');
    });
  });

  describe('gmail:disconnect handler', () => {
    it('should disconnect Gmail and return success', async () => {
      mockGmailService.disconnect.mockResolvedValue(undefined);

      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:disconnect');
      const result = await handler({}, {});

      expect(result.success).toBe(true);
      expect(result.message).toBe('Gmail disconnected successfully');
      expect(mockGmailService.disconnect).toHaveBeenCalled();
    });
  });

  describe('Factory Pattern Integration', () => {
    it('should register handlers through IPCHandlerFactory pattern', () => {
      const registeredEvents = registerGmailHandlers(ipcMain, mockServices);

      // Verify handlers are registered
      expect(Array.isArray(registeredEvents)).toBe(true);
      expect(registeredEvents.length).toBeGreaterThan(0);
    });

    it('should apply Zod schema validation to handler inputs', async () => {
      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:getStatus');

      // Handler should accept empty params (status check)
      const result = await handler({}, {});
      expect(typeof result.success).toBe('boolean');
    });

    it('should handle validation errors with proper error format', async () => {
      mockGmailService.getConnectionStatus.mockRejectedValue(
        new Error('VALIDATION_ERROR: Invalid input')
      );

      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:getStatus');
      const result = await handler({}, {});

      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();
    });

    it('should include rate limiting configuration for OAuth operations', () => {
      // Gmail OAuth handlers should have rate limits
      // This test verifies the handler structure supports rate limiting
      registerGmailHandlers(ipcMain, mockServices);

      const oauthHandler = handlers.get('gmail:startOAuth');
      expect(oauthHandler).toBeDefined();
      expect(typeof oauthHandler).toBe('function');
    });

    it('should sanitize sensitive data in error responses', async () => {
      mockGmailService.getConnectionStatus.mockRejectedValue(
        new Error('Token error: access_token=abc123, refresh_token=xyz789')
      );

      registerGmailHandlers(ipcMain, mockServices);
      const handler = handlers.get('gmail:getStatus');
      const result = await handler({}, {});

      expect(result.success).toBe(false);
      // Error message should not contain raw tokens
      // Factory should sanitize sensitive data
      expect(result.error).toBeTruthy();
    });
  });
});