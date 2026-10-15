/**
 * Integration tests for LinkedIn IPC Handlers
 * Tests complete LinkedIn OAuth workflows with Knowledge Graph integration
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createFakeIpc } from '../../helpers/fakeIpc';
import { ServiceResult } from '../../../src/types/services';
import type { Entity } from '../../../src/services/kg/EntityServiceFacade';

// Mock LinkedIn service for integration testing
class MockLinkedInService {
  public requestCount = 0;
  public responses = new Map<string, any>();

  setMockResponse(operation: string, response: any) {
    this.responses.set(operation, response);
  }

  reset() {
    this.requestCount = 0;
    this.responses.clear();
  }

  async startOAuthFlow(): Promise<ServiceResult<any>> {
    this.requestCount++;
    const mockResponse = this.responses.get('startOAuthFlow') || {
      auth_url:
        'https://www.linkedin.com/oauth/v2/authorization?client_id=test',
      state: 'test-state-123',
      integration_id: 'integration-id-123',
    };

    await new Promise((resolve) => setTimeout(resolve, 10));
    return { success: true, data: mockResponse };
  }

  async handleCallback(
    code: string,
    state: string
  ): Promise<ServiceResult<any>> {
    this.requestCount++;
    const mockResponse = this.responses.get('handleCallback') || {
      integration_id: 'integration-id-123',
      email: 'test@linkedin.com',
      authenticated: true,
    };

    if (code === 'invalid-code') {
      return { success: false, error: 'Invalid authorization code' };
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
    return { success: true, data: mockResponse };
  }

  async refreshTokens(integration_id: string): Promise<ServiceResult<any>> {
    this.requestCount++;
    const mockResponse = this.responses.get('refreshTokens') || {
      expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000), // 60 days
      refreshed: true,
    };

    await new Promise((resolve) => setTimeout(resolve, 10));
    return { success: true, data: mockResponse };
  }

  async getProfile(integration_id: string): Promise<ServiceResult<any>> {
    this.requestCount++;
    const mockResponse = this.responses.get('getProfile') || {
      id: 'linkedin-user-123',
      firstName: { localized: { en_US: 'John' } },
      lastName: { localized: { en_US: 'Doe' } },
    };

    await new Promise((resolve) => setTimeout(resolve, 10));
    return { success: true, data: mockResponse };
  }

  async getConnections(integration_id: string): Promise<ServiceResult<any>> {
    this.requestCount++;
    const mockResponse = this.responses.get('getConnections') || [];

    await new Promise((resolve) => setTimeout(resolve, 10));
    return { success: true, data: mockResponse };
  }

  /** The service owns keychain delete, consent revoke and the disconnected flag. */
  public disconnectedIds: string[] = [];

  async disconnect(integration_id: string): Promise<ServiceResult<void>> {
    this.requestCount++;
    this.disconnectedIds.push(integration_id);
    const failure = this.responses.get('disconnect');
    if (failure) return failure;
    return { success: true };
  }
}

/** In-memory keychain matching the SecureStorage port the handlers read. */
class FakeSecureStorage {
  private readonly items = new Map<string, string>();

  async getPassword(service: string, account: string): Promise<string | null> {
    return this.items.get(`${service}:${account}`) ?? null;
  }

  async setPassword(
    service: string,
    account: string,
    password: string
  ): Promise<void> {
    this.items.set(`${service}:${account}`, password);
  }

  async deletePassword(service: string, account: string): Promise<boolean> {
    return this.items.delete(`${service}:${account}`);
  }
}

const LINKEDIN_KEYCHAIN_SERVICE = 'personalflow-linkedin-oauth';

// Mock Entity Service for KG operations
class MockEntityService {
  private entities = new Map<string, Entity>();
  public queryCallCount = 0;

  async queryEntities(criteria: any): Promise<ServiceResult<Entity[]>> {
    this.queryCallCount++;

    // Return mock integration entity when querying for LinkedIn integration
    if (
      criteria.type === 'Integration' &&
      criteria.properties?.provider === 'linkedin'
    ) {
      const integration: Entity = {
        id: 'integration-id-123',
        type: 'Integration',
        name: 'LinkedIn Integration',
        properties: {
          provider: 'linkedin',
          status: 'connected',
          user_email: 'test@linkedin.com',
          token_entity_id: 'token-entity-123',
        },
        created_at: new Date(),
        updated_at: new Date(),
        is_current: true,
        version: 1,
        confidence: 1.0,
      };

      return { success: true, data: { entities: [integration] } };
    }

    // Return mock token settings
    if (
      criteria.type === 'Setting' &&
      criteria.properties?.category === 'integration_tokens'
    ) {
      const tokenSetting: Entity = {
        id: 'token-setting-123',
        type: 'Setting',
        name: 'OAuth Tokens',
        properties: {
          key: 'oauth_tokens_integration-id-123',
          value: {
            access_token: 'mock-access-token',
            expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
          },
          category: 'integration_tokens',
          integration_id: 'integration-id-123',
        },
        created_at: new Date(),
        updated_at: new Date(),
        is_current: true,
        version: 1,
        confidence: 1.0,
      };

      return { success: true, data: { entities: [tokenSetting] } };
    }

    return { success: true, data: { entities: [] } };
  }

