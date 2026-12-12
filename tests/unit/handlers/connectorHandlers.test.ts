/**
 * Connector IPC Handlers Unit Tests
 * Tests for data connector IPC handlers with factory pattern
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { registerConnectorHandlers } from '../../../src/electron/handlers/migrated/connectorHandlers';
import { IPCHandlerFactory } from '../../../src/electron/handlers/ipcHandlerFactory';
import type { Services } from '../../../src/types/serviceManager';
import {
  makeMockFactory,
  expectRegisteredChannels,
} from './helpers/handlerTestKit';

// Mock the connector registry
vi.mock('../../../src/services/kg/integrations/connectors', () => ({
  connectorRegistry: {
    listConnectors: vi.fn(),
    getConnector: vi.fn(),
    getStats: vi.fn(),
  },
}));

import { connectorRegistry } from '../../../src/services/kg/integrations/connectors';

describe('Connector IPC Handlers', () => {
  let factory: IPCHandlerFactory;
  let mockServices: Services;
  let registeredHandlers: Map<string, any>;
  let mockConnector: any;

  beforeEach(() => {
    ({ factory, registeredHandlers } = makeMockFactory());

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
      disconnect: vi.fn(),
    };

    // Create mock services
    mockServices = {
      connectorAnalytics: {
        getAnalytics: vi.fn(),
        getRecentSyncs: vi.fn(),
      },
    } as any;

    // Reset mocks
    vi.mocked(connectorRegistry.listConnectors).mockReset();
    vi.mocked(connectorRegistry.getConnector).mockReset();
    vi.mocked(connectorRegistry.getStats).mockReset();

    // Register handlers
    registerConnectorHandlers(factory, mockServices);
  });

  describe('Handler Registration', () => {
    it('registers its channels', () => {
      expectRegisteredChannels(factory, [
        'connector:list',
        'connector:authenticate',
        'connector:is-authenticated',
        'connector:test-connection',
        'connector:disconnect',
        'connector:stats',
        'connector:get-analytics',
        'connector:get-recent-syncs',
      ]);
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
  });
});
