/**
 * Connector IPC Handlers using Factory Pattern
 * Handles IPC communication for data connector operations
 */

import { z } from 'zod';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import { Services } from '../../../types/serviceManager';
import { logger } from '../../../utils/logger';
import { connectorRegistry } from '../../../services/kg/integrations/connectors';
import { ConnectorAnalyticsService } from '../../../services/kg/integrations/connectors/ConnectorAnalyticsService';
import type { SyncOptions } from '../../../services/kg/integrations/connectors/types';

// Analytics service instance (will be initialized when handlers are registered)
let analyticsService: ConnectorAnalyticsService | null = null;

/**
 * Zod schemas for request validation
 */
const ConnectorConfigSchema = z.object({
  connectorName: z.string().min(1),
  credentials: z.record(z.string(), z.string()),
  settings: z.record(z.string(), z.any()).optional(),
  integrationId: z.string().optional(),
});

const SyncOptionsSchema = z.object({
  integrationId: z.string().min(1),
  since: z.string().datetime().optional(),
  limit: z.number().positive().optional(),
  cursor: z.string().optional(),
  query: z.record(z.string(), z.any()).optional(),
});

const ConnectorNameSchema = z.object({
  name: z.string().min(1),
});

const ConnectorAuthSchema = z.object({
  name: z.string().min(1),
  credentials: z.record(z.string(), z.string()),
});

const ConnectorCheckSchema = z.object({
  name: z.string().min(1),
  integrationId: z.string().min(1),
});

const ConnectorSyncSchema = z.object({
  name: z.string().min(1),
  options: z.object({
    integrationId: z.string().min(1),
    since: z.date().optional(),
    limit: z.number().positive().optional(),
    cursor: z.string().optional(),
    query: z.record(z.string(), z.any()).optional(),
  }),
});

const ConnectorSourceTypeSchema = z.object({
  sourceType: z.string().min(1),
});

const ConnectorAnalyticsSchema = z.object({
  name: z.string().min(1),
  limit: z.number().positive().optional(),
  days: z.number().positive().optional(),
});

/**
 * Register connector IPC handlers with factory pattern
 * @param factory IPC handler factory
 * @param services Service manager
 */