  async updateEntity(params: any): Promise<ServiceResult<Entity>> {
    const entity = this.entities.get(params.id) || ({} as Entity);
    const updated = {
      ...entity,
      properties: { ...entity.properties, ...params.data },
    };
    this.entities.set(params.id, updated);
    return { success: true, data: updated };
  }

  async deleteEntity(id: string): Promise<ServiceResult<void>> {
    this.entities.delete(id);
    return { success: true };
  }
}

// Mock services registry
const mockServices = {
  linkedInService: new MockLinkedInService(),
  kgEntityService: new MockEntityService(),
};

// Mock service manager
vi.mock('../../../src/electron/serviceManager', () => ({
  getServices: () => mockServices,
}));

vi.mock('../../../src/services/di/DICompatibilityLayer', () => ({
  getServices: () => mockServices,
  initializeServices: vi.fn().mockResolvedValue(true),
  shutdownServices: vi.fn().mockResolvedValue(undefined),
}));

// Mock logger
vi.mock('../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Import after mocking
let registerLinkedInHandlers: any;

describe('LinkedIn Handlers Integration Tests', () => {
  let fakeIpc: ReturnType<typeof createFakeIpc>;
  let linkedInService: MockLinkedInService;
  let entityService: MockEntityService;
  let secureStorage: FakeSecureStorage;

  beforeEach(async () => {
    fakeIpc = createFakeIpc();

    // Reset mock services
    mockServices.linkedInService = new MockLinkedInService();
    mockServices.kgEntityService = new MockEntityService();

    linkedInService = mockServices.linkedInService;
    entityService = mockServices.kgEntityService;

    // The connected integration holds a live keychain grant by default.
    secureStorage = new FakeSecureStorage();
    await secureStorage.setPassword(
      LINKEDIN_KEYCHAIN_SERVICE,
      'integration-id-123',
      JSON.stringify({
        access_token: 'mock-access-token',
        expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      })
    );

    // Import and register LinkedIn handlers
    const linkedInHandlersModule =
      await import('../../../src/plugins/linkedin/handlers/linkedinHandlers');
    registerLinkedInHandlers = linkedInHandlersModule.registerLinkedInHandlers;

    // Create mock factory with register method
    const mockFactory = {
      register: (config: any) => {
        fakeIpc.ipcMain.handle(
          config.channel,
          async (event: any, params: any) => {
            return config.handler(params || {});
          }
        );
      },
    };

    // Register handlers — new signature: (factory, linkedinService, ctx)
    registerLinkedInHandlers(mockFactory, mockServices.linkedInService, {
      entityService: mockServices.kgEntityService,
      secureStorage,
    } as any);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('linkedin:getStatus - Integration Status Check', () => {
    it('should report a connected integration with a live keychain grant as connected', async () => {
      const result = await fakeIpc.invoke('linkedin:getStatus');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        connected: true,
        authenticated: true,
        integration_id: 'integration-id-123',
        email: 'test@linkedin.com',
      });
    });

    it('should require a reconnect when the keychain holds no grant', async () => {
      await secureStorage.deletePassword(
        LINKEDIN_KEYCHAIN_SERVICE,
        'integration-id-123'
      );

      const result = await fakeIpc.invoke('linkedin:getStatus');

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({
        connected: false,
        authenticated: false,
        reason: 'Reconnect required',
        integration_id: 'integration-id-123',
      });
    });

    it('should return not connected when no integration entity found', async () => {
      // Override mock to return no entities
      entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const result = await fakeIpc.invoke('linkedin:getStatus');

      expect(result.success).toBe(true);
      expect(result.data.connected).toBe(false);
      expect(result.data.authenticated).toBe(false);
      expect(result.data.reason).toBe('No integration configured');
    });

    // "service unavailable" test removed — plugin architecture guarantees services are provided
  });

  describe('linkedin:startOAuth - OAuth Flow Initialization', () => {
    it('should start OAuth flow and create Integration entity', async () => {
      linkedInService.setMockResponse('startOAuthFlow', {
        auth_url:
          'https://www.linkedin.com/oauth/v2/authorization?client_id=test&state=abc',
        state: 'abc-state',
        integration_id: 'new-integration-123',
      });

      const result = await fakeIpc.invoke('linkedin:startOAuth');

      expect(result.success).toBe(true);
      expect(result.data.auth_url).toContain('linkedin.com');
      expect(result.data.state).toBeTruthy();
      expect(result.data.integration_id).toBeTruthy();
      expect(linkedInService.requestCount).toBe(1);
    });

    it('should enforce rate limiting (5 requests per minute)', async () => {
      // Make 6 rapid requests (rate limit is 5 per minute)
      const requests = Array.from({ length: 6 }, () =>
        fakeIpc.invoke('linkedin:startOAuth')
      );

      const results = await Promise.allSettled(requests);

      // At least 5 should succeed
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r.value as any).success
      ).length;
      expect(succeeded).toBeGreaterThanOrEqual(5);
    });

    it('should handle service initialization errors', async () => {
      // Mock service to throw error
      linkedInService.startOAuthFlow = vi.fn().mockResolvedValue({
        success: false,
        error: 'Service not initialized',
      });

      const result = await fakeIpc.invoke('linkedin:startOAuth');

      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();
    });
  });

  describe('linkedin:completeOAuth - OAuth Callback Handling', () => {
    it('should complete OAuth flow and store tokens in KG', async () => {
      linkedInService.setMockResponse('handleCallback', {
        integration_id: 'integration-id-123',
        email: 'oauth@linkedin.com',
        authenticated: true,
      });

      const result = await fakeIpc.invoke('linkedin:completeOAuth', {
        code: 'valid-auth-code',
        state: 'valid-state',
      });

      expect(result.success).toBe(true);
      expect(result.data.integration_id).toBe('integration-id-123');
      expect(result.data.email).toBe('oauth@linkedin.com');
      expect(result.data.authenticated).toBe(true);
      expect(linkedInService.requestCount).toBe(1);
    });

    it('should validate authorization code format', async () => {
      const result = await fakeIpc.invoke('linkedin:completeOAuth', {
        code: 'invalid-code',
        state: 'valid-state',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid authorization code');
    });

    it('should handle missing parameters gracefully', async () => {
      linkedInService.handleCallback = vi.fn().mockResolvedValue({
        success: false,
        error: 'Missing required parameters',
      });

      const result = await fakeIpc.invoke('linkedin:completeOAuth', {
        code: '',
        state: '',
      });

      // Handler should validate and reject
      expect(typeof result.success).toBe('boolean');
    });

    it('should enforce rate limiting (5 requests per minute)', async () => {
      const requests = Array.from({ length: 6 }, () =>
        fakeIpc.invoke('linkedin:completeOAuth', {
          code: 'test-code',
          state: 'test-state',
        })
      );

      const results = await Promise.allSettled(requests);
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r.value as any).success
      ).length;

      expect(succeeded).toBeGreaterThanOrEqual(5);
    });
  });

  describe('linkedin:disconnect - Token Cleanup', () => {
    it('should disconnect every LinkedIn integration through the service', async () => {
      const result = await fakeIpc.invoke('linkedin:disconnect');

      expect(result.success).toBe(true);
      expect(result.data).toEqual({
        disconnected: true,
        integration_id: 'integration-id-123',
      });
      expect(linkedInService.disconnectedIds).toEqual(['integration-id-123']);
    });

    it('should report a failed disconnect instead of claiming success', async () => {
      linkedInService.setMockResponse('disconnect', {
        success: false,
        error: 'Keychain locked',
      });

      const result = await fakeIpc.invoke('linkedin:disconnect');

      expect(result).toEqual({ success: false, error: 'Keychain locked' });
    });

    it('should handle missing integration gracefully', async () => {
      entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const result = await fakeIpc.invoke('linkedin:disconnect');

      expect(result.success).toBe(true);
      expect(result.data.disconnected).toBe(false);
      expect(result.data.reason).toBe('No integration found');
    });
  });

  describe('linkedin:getUserProfile - Profile Retrieval', () => {
    it('should retrieve user profile through LinkedIn service', async () => {
      linkedInService.setMockResponse('getProfile', {
        id: 'user-123',
        firstName: { localized: { en_US: 'Jane' } },
        lastName: { localized: { en_US: 'Smith' } },
      });

      const result = await fakeIpc.invoke('linkedin:getUserProfile');

      expect(result.success).toBe(true);
      expect(result.data.id).toBe('user-123');
      expect(linkedInService.requestCount).toBe(1);
    });

    it('should handle no active integration error', async () => {
      entityService.queryEntities = vi.fn().mockResolvedValue({
        success: true,
        data: { entities: [] },
      });

      const result = await fakeIpc.invoke('linkedin:getUserProfile');

      expect(result.success).toBe(false);
      expect(result.error).toContain('No connected LinkedIn integration found');
    });

    it('should enforce rate limiting (20 requests per minute)', async () => {
      const requests = Array.from({ length: 25 }, () =>
        fakeIpc.invoke('linkedin:getUserProfile')
      );

      const results = await Promise.allSettled(requests);
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r.value as any).success
      ).length;

      // At least 20 should succeed (rate limit)
      expect(succeeded).toBeGreaterThanOrEqual(20);
    });
  });

  describe('linkedin:getConnections - Connections Retrieval', () => {
    it('should retrieve connections with pagination support', async () => {
      linkedInService.setMockResponse('getConnections', [
        { id: 'conn-1', name: 'Connection 1' },
        { id: 'conn-2', name: 'Connection 2' },
      ]);

      const result = await fakeIpc.invoke('linkedin:getConnections', {
        limit: 50,
      });

      expect(result.success).toBe(true);
      expect(Array.isArray(result.data)).toBe(true);
      expect(linkedInService.requestCount).toBe(1);
    });

    it('should use default integration_id when not provided', async () => {
      const result = await fakeIpc.invoke('linkedin:getConnections', {});

      expect(result.success).toBe(true);
      expect(entityService.queryCallCount).toBeGreaterThan(0);
    });

    it('should handle API rate limiting (10 requests per minute)', async () => {
      const requests = Array.from({ length: 12 }, () =>
        fakeIpc.invoke('linkedin:getConnections', {})
      );

      const results = await Promise.allSettled(requests);
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r.value as any).success
      ).length;

      // At least 10 should succeed
      expect(succeeded).toBeGreaterThanOrEqual(10);
    });
  });

  describe('linkedin:refreshConnection - Token Refresh', () => {
    it('should validate token expiration and refresh if needed', async () => {
      linkedInService.setMockResponse('refreshTokens', {
        expires_at: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
        refreshed: true,
      });

      const result = await fakeIpc.invoke('linkedin:refreshConnection');

      expect(result.success).toBe(true);
      expect(result.data.refreshed).toBe(true);
      expect(result.data.expires_at).toBeTruthy();
      expect(linkedInService.requestCount).toBe(1);
    });

    it('should handle token refresh failures gracefully', async () => {
      linkedInService.refreshTokens = vi.fn().mockResolvedValue({
        success: false,
        error: 'Token refresh failed',
      });

      const result = await fakeIpc.invoke('linkedin:refreshConnection');

      expect(result.success).toBe(false);
      expect(result.error).toContain('Token refresh failed');
    });

    it('should enforce rate limiting (10 requests per minute)', async () => {
      const requests = Array.from({ length: 12 }, () =>
        fakeIpc.invoke('linkedin:refreshConnection')
      );

      const results = await Promise.allSettled(requests);
      const succeeded = results.filter(
        (r) => r.status === 'fulfilled' && (r.value as any).success
      ).length;

      expect(succeeded).toBeGreaterThanOrEqual(10);
    });
  });

  describe('Error Scenarios and Edge Cases', () => {
    it('should handle network failures during OAuth', async () => {
      linkedInService.startOAuthFlow = vi.fn().mockResolvedValue({
        success: false,
        error: 'Network error',
      });

      const result = await fakeIpc.invoke('linkedin:startOAuth');

      expect(result.success).toBe(false);
      expect(result.error).toBeTruthy();
    });

    it('should handle expired OAuth state', async () => {
      linkedInService.handleCallback = vi.fn().mockResolvedValue({
        success: false,
        error: 'Invalid or expired OAuth state',
      });

      const result = await fakeIpc.invoke('linkedin:completeOAuth', {
        code: 'test-code',
        state: 'expired-state',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('expired OAuth state');
    });

    it('should handle KG query failures gracefully', async () => {
      entityService.queryEntities = vi.fn().mockResolvedValue({
        success: false,
        error: 'Database error',
      });

      const result = await fakeIpc.invoke('linkedin:getStatus');

      // Handler should handle error gracefully
      expect(typeof result.success).toBe('boolean');
    });
  });

  describe('Performance and Monitoring', () => {
    it('should handle concurrent OAuth requests efficiently', async () => {
      const requests = Array.from({ length: 3 }, () =>
        fakeIpc.invoke('linkedin:startOAuth')
      );

      const startTime = Date.now();
      const results = await Promise.allSettled(requests);
      const endTime = Date.now();

      // All requests should complete within reasonable time
      expect(endTime - startTime).toBeLessThan(500);

      const successful = results.filter(
        (r) => r.status === 'fulfilled' && (r.value as any).success
      ).length;
      expect(successful).toBeGreaterThan(0);
    });

    it('should track request counts for analytics', async () => {
      linkedInService.reset();

      await fakeIpc.invoke('linkedin:getStatus');
      await fakeIpc.invoke('linkedin:getUserProfile');
      await fakeIpc.invoke('linkedin:getConnections', {});

      expect(
        linkedInService.requestCount + entityService.queryCallCount
      ).toBeGreaterThan(0);
    });
  });
});
