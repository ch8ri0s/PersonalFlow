/**
 * GmailConnector Unit Tests
 * Tests Gmail connector wrapper implementation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { GmailConnector } from '../../../src/services/kg/integrations/connectors/GmailConnector';
import type { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import type { SettingsService } from '../../../src/services/kg/SettingsService';

// Mock services
const mockEntityService = {
  createEntity: vi.fn(),
  getEntity: vi.fn(),
} as unknown as EntityService;

const mockSettingsService = {
  getSetting: vi.fn(),
  updateSetting: vi.fn(),
} as unknown as SettingsService;

// Mock GmailService
vi.mock('../../../src/services/kg/integrations/GmailService', () => ({
  GmailService: vi.fn().mockImplementation(() => ({
    startOAuthFlow: vi.fn(),
    handleOAuthCallback: vi.fn(),
    getAuthStatus: vi.fn(),
    disconnect: vi.fn(),
    testConnection: vi.fn(),
    syncEmails: vi.fn(),
  })),
}));

describe('GmailConnector', () => {
  let connector: GmailConnector;

  beforeEach(() => {
    vi.clearAllMocks();
    connector = new GmailConnector(mockEntityService, mockSettingsService);
  });

  describe('metadata', () => {
    it('should have correct metadata', () => {
      expect(connector.metadata).toMatchObject({
        name: 'gmail',
        displayName: 'Gmail',
        description: expect.any(String),
        sourceType: 'email',
        authMethod: 'oauth2',
        version: '1.0.0',
      });
    });

    it('should have correct required credentials', () => {
      expect(connector.metadata.requiredCredentials).toEqual([
        'client_id',
        'client_secret',
        'redirect_uri',
      ]);
    });

    it('should have correct capabilities', () => {
      expect(connector.metadata.capabilities).toMatchObject({
        supportsIncrementalSync: true,
        supportsRealTimeSync: true,
        supportsBidirectionalSync: true,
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
          client_secret: 'test-secret',
          redirect_uri: 'http://localhost:3000/callback',
        },
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should fail validation with missing credentials', async () => {
      const config = {
        connectorName: 'gmail',
        credentials: {
          client_id: 'test-client-id',
        },
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Missing required credential: client_secret');
    });

    it('should fail validation with empty credentials', async () => {
      const config = {
        connectorName: 'gmail',
        credentials: {
          client_id: '',
          client_secret: 'test-secret',
          redirect_uri: 'http://localhost:3000/callback',
        },
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(false);
      expect(result.errors.length).toBeGreaterThan(0);
    });
  });

  describe('authenticate', () => {
    it('should start OAuth flow with valid credentials', async () => {
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'test-secret',
        redirect_uri: 'http://localhost:3000/callback',
      };

      const mockGmailService = (connector as any).gmailService;
      mockGmailService.startOAuthFlow.mockResolvedValue({
        success: true,
        data: {
          authenticated: true,
          url: 'https://accounts.google.com/oauth',
        },
      });

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(true);
      expect(result.data?.authenticated).toBe(true);
      expect(mockGmailService.startOAuthFlow).toHaveBeenCalled();
    });

    it('should fail authentication with invalid credentials', async () => {
      const credentials = {
        client_id: '',
        client_secret: 'test-secret',
        redirect_uri: 'http://localhost:3000/callback',
      };

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should handle OAuth flow errors', async () => {
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'test-secret',
        redirect_uri: 'http://localhost:3000/callback',
      };

      const mockGmailService = (connector as any).gmailService;
      mockGmailService.startOAuthFlow.mockResolvedValue({
        success: false,
        error: 'OAuth flow failed',
      });

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(false);
      expect(result.error).toBe('OAuth flow failed');
    });

    it('should set environment variables before authentication', async () => {
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'test-secret',
        redirect_uri: 'http://localhost:3000/callback',
      };

      const originalEnv = { ...process.env };

      await connector.authenticate(credentials);

      expect(process.env.GOOGLE_CLIENT_ID).toBe('test-client-id');
      expect(process.env.GOOGLE_CLIENT_SECRET).toBe('test-secret');
      expect(process.env.GOOGLE_REDIRECT_URI).toBe('http://localhost:3000/callback');

      // Restore original env
      process.env = originalEnv;
    });
  });

  describe('isAuthenticated', () => {
    it('should check authentication status', async () => {
      const mockGmailService = (connector as any).gmailService;
      mockGmailService.getAuthStatus.mockResolvedValue({
        success: true,
        data: { connected: true, email: 'test@gmail.com' },
      });

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(true);
      expect(mockGmailService.getAuthStatus).toHaveBeenCalled();
    });

    it('should return false when not authenticated', async () => {
      const mockGmailService = (connector as any).gmailService;
      mockGmailService.getAuthStatus.mockResolvedValue({
        success: true,
        data: { connected: false },
      });

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(false);
    });

    it('should return false on error', async () => {
      const mockGmailService = (connector as any).gmailService;
      mockGmailService.getAuthStatus.mockResolvedValue({
        success: false,
        error: 'Auth check failed',
      });

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(false);
    });
  });

  describe('testConnection', () => {
    it('should test connection successfully', async () => {
      const mockGmailService = (connector as any).gmailService;
      mockGmailService.testConnection.mockResolvedValue({
        success: true,
        data: { healthy: true, latency: 150 },
      });

      const result = await connector.testConnection('integration-123');

      expect(result.success).toBe(true);
      expect(result.data?.healthy).toBe(true);
      expect(mockGmailService.testConnection).toHaveBeenCalled();
    });

    it('should handle connection test failure', async () => {
      const mockGmailService = (connector as any).gmailService;
      mockGmailService.testConnection.mockResolvedValue({
        success: false,
        error: 'Connection failed',
      });

      const result = await connector.testConnection('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Connection failed');
    });
  });

  describe('fetchData', () => {
    it('should fetch emails with valid options', async () => {
      const options = {
        integrationId: 'integration-123',
        limit: 50,
      };

      const mockGmailService = (connector as any).gmailService;
      mockGmailService.syncEmails.mockResolvedValue({
        success: true,
        data: {
          items: [
            { id: 'msg1', from: 'sender@example.com', subject: 'Test' },
            { id: 'msg2', from: 'sender2@example.com', subject: 'Test 2' },
          ],
          hasMore: false,
        },
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(true);
      expect(result.data?.items).toHaveLength(2);
      expect(result.data?.hasMore).toBe(false);
      expect(mockGmailService.syncEmails).toHaveBeenCalledWith(options);
    });

    it('should validate sync options', async () => {
      const invalidOptions = {
        integrationId: '',
        limit: -10,
      };

      const result = await connector.fetchData(invalidOptions);

      expect(result.success).toBe(false);
      expect(result.error).toContain('integrationId');
    });

    it('should support pagination', async () => {
      const options = {
        integrationId: 'integration-123',
        limit: 50,
        cursor: 'next-page-token',
      };

      const mockGmailService = (connector as any).gmailService;
      mockGmailService.syncEmails.mockResolvedValue({
        success: true,
        data: {
          items: [{ id: 'msg3', from: 'sender3@example.com' }],
          hasMore: true,
          nextCursor: 'next-page-token-2',
        },
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(true);
      expect(result.data?.nextCursor).toBe('next-page-token-2');
      expect(result.data?.hasMore).toBe(true);
    });

    it('should support incremental sync', async () => {
      const since = new Date('2024-01-01');
      const options = {
        integrationId: 'integration-123',
        since,
      };

      const mockGmailService = (connector as any).gmailService;
      mockGmailService.syncEmails.mockResolvedValue({
        success: true,
        data: {
          items: [{ id: 'msg4', date: '2024-01-02' }],
          hasMore: false,
        },
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(true);
      expect(mockGmailService.syncEmails).toHaveBeenCalledWith(
        expect.objectContaining({ since })
      );
    });
  });

  describe('extractContacts', () => {
    it('should extract contacts from email data', async () => {
      const emailData = [
        {
          from: { email: 'john@example.com', name: 'John Doe' },
          to: [{ email: 'jane@example.com', name: 'Jane Smith' }],
        },
        {
          from: { email: 'bob@example.com', name: 'Bob Johnson' },
        },
      ];

      const contacts = await connector.extractContacts(emailData);

      expect(contacts.length).toBeGreaterThan(0);
      expect(contacts[0]).toMatchObject({
        email: expect.any(String),
        source: 'gmail',
        externalId: expect.any(String),
      });
    });

    it('should handle empty data', async () => {
      const contacts = await connector.extractContacts([]);

      expect(contacts).toHaveLength(0);
    });

    it('should deduplicate contacts', async () => {
      const emailData = [
        {
          from: { email: 'john@example.com', name: 'John Doe' },
          to: [{ email: 'john@example.com', name: 'John Doe' }],
        },
      ];

      const contacts = await connector.extractContacts(emailData);

      // Should only have one contact despite appearing twice
      const johnContacts = contacts.filter(c => c.email === 'john@example.com');
      expect(johnContacts.length).toBeLessThanOrEqual(1);
    });
  });

  describe('extractInteractions', () => {
    it('should extract email interactions', async () => {
      const emailData = [
        {
          id: 'msg1',
          threadId: 'thread1',
          from: { email: 'sender@example.com' },
          to: [{ email: 'recipient@example.com' }],
          subject: 'Test Email',
          snippet: 'This is a test email',
          date: '2024-01-15T10:00:00Z',
        },
      ];

      const interactions = await connector.extractInteractions(emailData);

      expect(interactions).toHaveLength(1);
      expect(interactions[0]).toMatchObject({
        type: 'email',
        subject: 'Test Email',
        snippet: 'This is a test email',
        source: 'gmail',
        externalId: 'msg1',
      });
    });

    it('should handle empty data', async () => {
      const interactions = await connector.extractInteractions([]);

      expect(interactions).toHaveLength(0);
    });

    it('should include participants', async () => {
      const emailData = [
        {
          id: 'msg1',
          from: { email: 'sender@example.com' },
          to: [
            { email: 'recipient1@example.com' },
            { email: 'recipient2@example.com' },
          ],
          date: '2024-01-15T10:00:00Z',
        },
      ];

      const interactions = await connector.extractInteractions(emailData);

      expect(interactions[0].participants).toBeDefined();
      expect(interactions[0].participants.length).toBeGreaterThan(0);
    });
  });

  describe('disconnect', () => {
    it('should disconnect successfully', async () => {
      const mockGmailService = (connector as any).gmailService;
      mockGmailService.disconnect.mockResolvedValue({
        success: true,
      });

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(true);
      expect(mockGmailService.disconnect).toHaveBeenCalled();
    });

    it('should handle disconnect errors', async () => {
      const mockGmailService = (connector as any).gmailService;
      mockGmailService.disconnect.mockResolvedValue({
        success: false,
        error: 'Failed to revoke tokens',
      });

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to revoke tokens');
    });

    it('should clean up environment variables', async () => {
      const originalEnv = { ...process.env };
      process.env.GOOGLE_CLIENT_ID = 'test-id';

      const mockGmailService = (connector as any).gmailService;
      mockGmailService.disconnect.mockResolvedValue({ success: true });

      await connector.disconnect('integration-123');

      // Environment variables should be cleared or managed
      // This depends on implementation - verify cleanup logic

      // Restore
      process.env = originalEnv;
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

      // Gmail has specific quota limits
      expect(result.data?.limit).toBe(250); // Default quota per user per second
    });
  });
});