/* eslint-disable max-lines-per-function, complexity */
export function registerConnectorHandlers(
  factory: IPCHandlerFactory,
  services: Services
): void {
  logger.info('Registering connector IPC handlers with factory');

  // Initialize analytics service if database provided
  if (services.db && !analyticsService) {
    analyticsService = new ConnectorAnalyticsService(services.db);
    analyticsService.initialize().catch(error => {
      logger.error('Failed to initialize analytics service:', error);
    });
  }

  // Connector: List all connectors
  factory.register({
    channel: 'connector:list',
    schema: z.object({}),
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      const connectors = connectorRegistry.listConnectors();
      return {
        success: true,
        data: connectors,
      };
    },
  });

  // Connector: List by source type
  factory.register({
    channel: 'connector:list-by-type',
    schema: ConnectorSourceTypeSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      const connectors = connectorRegistry.listConnectorsByType(params.sourceType);
      return {
        success: true,
        data: connectors,
      };
    },
  });

  // Connector: Get metadata
  factory.register({
    channel: 'connector:get-metadata',
    schema: ConnectorNameSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      const connector = connectorRegistry.getConnector(params.name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${params.name}' not found`,
        };
      }

      return {
        success: true,
        data: connector.metadata,
      };
    },
  });

  // Connector: Validate configuration
  factory.register({
    channel: 'connector:validate',
    schema: ConnectorConfigSchema,
    rateLimit: { maxRequests: 50, windowMs: 60000 },
    handler: async (config: z.infer<typeof ConnectorConfigSchema>) => {
      // Cast to ConnectorConfig since Zod has already validated the types
      const validConfig = config as any as import('../../../services/kg/integrations/connectors/types').ConnectorConfig;
      return await connectorRegistry.validateConfig(validConfig);
    },
  });

  // Connector: Authenticate
  factory.register({
    channel: 'connector:authenticate',
    schema: ConnectorAuthSchema,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params: z.infer<typeof ConnectorAuthSchema>) => {
      const connector = connectorRegistry.getConnector(params.name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${params.name}' not found`,
        };
      }

      // Cast credentials since Zod has validated Record<string, string>
      return await connector.authenticate(params.credentials as Record<string, string>);
    },
  });

  // Connector: Check authentication
  factory.register({
    channel: 'connector:is-authenticated',
    schema: ConnectorCheckSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      const connector = connectorRegistry.getConnector(params.name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${params.name}' not found`,
        };
      }

      const authenticated = await connector.isAuthenticated(params.integrationId);
      return {
        success: true,
        data: authenticated,
      };
    },
  });

  // Connector: Test connection
  factory.register({
    channel: 'connector:test-connection',
    schema: ConnectorCheckSchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params) => {
      const connector = connectorRegistry.getConnector(params.name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${params.name}' not found`,
        };
      }

      return await connector.testConnection(params.integrationId);
    },
  });

  // Connector: Sync data
  factory.register({
    channel: 'connector:sync',
    schema: ConnectorSyncSchema,
    rateLimit: { maxRequests: 30, windowMs: 60000 },
    handler: async (params) => {
      const connector = connectorRegistry.getConnector(params.name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${params.name}' not found`,
        };
      }

      const syncOptions: SyncOptions = {
        ...params.options,
      };

      return await connector.fetchData(syncOptions);
    },
  });

  // Connector: Get rate limit
  factory.register({
    channel: 'connector:get-rate-limit',
    schema: ConnectorCheckSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      const connector = connectorRegistry.getConnector(params.name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${params.name}' not found`,
        };
      }

      if (connector.getRateLimitInfo) {
        return await connector.getRateLimitInfo(params.integrationId);
      }

      // Default: no rate limiting
      return {
        success: true,
        data: {
          remaining: Infinity,
          limit: Infinity,
          resetAt: new Date(Date.now() + 3600000),
        },
      };
    },
  });

  // Connector: Disconnect
  factory.register({
    channel: 'connector:disconnect',
    schema: ConnectorCheckSchema,
    rateLimit: { maxRequests: 10, windowMs: 60000 },
    handler: async (params) => {
      const connector = connectorRegistry.getConnector(params.name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${params.name}' not found`,
        };
      }

      return await connector.disconnect(params.integrationId);
    },
  });

  // Connector: Get statistics
  factory.register({
    channel: 'connector:stats',
    schema: z.object({}),
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      const stats = connectorRegistry.getStats();
      return {
        success: true,
        data: stats,
      };
    },
  });

  /**
   * Analytics Handlers
   */

  // Connector Analytics: Get analytics for specific connector
  factory.register({
    channel: 'connector:get-analytics',
    schema: ConnectorNameSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      if (!analyticsService) {
        return {
          success: false,
          error: 'Analytics service not initialized',
        };
      }

      const analytics = await analyticsService.getAnalytics(params.name);
      return {
        success: true,
        data: analytics,
      };
    },
  });

  // Connector Analytics: Get all analytics
  factory.register({
    channel: 'connector:get-all-analytics',
    schema: z.object({}),
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      if (!analyticsService) {
        return {
          success: false,
          error: 'Analytics service not initialized',
        };
      }

      const analyticsMap = await analyticsService.getAllAnalytics();
      return {
        success: true,
        data: Object.fromEntries(analyticsMap),
      };
    },
  });

  // Connector Analytics: Get health status
  factory.register({
    channel: 'connector:get-health',
    schema: ConnectorNameSchema,
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      if (!analyticsService) {
        return {
          success: false,
          error: 'Analytics service not initialized',
        };
      }

      const health = await analyticsService.getHealth(params.name);
      return {
        success: true,
        data: health,
      };
    },
  });

  // Connector Analytics: Get all health statuses
  factory.register({
    channel: 'connector:get-all-health',
    schema: z.object({}),
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async () => {
      if (!analyticsService) {
        return {
          success: false,
          error: 'Analytics service not initialized',
        };
      }

      const connectors = connectorRegistry.listConnectors();
      const healthMap = new Map();

      for (const connector of connectors) {
        const health = await analyticsService.getHealth(connector.name);
        healthMap.set(connector.name, health);
      }

      return {
        success: true,
        data: Object.fromEntries(healthMap),
      };
    },
  });

  // Connector Analytics: Get recent syncs
  factory.register({
    channel: 'connector:get-recent-syncs',
    schema: z.object({
      name: z.string().min(1),
      limit: z.number().positive().optional(),
    }),
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      if (!analyticsService) {
        return {
          success: false,
          error: 'Analytics service not initialized',
        };
      }

      const syncs = await analyticsService.getRecentSyncs(params.name, params.limit);
      return {
        success: true,
        data: syncs,
      };
    },
  });

  // Connector Analytics: Get performance trends
  factory.register({
    channel: 'connector:get-performance-trends',
    schema: z.object({
      name: z.string().min(1),
      days: z.number().positive().optional(),
    }),
    rateLimit: { maxRequests: 100, windowMs: 60000 },
    handler: async (params) => {
      if (!analyticsService) {
        return {
          success: false,
          error: 'Analytics service not initialized',
        };
      }

      const trends = await analyticsService.getPerformanceTrends(params.name, params.days);
      return {
        success: true,
        data: trends,
      };
    },
  });

  logger.info('Connector IPC handlers registered with factory');
}

/**
 * Export analytics service for recording sync events
 */
export function getAnalyticsService(): ConnectorAnalyticsService | null {
  return analyticsService;
}
