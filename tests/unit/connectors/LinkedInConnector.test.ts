/**
 * LinkedInConnector Unit Tests
 * Tests LinkedIn connector wrapper implementation
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { LinkedInConnector } from '../../../src/services/kg/integrations/connectors/LinkedInConnector';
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

// Mock LinkedInService
vi.mock('../../../src/services/kg/integrations/LinkedInService', () => ({
  LinkedInService: vi.fn().mockImplementation(() => ({
    startOAuthFlow: vi.fn(),
    handleOAuthCallback: vi.fn(),
    getAuthStatus: vi.fn(),
    disconnect: vi.fn(),
    testConnection: vi.fn(),
    syncConnections: vi.fn(),
  })),
}));

// Mock SecureConfigService
vi.mock('../../../src/services/SecureConfigService', () => ({
  SecureConfigService: {
    getInstance: vi.fn(() => ({
      getLinkedInCredentials: vi.fn().mockResolvedValue({
        clientId: 'test-client-id',
        clientSecret: 'test-secret',
      }),
      setLinkedInCredentials: vi.fn(),
      clearLinkedInCredentials: vi.fn(),
    })),
  },
}));

describe('LinkedInConnector', () => {
  let connector: LinkedInConnector;

  beforeEach(() => {
    vi.clearAllMocks();
    connector = new LinkedInConnector(mockEntityService, mockSettingsService);
  });

  describe('metadata', () => {
    it('should have correct metadata', () => {
      expect(connector.metadata).toMatchObject({
        name: 'linkedin',
        displayName: 'LinkedIn',
        description: expect.any(String),
        sourceType: 'social',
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
        supportsRealTimeSync: false,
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
        connectorName: 'linkedin',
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
        connectorName: 'linkedin',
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
        connectorName: 'linkedin',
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

      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.startOAuthFlow.mockResolvedValue({
        success: true,
        data: {
          authenticated: true,
          url: 'https://linkedin.com/oauth/authorize',
        },
      });

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(true);
      expect(result.data?.authenticated).toBe(true);
      expect(mockLinkedInService.startOAuthFlow).toHaveBeenCalled();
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

      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.startOAuthFlow.mockResolvedValue({
        success: false,
        error: 'OAuth flow failed',
      });

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(false);
      expect(result.error).toBe('OAuth flow failed');
    });

    it('should use SecureConfigService for credential storage', async () => {
      const credentials = {
        client_id: 'test-client-id',
        client_secret: 'test-secret',
        redirect_uri: 'http://localhost:3000/callback',
      };

      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.startOAuthFlow.mockResolvedValue({
        success: true,
        data: { authenticated: true },
      });

      await connector.authenticate(credentials);

      // SecureConfigService should be used (verified via mock)
      const { SecureConfigService } = await import('../../../src/services/SecureConfigService');
      const instance = SecureConfigService.getInstance();
      expect(instance.setLinkedInCredentials).toHaveBeenCalledWith(
        'test-client-id',
        'test-secret'
      );
    });
  });

  describe('isAuthenticated', () => {
    it('should check authentication status', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.getAuthStatus.mockResolvedValue({
        success: true,
        data: { connected: true, email: 'test@linkedin.com' },
      });

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(true);
      expect(mockLinkedInService.getAuthStatus).toHaveBeenCalled();
    });

    it('should return false when not authenticated', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.getAuthStatus.mockResolvedValue({
        success: true,
        data: { connected: false },
      });

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(false);
    });

    it('should return false on error', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.getAuthStatus.mockResolvedValue({
        success: false,
        error: 'Auth check failed',
      });

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(false);
    });
  });

  describe('testConnection', () => {
    it('should test connection successfully', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.testConnection.mockResolvedValue({
        success: true,
        data: { healthy: true, latency: 250 },
      });

      const result = await connector.testConnection('integration-123');

      expect(result.success).toBe(true);
      expect(result.data?.healthy).toBe(true);
      expect(mockLinkedInService.testConnection).toHaveBeenCalled();
    });

    it('should handle connection test failure', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.testConnection.mockResolvedValue({
        success: false,
        error: 'Connection failed',
      });

      const result = await connector.testConnection('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Connection failed');
    });
  });

  describe('fetchData', () => {
    it('should fetch connections with valid options', async () => {
      const options = {
        integrationId: 'integration-123',
        limit: 100,
      };

      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.syncConnections.mockResolvedValue({
        success: true,
        data: {
          items: [
            { id: 'conn1', firstName: 'John', lastName: 'Doe' },
            { id: 'conn2', firstName: 'Jane', lastName: 'Smith' },
          ],
          hasMore: false,
        },
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(true);
      expect(result.data?.items).toHaveLength(2);
      expect(result.data?.hasMore).toBe(false);
      expect(mockLinkedInService.syncConnections).toHaveBeenCalledWith(options);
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
        limit: 100,
        cursor: 'next-page-token',
      };

      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.syncConnections.mockResolvedValue({
        success: true,
        data: {
          items: [{ id: 'conn3', firstName: 'Bob' }],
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

      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.syncConnections.mockResolvedValue({
        success: true,
        data: {
          items: [{ id: 'conn4', updatedAt: '2024-01-02' }],
          hasMore: false,
        },
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(true);
      expect(mockLinkedInService.syncConnections).toHaveBeenCalledWith(
        expect.objectContaining({ since })
      );
    });
  });

  describe('extractContacts', () => {
    it('should extract contacts from LinkedIn connection data', async () => {
      const connectionData = [
        {
          id: 'conn1',
          firstName: 'John',
          lastName: 'Doe',
          headline: 'Software Engineer at Google',
          profileUrl: 'https://linkedin.com/in/johndoe',
        },
        {
          id: 'conn2',
          firstName: 'Jane',
          lastName: 'Smith',
          headline: 'Product Manager at Meta',
        },
      ];

      const contacts = await connector.extractContacts(connectionData);

      expect(contacts.length).toBe(2);
      expect(contacts[0]).toMatchObject({
        firstName: 'John',
        lastName: 'Doe',
        source: 'linkedin',
        externalId: 'conn1',
      });
    });

    it('should handle empty data', async () => {
      const contacts = await connector.extractContacts([]);

      expect(contacts).toHaveLength(0);
    });

    it('should extract company from headline', async () => {
      const connectionData = [
        {
          id: 'conn1',
          firstName: 'John',
          lastName: 'Doe',
          headline: 'Software Engineer at Google',
        },
      ];

      const contacts = await connector.extractContacts(connectionData);

      expect(contacts[0].company).toBeDefined();
      // Company extraction logic depends on implementation
    });

    it('should include profile URL', async () => {
      const connectionData = [
        {
          id: 'conn1',
          firstName: 'John',
          lastName: 'Doe',
          profileUrl: 'https://linkedin.com/in/johndoe',
        },
      ];

      const contacts = await connector.extractContacts(connectionData);

      expect(contacts[0].profileUrl).toBe('https://linkedin.com/in/johndoe');
    });
  });

  describe('extractInteractions', () => {
    it('should extract connection interactions', async () => {
      const connectionData = [
        {
          id: 'conn1',
          firstName: 'John',
          lastName: 'Doe',
          connectedAt: '2024-01-15T10:00:00Z',
          lastMessagedAt: '2024-01-20T15:00:00Z',
        },
      ];

      const interactions = await connector.extractInteractions(connectionData);

      expect(interactions.length).toBeGreaterThan(0);
      expect(interactions[0]).toMatchObject({
        type: expect.stringMatching(/activity|note/),
        source: 'linkedin',
        externalId: expect.any(String),
      });
    });

    it('should handle empty data', async () => {
      const interactions = await connector.extractInteractions([]);

      expect(interactions).toHaveLength(0);
    });

    it('should include timestamp information', async () => {
      const connectionData = [
        {
          id: 'conn1',
          connectedAt: '2024-01-15T10:00:00Z',
        },
      ];

      const interactions = await connector.extractInteractions(connectionData);

      if (interactions.length > 0) {
        expect(interactions[0].timestamp).toBeDefined();
      }
    });
  });

  describe('disconnect', () => {
    it('should disconnect successfully', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.disconnect.mockResolvedValue({
        success: true,
      });

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(true);
      expect(mockLinkedInService.disconnect).toHaveBeenCalled();
    });

    it('should handle disconnect errors', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.disconnect.mockResolvedValue({
        success: false,
        error: 'Failed to revoke tokens',
      });

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to revoke tokens');
    });

    it('should clear credentials from SecureConfigService', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.disconnect.mockResolvedValue({ success: true });

      await connector.disconnect('integration-123');

      const { SecureConfigService } = await import('../../../src/services/SecureConfigService');
      const instance = SecureConfigService.getInstance();
      expect(instance.clearLinkedInCredentials).toHaveBeenCalled();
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

    it('should reflect LinkedIn API quota limits', async () => {
      const result = await connector.getRateLimitInfo('integration-123');

      // LinkedIn has specific quota limits
      expect(result.data?.limit).toBe(100); // Default quota per day
    });

    it('should handle community management tier limits', async () => {
      // Different tiers have different limits
      // This test verifies the default tier
      const result = await connector.getRateLimitInfo('integration-123');

      expect(result.data?.limit).toBeGreaterThan(0);
      expect(result.data?.remaining).toBeLessThanOrEqual(result.data?.limit);
    });
  });

  describe('edge cases', () => {
    it('should handle malformed API responses', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.syncConnections.mockResolvedValue({
        success: true,
        data: null, // Malformed response
      });

      const options = { integrationId: 'integration-123' };
      const result = await connector.fetchData(options);

      // Should handle gracefully
      expect(result.success).toBeDefined();
    });

    it('should handle network timeouts', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.syncConnections.mockRejectedValue(
        new Error('Network timeout')
      );

      const options = { integrationId: 'integration-123' };
      const result = await connector.fetchData(options);

      expect(result.success).toBe(false);
      expect(result.error).toContain('timeout');
    });

    it('should handle rate limit errors', async () => {
      const mockLinkedInService = (connector as any).linkedInService;
      mockLinkedInService.syncConnections.mockResolvedValue({
        success: false,
        error: 'Rate limit exceeded',
      });

      const options = { integrationId: 'integration-123' };
      const result = await connector.fetchData(options);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Rate limit');
    });
  });
});
