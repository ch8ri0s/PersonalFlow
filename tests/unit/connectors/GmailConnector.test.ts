/**
 * GmailConnector Unit Tests
 * Tests Gmail connector wrapper implementation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GmailConnector } from '../../../src/plugins/gmail/GmailConnector';
import type { GmailService } from '../../../src/plugins/gmail/services/GmailService';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
  ConsentGatedError,
} from '../../../src/services/kg/privacy/consentInterlock';

// Mock GmailService instance — passed directly to GmailConnector constructor
const mockGmailServiceInstance = {
  startOAuthFlow: vi.fn(),
  handleOAuthCallback: vi.fn(),
  isAuthenticated: vi.fn(),
  checkConsent: vi.fn(),
  isConnected: vi.fn(),
  getMessages: vi.fn(),
  getContacts: vi.fn(),
  disconnect: vi.fn(),
} as unknown as GmailService;

describe('GmailConnector', () => {
  let connector: GmailConnector;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGmailServiceInstance.checkConsent.mockResolvedValue(null);
    connector = new GmailConnector(mockGmailServiceInstance);
  });

  describe('metadata', () => {
    it('should have correct metadata', () => {
      expect(connector.metadata).toMatchObject({
        name: 'gmail',
        displayName: 'Gmail',
        description: expect.any(String),
        sourceType: 'email',
        authMethod: 'oauth2',
        version: '2.0.0',
      });
    });

    it('should have correct required credentials', () => {
      // Google Desktop app OAuth requires both client_id and client_secret (despite RFC 8252)
      expect(connector.metadata.requiredCredentials).toEqual([
        'client_id',
        'client_secret',
      ]);
    });

    it('should have correct capabilities', () => {
      expect(connector.metadata.capabilities).toMatchObject({
        supportsIncrementalSync: true,
        supportsRealTimeSync: true,
        supportsBidirectionalSync: false,
        supportsPagination: true,
        supportsRemoteSearch: true,
        hasRateLimits: true,
      });
    });
  });

  describe('validate', () => {
    it('should validate correct configuration', async () => {
      const config = {
        connectorName: 'gmail',
        credentials: {
          client_id: 'test-client-id',
          client_secret: 'test-client-secret',
        },
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('should fail validation with missing credentials', async () => {
      const config = {
        connectorName: 'gmail',
        credentials: {} as Record<string, string>,
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Missing required credential: client_id');
      expect(result.errors).toContain(
        'Missing required credential: client_secret'
      );
    });

    it('should fail validation with empty credentials', async () => {
      const config = {
        connectorName: 'gmail',
        credentials: {
          client_id: '',
        },
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(false);
      expect(result.errors!.length).toBeGreaterThan(0);
    });
  });

  describe('authenticate', () => {
    it('should start OAuth flow with valid credentials', async () => {
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'test-client-secret',
        redirect_uri: 'http://localhost:3000/callback',
      };

      mockGmailServiceInstance.startOAuthFlow.mockResolvedValue({
        success: true,
        data: {
          auth_url: 'https://accounts.google.com/oauth',
          state: 'random-state-token',
          integration_id: 'integration-123',
        },
      });

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(true);
      // Source returns authenticated: false (not fully authenticated until callback completes)
      expect(result.data?.authenticated).toBe(false);
      expect(result.data?.metadata).toMatchObject({
        auth_url: 'https://accounts.google.com/oauth',
        state: 'random-state-token',
        integration_id: 'integration-123',
      });
      expect(mockGmailServiceInstance.startOAuthFlow).toHaveBeenCalledWith({
        client_id: 'test-client-id',
        client_secret: 'test-client-secret',
        redirect_uri: 'http://localhost:3000/callback',
      });
    });

    it('should fail authentication when OAuth flow fails', async () => {
      const credentials = {
        client_id: 'test-client-id',
        redirect_uri: 'http://localhost:3000/callback',
      };

      mockGmailServiceInstance.startOAuthFlow.mockResolvedValue({
        success: false,
        error: 'OAuth flow failed',
      });

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(false);
      expect(result.error).toBe('OAuth flow failed');
    });

    it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE])(
      'preserves a %s refusal from the Gmail service',
      async (code) => {
        mockGmailServiceInstance.startOAuthFlow.mockResolvedValue({
          success: false,
          error: 'Consent refused',
          code,
        });

        await expect(connector.authenticate({})).resolves.toMatchObject({
          success: false,
          error: 'Consent refused',
          code,
        });
      }
    );

    it('should handle OAuth flow errors', async () => {
      const credentials = {
        client_id: 'test-client-id',
        redirect_uri: 'http://localhost:3000/callback',
      };

      mockGmailServiceInstance.startOAuthFlow.mockResolvedValue({
        success: false,
        error: 'OAuth flow failed',
      });

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(false);
      expect(result.error).toBe('OAuth flow failed');
    });

    it('should handle thrown errors during authentication', async () => {
      const credentials = {
        client_id: 'test-client-id',
        redirect_uri: 'http://localhost:3000/callback',
      };

      mockGmailServiceInstance.startOAuthFlow.mockRejectedValue(
        new Error('Service initialization failed')
      );

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Service initialization failed');
    });
  });

  describe('authenticate — thrown consent error (DW-320)', () => {
    it('keeps the code of a thrown ConsentGatedError', async () => {
      mockGmailServiceInstance.startOAuthFlow.mockRejectedValue(
        new ConsentGatedError(CONSENT_UNAVAILABLE_CODE, 'store down')
      );

      const result = await connector.authenticate({
        client_id: 'id',
        client_secret: 'secret',
      });

      expect(result).toEqual({
        success: false,
        error: 'store down',
        code: CONSENT_UNAVAILABLE_CODE,
      });
    });
  });

  describe('isAuthenticated', () => {
    it('should check authentication status', async () => {
      mockGmailServiceInstance.isAuthenticated.mockResolvedValue(true);

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(true);
      expect(mockGmailServiceInstance.isAuthenticated).toHaveBeenCalledWith(
        'integration-123'
      );
    });

    it('should return false when not authenticated', async () => {
      mockGmailServiceInstance.isAuthenticated.mockResolvedValue(false);

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(false);
    });

    it('returns false while consent is refused, without reading credentials', async () => {
      mockGmailServiceInstance.checkConsent.mockResolvedValue({
        code: CONSENT_REQUIRED_CODE,
        error: 'refused',
      });
      mockGmailServiceInstance.isAuthenticated.mockResolvedValue(true);

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(false);
      expect(mockGmailServiceInstance.isAuthenticated).not.toHaveBeenCalled();
    });

    it('returns false when the consent gate throws', async () => {
      mockGmailServiceInstance.checkConsent.mockRejectedValue(
        new ConsentGatedError(CONSENT_REQUIRED_CODE, 'consent withdrawn')
      );

      await expect(connector.isAuthenticated('integration-123')).resolves.toBe(
        false
      );
    });

    it('should return false on error', async () => {
      mockGmailServiceInstance.isAuthenticated.mockRejectedValue(
        new Error('Auth check failed')
      );

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(false);
    });
  });

  describe('testConnection', () => {
    it('should test connection successfully', async () => {
      // testConnection in BaseDataConnector calls isAuthenticated internally
      mockGmailServiceInstance.isAuthenticated.mockResolvedValue(true);

      const result = await connector.testConnection('integration-123');

      expect(result.success).toBe(true);
      expect(result.data?.healthy).toBe(true);
      expect(result.data?.message).toBe('Connection successful');
      expect(result.data?.responseTime).toEqual(expect.any(Number));
    });

    it('should handle connection test failure', async () => {
      mockGmailServiceInstance.isAuthenticated.mockResolvedValue(false);

      const result = await connector.testConnection('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Not authenticated');
      expect(result.data?.healthy).toBe(false);
    });

    // DW-320 — a withdrawn or unreadable consent is reported before any
    // credential read.
    it.each([CONSENT_REQUIRED_CODE, CONSENT_UNAVAILABLE_CODE])(
      'returns the %s refusal without reading credentials',
      async (code) => {
        mockGmailServiceInstance.checkConsent.mockResolvedValue({
          code,
          error: 'refused',
        });
        mockGmailServiceInstance.isAuthenticated.mockResolvedValue(true);

        const result = await connector.testConnection('integration-123');

        expect(result).toMatchObject({
          success: false,
          error: 'refused',
          code,
          data: { healthy: false, message: 'refused' },
        });
        expect(mockGmailServiceInstance.isAuthenticated).not.toHaveBeenCalled();
      }
    );

    it('keeps the code of a thrown consent error from the gate', async () => {
      mockGmailServiceInstance.checkConsent.mockRejectedValue(
        new ConsentGatedError(CONSENT_UNAVAILABLE_CODE, 'store down')
      );

      const result = await connector.testConnection('integration-123');

      expect(result).toMatchObject({
        success: false,
        error: 'store down',
        code: CONSENT_UNAVAILABLE_CODE,
        data: { healthy: false, error: 'store down' },
      });
    });

    it('reports a plain gate failure without a code', async () => {
      mockGmailServiceInstance.checkConsent.mockRejectedValue(
        new Error('boom')
      );

      const result = await connector.testConnection('integration-123');

      expect(result).toMatchObject({ success: false, error: 'boom' });
      expect(result).not.toHaveProperty('code');
    });

    it('reads consent once when allowed, then the auth status', async () => {
      // A second gate read that refuses would turn this into a codeless
      // 'Not authenticated'; reading once keeps the answer consistent.
      mockGmailServiceInstance.checkConsent
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ code: CONSENT_REQUIRED_CODE, error: 'x' });
      mockGmailServiceInstance.isAuthenticated.mockResolvedValue(true);

      const result = await connector.testConnection('integration-123');

      expect(result.success).toBe(true);
      expect(result.data?.healthy).toBe(true);
      expect(mockGmailServiceInstance.checkConsent).toHaveBeenCalledTimes(1);
    });
  });

  describe('fetchData', () => {
    it('should fetch emails with valid options', async () => {
      const options = {
        integrationId: 'integration-123',
        limit: 50,
      };

      mockGmailServiceInstance.getMessages.mockResolvedValue({
        success: true,
        data: [
          { id: 'msg1', snippet: 'Test email 1' },
          { id: 'msg2', snippet: 'Test email 2' },
        ],
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(true);
      expect(result.data?.items).toHaveLength(2);
      expect(result.data?.hasMore).toBe(false);
      expect(result.data?.itemCount).toBe(2);
      expect(mockGmailServiceInstance.getMessages).toHaveBeenCalledWith(
        'integration-123',
        undefined
      );
    });

    it('should validate sync options', async () => {
      const invalidOptions = {
        integrationId: '',
        limit: -10,
      };

      const result = await connector.fetchData(invalidOptions);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should pass query to getMessages', async () => {
      const options = {
        integrationId: 'integration-123',
        limit: 50,
        query: { q: 'from:sender@example.com' },
      };

      mockGmailServiceInstance.getMessages.mockResolvedValue({
        success: true,
        data: [{ id: 'msg3', snippet: 'Filtered result' }],
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(true);
      expect(mockGmailServiceInstance.getMessages).toHaveBeenCalledWith(
        'integration-123',
        'from:sender@example.com'
      );
    });

    it('should handle fetch failure', async () => {
      const options = {
        integrationId: 'integration-123',
      };

      mockGmailServiceInstance.getMessages.mockResolvedValue({
        success: false,
        error: 'Failed to fetch messages',
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch messages');
    });

    it('keeps the code of a thrown consent error (DW-320)', async () => {
      mockGmailServiceInstance.getMessages.mockRejectedValue(
        new ConsentGatedError(CONSENT_REQUIRED_CODE, 'consent withdrawn')
      );

      const result = await connector.fetchData({
        integrationId: 'integration-123',
      });

      expect(result).toEqual({
        success: false,
        error: 'consent withdrawn',
        code: CONSENT_REQUIRED_CODE,
      });
    });
  });

  describe('extractContacts', () => {
    it('should return empty array when not connected', async () => {
      // extractContacts checks isConnected() first; if not connected, returns []
      mockGmailServiceInstance.isConnected.mockResolvedValue(false);

      const emailData = [
        {
          from: { email: 'john@example.com', name: 'John Doe' },
          to: [{ email: 'jane@example.com', name: 'Jane Smith' }],
        },
      ];

      const contacts = await connector.extractContacts(emailData);

      expect(contacts).toHaveLength(0);
    });

    it('should handle empty data', async () => {
      mockGmailServiceInstance.isConnected.mockResolvedValue(false);

      const contacts = await connector.extractContacts([]);

      expect(contacts).toHaveLength(0);
    });

    it('should return empty array even when connected (not yet implemented)', async () => {
      // Source implementation returns [] with a log message even when connected
      mockGmailServiceInstance.isConnected.mockResolvedValue(true);

      const emailData = [
        {
          from: { email: 'john@example.com', name: 'John Doe' },
        },
      ];

      const contacts = await connector.extractContacts(emailData);

      expect(contacts).toHaveLength(0);
    });
  });

  describe('extractInteractions', () => {
    it('should extract email interactions', async () => {
      const emailData = [
        {
          id: 'msg1',
          threadId: 'thread1',
          snippet: 'This is a test email',
          labelIds: ['INBOX'],
        },
      ];

      const interactions = await connector.extractInteractions(emailData);

      expect(interactions).toHaveLength(1);
      expect(interactions[0]).toMatchObject({
        type: 'email',
        snippet: 'This is a test email',
        source: 'gmail',
        externalId: 'msg1',
      });
      // subject is set to message.snippet in the source
      expect(interactions[0].subject).toBe('This is a test email');
      expect(interactions[0].metadata).toMatchObject({
        threadId: 'thread1',
        labelIds: ['INBOX'],
      });
    });

    it('should handle empty data', async () => {
      const interactions = await connector.extractInteractions([]);

      expect(interactions).toHaveLength(0);
    });

    it('should skip messages without id', async () => {
      const emailData = [
        { threadId: 'thread1', snippet: 'No ID message' },
        { id: 'msg2', threadId: 'thread2', snippet: 'Has ID' },
      ];

      const interactions = await connector.extractInteractions(emailData);

      expect(interactions).toHaveLength(1);
      expect(interactions[0].externalId).toBe('msg2');
    });

    it('should include participants array', async () => {
      const emailData = [
        {
          id: 'msg1',
          threadId: 'thread1',
          snippet: 'Test',
        },
      ];

      const interactions = await connector.extractInteractions(emailData);

      expect(interactions[0].participants).toBeDefined();
      // Source sets participants to [] (would extract from message headers)
      expect(interactions[0].participants).toEqual([]);
    });
  });

  describe('disconnect', () => {
    it('should disconnect successfully', async () => {
      mockGmailServiceInstance.disconnect.mockResolvedValue({
        success: true,
      });

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(true);
      expect(mockGmailServiceInstance.disconnect).toHaveBeenCalledWith(
        'integration-123'
      );
    });

    it('should handle disconnect errors', async () => {
      mockGmailServiceInstance.disconnect.mockResolvedValue({
        success: false,
        error: 'Failed to revoke tokens',
      });

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to revoke tokens');
    });

    it('should handle thrown errors during disconnect', async () => {
      mockGmailServiceInstance.disconnect.mockRejectedValue(
        new Error('Unexpected disconnect error')
      );

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Unexpected disconnect error');
    });
  });

  describe('disconnect — thrown consent error (DW-320)', () => {
    it('keeps the code of a thrown ConsentGatedError', async () => {
      mockGmailServiceInstance.disconnect.mockRejectedValue(
        new ConsentGatedError(CONSENT_REQUIRED_CODE, 'consent withdrawn')
      );

      const result = await connector.disconnect('integration-123');

      expect(result.code).toBe(CONSENT_REQUIRED_CODE);
    });
  });

  describe('getRateLimitInfo', () => {
    it('should return rate limit information', async () => {
      const result = await connector.getRateLimitInfo('integration-123');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        remaining: expect.any(Number),
        limit: expect.any(Number),
        resetAt: expect.any(Date),
      });
    });

    it('should reflect Gmail API quota limits', async () => {
      const result = await connector.getRateLimitInfo('integration-123');

      // Gmail has specific quota limits: 250 per user per second
      expect(result.data?.limit).toBe(250);
      expect(result.data?.remaining).toBe(250);
      expect(result.data?.window).toBe('1s');
    });
  });
});
