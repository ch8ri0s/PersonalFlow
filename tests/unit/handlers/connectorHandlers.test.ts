/**
 * Connector IPC Handlers Unit Tests
 * Tests for data connector IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerConnectorHandlers } from '../../../src/electron/handlers/migrated/connectorHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';

// Mock the connector registry
vi.mock('../../../src/services/kg/integrations/connectors', () => ({
  connectorRegistry: {
    listConnectors: vi.fn(),
    listConnectorsByType: vi.fn(),
    getConnector: vi.fn(),
    validateConfig: vi.fn(),
    getStats: vi.fn(),
  },
}));

// Mock the type guards
vi.mock('../../../src/services/kg/integrations/connectors/typeGuards', () => ({
  toConnectorConfig: vi.fn((config) => config),
}));

import { connectorRegistry } from '../../../src/services/kg/integrations/connectors';

describe('Connector IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;
  let mockConnector: any;

  beforeEach(() => {
    // Create a mock factory that stores handlers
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

    // Create mock connector
    mockConnector = {
      metadata: {
        name: 'test-connector',
        displayName: 'Test Connector',
        description: 'A test connector',
        version: '1.0.0',
      },
      authenticate: vi.fn(),
      isAuthenticated: vi.fn(),
      testConnection: vi.fn(),
      fetchData: vi.fn(),
      disconnect: vi.fn(),
      getRateLimitInfo: vi.fn(),
    };

    // Create mock services
    mockServices = {
      connectorAnalytics: {
        getAnalytics: vi.fn(),
        getAllAnalytics: vi.fn(),
        getHealth: vi.fn(),
        getRecentSyncs: vi.fn(),
        getPerformanceTrends: vi.fn(),
      },
    } as any;

    // Reset mocks
    vi.mocked(connectorRegistry.listConnectors).mockReset();
    vi.mocked(connectorRegistry.listConnectorsByType).mockReset();
    vi.mocked(connectorRegistry.getConnector).mockReset();
    vi.mocked(connectorRegistry.validateConfig).mockReset();
    vi.mocked(connectorRegistry.getStats).mockReset();

    // Register handlers
    registerConnectorHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('should register all 17 connector handlers', () => {
      expect(factory.register).toHaveBeenCalledTimes(17);
    });

    it('should register connector:list handler', () => {
      expect(registeredHandlers.has('connector:list')).toBe(true);
      const handler = registeredHandlers.get('connector:list');
      expect(handler.rateLimit).toEqual({
        maxRequests: 100,
        windowMs: 60000,
      });
    });

    it('should register connector:authenticate handler', () => {
      expect(registeredHandlers.has('connector:authenticate')).toBe(true);
      const handler = registeredHandlers.get('connector:authenticate');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });

    it('should register connector:sync handler', () => {
      expect(registeredHandlers.has('connector:sync')).toBe(true);
      const handler = registeredHandlers.get('connector:sync');
      expect(handler.rateLimit).toEqual({
        maxRequests: 30,
        windowMs: 60000,
      });
    });

    it('should register connector:disconnect handler', () => {
      expect(registeredHandlers.has('connector:disconnect')).toBe(true);
      const handler = registeredHandlers.get('connector:disconnect');
      expect(handler.rateLimit).toEqual({
        maxRequests: 10,
        windowMs: 60000,
      });
    });
  });

  describe('connector:list Handler', () => {
    it('should list all connectors', async () => {
      const mockConnectors = [
        { name: 'linkedin', displayName: 'LinkedIn' },
        { name: 'gmail', displayName: 'Gmail' },
      ];

      vi.mocked(connectorRegistry.listConnectors).mockReturnValue(
        mockConnectors as any
      );

      const handler = registeredHandlers.get('connector:list');
      const result = await handler.handler({});

      expect(result).toEqual({
        success: true,
        data: mockConnectors,
      });
    });
  });

  describe('connector:list-by-type Handler', () => {
    it('should list connectors by source type', async () => {
      const mockConnectors = [{ name: 'linkedin', displayName: 'LinkedIn' }];

      vi.mocked(connectorRegistry.listConnectorsByType).mockReturnValue(
        mockConnectors as any
      );

      const handler = registeredHandlers.get('connector:list-by-type');
      const result = await handler.handler({ sourceType: 'social' });

      expect(result).toEqual({
        success: true,
        data: mockConnectors,
      });
      expect(connectorRegistry.listConnectorsByType).toHaveBeenCalledWith(
        'social'
      );
    });
  });

  describe('connector:get-metadata Handler', () => {
    it('should get connector metadata', async () => {
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(mockConnector);

      const handler = registeredHandlers.get('connector:get-metadata');
      const result = await handler.handler({ name: 'test-connector' });

      expect(result).toEqual({
        success: true,
        data: mockConnector.metadata,
      });
    });

    it('should return error for non-existent connector', async () => {
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(null);

      const handler = registeredHandlers.get('connector:get-metadata');
      const result = await handler.handler({ name: 'non-existent' });

      expect(result).toEqual({
        success: false,
        error: "Connector 'non-existent' not found",
      });
    });
  });

  describe('connector:validate Handler', () => {
    it('should validate connector configuration', async () => {
      const mockValidationResult = { success: true, data: { valid: true } };
      vi.mocked(connectorRegistry.validateConfig).mockResolvedValue(
        mockValidationResult as any
      );

      const handler = registeredHandlers.get('connector:validate');
      const result = await handler.handler({
        connectorName: 'test-connector',
        credentials: { apiKey: 'test-key' },
      });

      expect(result).toEqual(mockValidationResult);
    });
  });

  describe('connector:authenticate Handler', () => {
    it('should authenticate connector', async () => {
      const mockAuthResult = {
        success: true,
        data: { integrationId: 'int-123' },
      };
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(mockConnector);
      mockConnector.authenticate.mockResolvedValue(mockAuthResult);

      const handler = registeredHandlers.get('connector:authenticate');
      const result = await handler.handler({
        name: 'test-connector',
        credentials: { apiKey: 'test-key' },
      });

      expect(result).toEqual(mockAuthResult);
      expect(mockConnector.authenticate).toHaveBeenCalledWith({
        apiKey: 'test-key',
      });
    });

    it('should return error for non-existent connector', async () => {
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(null);

      const handler = registeredHandlers.get('connector:authenticate');
      const result = await handler.handler({
        name: 'non-existent',
        credentials: {},
      });

      expect(result).toEqual({
        success: false,
        error: "Connector 'non-existent' not found",
      });
    });
  });

  describe('connector:is-authenticated Handler', () => {
    it('should check authentication status', async () => {
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(mockConnector);
      mockConnector.isAuthenticated.mockResolvedValue(true);

      const handler = registeredHandlers.get('connector:is-authenticated');
      const result = await handler.handler({
        name: 'test-connector',
        integrationId: 'int-123',
      });

      expect(result).toEqual({
        success: true,
        data: true,
      });
    });
  });

  describe('connector:test-connection Handler', () => {
    it('should test connection', async () => {
      const mockTestResult = { success: true, data: { connected: true } };
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(mockConnector);
      mockConnector.testConnection.mockResolvedValue(mockTestResult);

      const handler = registeredHandlers.get('connector:test-connection');
      const result = await handler.handler({
        name: 'test-connector',
        integrationId: 'int-123',
      });

      expect(result).toEqual(mockTestResult);
    });
  });

  describe('connector:sync Handler', () => {
    it('should sync data', async () => {
      const mockSyncResult = {
        success: true,
        data: { synced: 50, cursor: 'next-page' },
      };
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(mockConnector);
      mockConnector.fetchData.mockResolvedValue(mockSyncResult);

      const handler = registeredHandlers.get('connector:sync');
      const result = await handler.handler({
        name: 'test-connector',
        options: { integrationId: 'int-123', limit: 100 },
      });

      expect(result).toEqual(mockSyncResult);
      expect(mockConnector.fetchData).toHaveBeenCalledWith({
        integrationId: 'int-123',
        limit: 100,
      });
    });
  });

  describe('connector:get-rate-limit Handler', () => {
    it('should get rate limit info', async () => {
      const mockRateLimitInfo = {
        success: true,
        data: {
          remaining: 100,
          limit: 1000,
          resetAt: new Date(),
        },
      };
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(mockConnector);
      mockConnector.getRateLimitInfo.mockResolvedValue(mockRateLimitInfo);

      const handler = registeredHandlers.get('connector:get-rate-limit');
      const result = await handler.handler({
        name: 'test-connector',
        integrationId: 'int-123',
      });

      expect(result).toEqual(mockRateLimitInfo);
    });

    it('should return default rate limit when not available', async () => {
      const connectorWithoutRateLimit = { ...mockConnector };
      delete connectorWithoutRateLimit.getRateLimitInfo;
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(
        connectorWithoutRateLimit
      );

      const handler = registeredHandlers.get('connector:get-rate-limit');
      const result = await handler.handler({
        name: 'test-connector',
        integrationId: 'int-123',
      });

      expect(result.success).toBe(true);
      expect(result.data.remaining).toBe(Infinity);
      expect(result.data.limit).toBe(Infinity);
    });
  });

  describe('connector:disconnect Handler', () => {
    it('should disconnect connector', async () => {
      const mockDisconnectResult = { success: true };
      vi.mocked(connectorRegistry.getConnector).mockReturnValue(mockConnector);
      mockConnector.disconnect.mockResolvedValue(mockDisconnectResult);

      const handler = registeredHandlers.get('connector:disconnect');
      const result = await handler.handler({
        name: 'test-connector',
        integrationId: 'int-123',
      });

      expect(result).toEqual(mockDisconnectResult);
    });
  });

  describe('connector:stats Handler', () => {
    it('should get connector statistics', async () => {
      const mockStats = {
        totalConnectors: 5,
        activeConnections: 3,
      };
      vi.mocked(connectorRegistry.getStats).mockReturnValue(mockStats);

      const handler = registeredHandlers.get('connector:stats');
      const result = await handler.handler({});

      expect(result).toEqual({
        success: true,
        data: mockStats,
      });
    });
  });

  describe('Analytics Handlers', () => {
    describe('connector:get-analytics Handler', () => {
      it('should get analytics for specific connector', async () => {
        const mockAnalytics = {
          totalSyncs: 100,
          successRate: 0.95,
        };
        mockServices.connectorAnalytics!.getAnalytics = vi
          .fn()
          .mockResolvedValue(mockAnalytics);

        const handler = registeredHandlers.get('connector:get-analytics');
        const result = await handler.handler({ name: 'test-connector' });

        expect(result).toEqual({
          success: true,
          data: mockAnalytics,
        });
      });

      it('should return error when analytics service not available', async () => {
        const servicesWithoutAnalytics = {} as Services;
        registerConnectorHandlers(factory, servicesWithoutAnalytics);

        const handler = registeredHandlers.get('connector:get-analytics');
        const result = await handler.handler({ name: 'test-connector' });

        expect(result).toEqual({
          success: false,
          error: 'Analytics service not initialized',
        });
      });
    });

    describe('connector:get-all-analytics Handler', () => {
      it('should get all analytics', async () => {
        const mockAnalyticsMap = new Map([
          ['linkedin', { totalSyncs: 50 }],
          ['gmail', { totalSyncs: 100 }],
        ]);
        mockServices.connectorAnalytics!.getAllAnalytics = vi
          .fn()
          .mockResolvedValue(mockAnalyticsMap);

        const handler = registeredHandlers.get('connector:get-all-analytics');
        const result = await handler.handler({});

        expect(result.success).toBe(true);
        expect(result.data).toEqual({
          linkedin: { totalSyncs: 50 },
          gmail: { totalSyncs: 100 },
        });
      });
    });

    describe('connector:get-health Handler', () => {
      it('should get connector health status', async () => {
        const mockHealth = { status: 'healthy', lastCheck: new Date() };
        mockServices.connectorAnalytics!.getHealth = vi
          .fn()
          .mockResolvedValue(mockHealth);

        const handler = registeredHandlers.get('connector:get-health');
        const result = await handler.handler({ name: 'test-connector' });

        expect(result).toEqual({
          success: true,
          data: mockHealth,
        });
      });
    });

    describe('connector:get-all-health Handler', () => {
      it('should get all connector health statuses', async () => {
        const mockConnectors = [{ name: 'linkedin' }, { name: 'gmail' }];
        vi.mocked(connectorRegistry.listConnectors).mockReturnValue(
          mockConnectors as any
        );
        mockServices.connectorAnalytics!.getHealth = vi
          .fn()
          .mockResolvedValue({ status: 'healthy' });

        const handler = registeredHandlers.get('connector:get-all-health');
        const result = await handler.handler({});

        expect(result.success).toBe(true);
        expect(Object.keys(result.data)).toContain('linkedin');
        expect(Object.keys(result.data)).toContain('gmail');
      });
    });

    describe('connector:get-recent-syncs Handler', () => {
      it('should get recent syncs', async () => {
        const mockSyncs = [
          { id: 'sync-1', timestamp: new Date() },
          { id: 'sync-2', timestamp: new Date() },
        ];
        mockServices.connectorAnalytics!.getRecentSyncs = vi
          .fn()
          .mockResolvedValue(mockSyncs);

        const handler = registeredHandlers.get('connector:get-recent-syncs');
        const result = await handler.handler({
          name: 'test-connector',
          limit: 10,
        });

        expect(result).toEqual({
          success: true,
          data: mockSyncs,
        });
      });
    });

    describe('connector:get-performance-trends Handler', () => {
      it('should get performance trends', async () => {
        const mockTrends = {
          syncDuration: [100, 110, 95],
          errorRate: [0.01, 0.02, 0.01],
        };
        mockServices.connectorAnalytics!.getPerformanceTrends = vi
          .fn()
          .mockResolvedValue(mockTrends);

        const handler = registeredHandlers.get(
          'connector:get-performance-trends'
        );
        const result = await handler.handler({
          name: 'test-connector',
          days: 7,
        });

        expect(result).toEqual({
          success: true,
          data: mockTrends,
        });
      });
    });
  });

  describe('Rate Limiting Configuration', () => {
    it('should have stricter limits for authentication', () => {
      const authHandler = registeredHandlers.get('connector:authenticate');
      const disconnectHandler = registeredHandlers.get('connector:disconnect');

      expect(authHandler.rateLimit.maxRequests).toBe(10);
      expect(disconnectHandler.rateLimit.maxRequests).toBe(10);
    });

    it('should have moderate limits for sync operations', () => {
      const syncHandler = registeredHandlers.get('connector:sync');
      const testHandler = registeredHandlers.get('connector:test-connection');

      expect(syncHandler.rateLimit.maxRequests).toBe(30);
      expect(testHandler.rateLimit.maxRequests).toBe(20);
    });

    it('should have higher limits for read operations', () => {
      const listHandler = registeredHandlers.get('connector:list');
      const statsHandler = registeredHandlers.get('connector:stats');
      const analyticsHandler = registeredHandlers.get(
        'connector:get-analytics'
      );

      expect(listHandler.rateLimit.maxRequests).toBe(100);
      expect(statsHandler.rateLimit.maxRequests).toBe(100);
      expect(analyticsHandler.rateLimit.maxRequests).toBe(100);
    });
  });
});
