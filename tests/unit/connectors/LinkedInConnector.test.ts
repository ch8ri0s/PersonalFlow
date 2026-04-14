/**
 * LinkedInConnector Unit Tests
 * Tests LinkedIn connector wrapper implementation
 *
 * Updated for Story 35.1: constructor now takes ElectronConnectorContext
 * instead of (entityService, settingsService). LinkedInService mock path
 * updated to src/plugins/linkedin/services/LinkedInService.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { LinkedInConnector } from '../../../src/plugins/linkedin/LinkedInConnector';
import type { ElectronConnectorContext } from '../../../src/plugins/core/ElectronConnectorContext';

// Use vi.hoisted so mock fns are available in hoisted vi.mock factories
const {
  mockInitialize,
  mockStartOAuthFlow,
  mockIsConnected,
  mockGetProfile,
  mockDisconnect,
} = vi.hoisted(() => ({
  mockInitialize: vi.fn(),
  mockStartOAuthFlow: vi.fn(),
  mockIsConnected: vi.fn(),
  mockGetProfile: vi.fn(),
  mockDisconnect: vi.fn(),
}));

// Mock LinkedInService as a class constructor
vi.mock('../../../src/plugins/linkedin/services/LinkedInService', () => {
  return {
    LinkedInService: class MockLinkedInService {
      initialize = mockInitialize;
      startOAuthFlow = mockStartOAuthFlow;
      handleCallback = vi.fn();
      isConnected = mockIsConnected;
      disconnect = mockDisconnect;
      getProfile = mockGetProfile;
      getConnections = vi.fn();
      refreshTokens = vi.fn();
    },
  };
});

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

const mockCtx: Partial<ElectronConnectorContext> = {
  entityService: {
    queryEntities: vi.fn(),
    createEntity: vi.fn(),
    updateEntity: vi.fn(),
    deleteEntity: vi.fn(),
  } as any,
  settingsService: {
    getSetting: vi.fn(),
    updateSetting: vi.fn(),
  } as any,
  secureStorage: {
    setPassword: vi.fn(),
    getPassword: vi.fn(),
    deletePassword: vi.fn(),
  } as any,
  oauth: {
    startLoopbackServer: vi.fn(),
    registerCallback: vi.fn(),
    unregisterCallback: vi.fn(),
    registerDeepLinkHandler: vi.fn(),
  } as any,
  electron: {
    openExternalUrl: vi.fn().mockResolvedValue(undefined),
    openPath: vi.fn().mockResolvedValue(''),
    getResourcePath: vi.fn().mockReturnValue('/mock/path'),
    sendToRenderer: vi.fn(),
  } as any,
  secureConfig: {
    getOAuthCredential: vi.fn(),
  } as any,
  httpServer: {
    getPort: vi.fn().mockReturnValue(0),
    registerRoutes: vi.fn(),
    unregisterRoutes: vi.fn(),
  } as any,
};

describe('LinkedInConnector', () => {
  let connector: LinkedInConnector;

  beforeEach(() => {
    vi.clearAllMocks();
    connector = new LinkedInConnector(mockCtx as ElectronConnectorContext);
  });

  describe('metadata', () => {
    it('should have correct metadata', () => {
      expect(connector.metadata).toMatchObject({
        name: 'linkedin',
        displayName: 'LinkedIn',
        description: expect.any(String),
        sourceType: 'social',
        authMethod: 'oauth2',
        version: '2.0.0',
      });
    });

    it('should have correct required credentials', () => {
      // RFC 8252: Native apps SHOULD NOT use client_secret, only client_id required
      expect(connector.metadata.requiredCredentials).toEqual(['client_id']);
    });

    it('should have correct capabilities', () => {
      expect(connector.metadata.capabilities).toMatchObject({
        supportsIncrementalSync: false, // LinkedIn doesn't provide change tracking
        supportsRealTimeSync: false,
        supportsBidirectionalSync: false,
        supportsPagination: true,
        supportsRemoteSearch: false,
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
        },
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('should fail validation with missing credentials', async () => {
      const config = {
        connectorName: 'linkedin',
        credentials: {} as Record<string, string>,
      };

      const result = await connector.validate(config);
      expect(result.valid).toBe(false);
      expect(result.errors).toContain('Missing required credential: client_id');
    });

    it('should fail validation with empty credentials', async () => {
      const config = {
        connectorName: 'linkedin',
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
    it('should start OAuth flow and return auth state', async () => {
      const credentials = {
        client_id: 'test-client-id',
      };

      mockInitialize.mockResolvedValue(undefined);
      mockStartOAuthFlow.mockResolvedValue({
        success: true,
        data: {
          auth_url: 'https://www.linkedin.com/oauth/v2/authorization?...',
          state: 'random-state-token',
          integration_id: 'integration-123',
        },
      });

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(true);
      // authenticate returns authenticated: false until callback completes
      expect(result.data?.authenticated).toBe(false);
      expect(result.data?.metadata).toMatchObject({
        auth_url: expect.any(String),
        state: 'random-state-token',
        integration_id: 'integration-123',
      });
      expect(mockInitialize).toHaveBeenCalled();
      expect(mockStartOAuthFlow).toHaveBeenCalled();
    });

    it('should handle OAuth flow errors', async () => {
      const credentials = {
        client_id: 'test-client-id',
      };

      mockInitialize.mockResolvedValue(undefined);
      mockStartOAuthFlow.mockResolvedValue({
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
      };

      mockInitialize.mockRejectedValue(new Error('Init failed'));

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Init failed');
    });

    it('should handle startOAuthFlow returning no data', async () => {
      const credentials = {
        client_id: 'test-client-id',
      };

      mockInitialize.mockResolvedValue(undefined);
      mockStartOAuthFlow.mockResolvedValue({
        success: true,
        data: undefined,
      });

      const result = await connector.authenticate(credentials);

      expect(result.success).toBe(false);
      expect(result.error).toBe('OAuth flow failed');
    });
  });

  describe('isAuthenticated', () => {
    it('should return true when connected', async () => {
      mockIsConnected.mockResolvedValue(true);

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(true);
      expect(mockIsConnected).toHaveBeenCalled();
    });

    it('should return false when not connected', async () => {
      mockIsConnected.mockResolvedValue(false);

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(false);
    });

    it('should return false on error', async () => {
      mockIsConnected.mockRejectedValue(new Error('Connection check failed'));

      const result = await connector.isAuthenticated('integration-123');

      expect(result).toBe(false);
    });
  });

  describe('testConnection', () => {
    it('should report healthy when authenticated', async () => {
      // testConnection is inherited from BaseDataConnector and calls isAuthenticated
      mockIsConnected.mockResolvedValue(true);

      const result = await connector.testConnection('integration-123');

      expect(result.success).toBe(true);
      expect(result.data?.healthy).toBe(true);
      expect(result.data?.message).toBe('Connection successful');
    });

    it('should report unhealthy when not authenticated', async () => {
      mockIsConnected.mockResolvedValue(false);

      const result = await connector.testConnection('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Not authenticated');
      expect(result.data?.healthy).toBe(false);
    });
  });

  describe('fetchData', () => {
    it('should fetch profile with valid options', async () => {
      const options = {
        integrationId: 'integration-123',
      };

      mockGetProfile.mockResolvedValue({
        success: true,
        data: {
          id: 'profile-1',
          firstName: { localized: { en_US: 'John' } },
          lastName: { localized: { en_US: 'Doe' } },
        },
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(true);
      expect(result.data?.items).toHaveLength(1);
      expect(result.data?.hasMore).toBe(false);
      expect(result.data?.itemCount).toBe(1);
      expect(result.data?.metadata).toMatchObject({
        profileId: 'profile-1',
      });
      expect(mockGetProfile).toHaveBeenCalledWith('integration-123');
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

    it('should handle failed profile fetch', async () => {
      const options = {
        integrationId: 'integration-123',
      };

      mockGetProfile.mockResolvedValue({
        success: false,
        error: 'Failed to fetch profile',
      });

      const result = await connector.fetchData(options);

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch profile');
    });

    it('should handle thrown errors during fetch', async () => {
      const options = {
        integrationId: 'integration-123',
      };

      mockGetProfile.mockRejectedValue(new Error('Network timeout'));

      const result = await connector.fetchData(options);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Network timeout');
    });
  });

  describe('extractContacts', () => {
    it('should extract contacts from LinkedIn profile data', async () => {
      const profileData = [
        {
          id: 'profile-1',
          firstName: { localized: { en_US: 'John' } },
          lastName: { localized: { en_US: 'Doe' } },
          headline: 'Software Engineer at Google',
          vanityName: 'johndoe',
          profilePicture: 'https://example.com/photo.jpg',
        },
        {
          id: 'profile-2',
          firstName: { localized: { en_US: 'Jane' } },
          lastName: { localized: { en_US: 'Smith' } },
          headline: 'Product Manager at Meta',
        },
      ];

      const contacts = await connector.extractContacts(profileData);

      expect(contacts.length).toBe(2);
      expect(contacts[0]).toMatchObject({
        firstName: 'John',
        lastName: 'Doe',
        source: 'linkedin',
        externalId: 'profile-1',
        profileUrl: 'https://www.linkedin.com/in/profile-1',
      });
      expect(contacts[0].metadata).toMatchObject({
        headline: 'Software Engineer at Google',
        vanityName: 'johndoe',
      });
    });

    it('should handle empty data', async () => {
      const contacts = await connector.extractContacts([]);

      expect(contacts).toHaveLength(0);
    });

    it('should include headline in metadata', async () => {
      const profileData = [
        {
          id: 'profile-1',
          firstName: { localized: { en_US: 'John' } },
          lastName: { localized: { en_US: 'Doe' } },
          headline: 'Software Engineer at Google',
        },
      ];

      const contacts = await connector.extractContacts(profileData);

      expect(contacts[0].metadata?.headline).toBe(
        'Software Engineer at Google'
      );
    });

    it('should include profile URL based on profile id', async () => {
      const profileData = [
        {
          id: 'john-doe-123',
          firstName: { localized: { en_US: 'John' } },
          lastName: { localized: { en_US: 'Doe' } },
        },
      ];

      const contacts = await connector.extractContacts(profileData);

      expect(contacts[0].profileUrl).toBe(
        'https://www.linkedin.com/in/john-doe-123'
      );
    });

    it('should skip profiles without an id', async () => {
      const profileData = [
        {
          firstName: { localized: { en_US: 'John' } },
          lastName: { localized: { en_US: 'Doe' } },
        },
        {
          id: 'profile-2',
          firstName: { localized: { en_US: 'Jane' } },
          lastName: { localized: { en_US: 'Smith' } },
        },
      ];

      const contacts = await connector.extractContacts(profileData);

      expect(contacts).toHaveLength(1);
      expect(contacts[0].externalId).toBe('profile-2');
    });
  });

  describe('extractInteractions', () => {
    it('should return empty array (LinkedIn API limitation)', async () => {
      const connectionData = [
        {
          id: 'conn1',
          firstName: 'John',
          lastName: 'Doe',
          connectedAt: '2024-01-15T10:00:00Z',
        },
      ];

      // LinkedIn API v2 doesn't provide interaction history without special permissions
      const interactions = await connector.extractInteractions(connectionData);

      expect(interactions).toHaveLength(0);
    });

    it('should handle empty data', async () => {
      const interactions = await connector.extractInteractions([]);

      expect(interactions).toHaveLength(0);
    });
  });

  describe('disconnect', () => {
    it('should disconnect successfully', async () => {
      mockDisconnect.mockResolvedValue({
        success: true,
      });

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(true);
      expect(mockDisconnect).toHaveBeenCalledWith('integration-123');
    });

    it('should handle disconnect errors', async () => {
      mockDisconnect.mockResolvedValue({
        success: false,
        error: 'Failed to revoke tokens',
      });

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to revoke tokens');
    });

    it('should handle thrown errors during disconnect', async () => {
      mockDisconnect.mockRejectedValue(new Error('Disconnect failed'));

      const result = await connector.disconnect('integration-123');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Disconnect failed');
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

    it('should reflect LinkedIn API quota limits (500 per day)', async () => {
      const result = await connector.getRateLimitInfo('integration-123');

      // LinkedIn Community Management API: 500 requests per day per app
      expect(result.data?.limit).toBe(500);
      expect(result.data?.remaining).toBe(500);
      expect(result.data?.window).toBe('24h');
    });

    it('should have remaining less than or equal to limit', async () => {
      const result = await connector.getRateLimitInfo('integration-123');

      expect(result.data?.limit).toBeGreaterThan(0);
      expect(result.data?.remaining).toBeLessThanOrEqual(
        result.data?.limit as number
      );
    });
  });

  describe('edge cases', () => {
    it('should handle profile fetch returning no data', async () => {
      mockGetProfile.mockResolvedValue({
        success: true,
        data: null,
      });

      const options = { integrationId: 'integration-123' };
      const result = await connector.fetchData(options);

      // getProfile returns success but no data -> treated as failure
      expect(result.success).toBe(false);
      expect(result.error).toBe('Failed to fetch profile');
    });

    it('should handle network timeouts', async () => {
      mockGetProfile.mockRejectedValue(new Error('Network timeout'));

      const options = { integrationId: 'integration-123' };
      const result = await connector.fetchData(options);

      expect(result.success).toBe(false);
      expect(result.error).toContain('timeout');
    });

    it('should handle profile fetch failure with error message', async () => {
      mockGetProfile.mockResolvedValue({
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
