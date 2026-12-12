// SPDX-License-Identifier: EUPL-1.2
/**
 * Connector IPC Handlers using Factory Pattern
 * Handles IPC communication for data connector operations
 */

import { z } from 'zod';
import { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { ConnectorHandlerServices } from './connector-services.types';
import { logger } from '../../../utils/logger';
import { connectorRegistry } from '../../../services/kg/integrations/connectors';

/**
 * Zod schemas for request validation
 */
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

/**
 * Register connector IPC handlers with factory pattern
 * @param factory IPC handler factory
 * @param services Narrow service slice — see ConnectorHandlerServices
 */

export function registerConnectorHandlers(
  factory: IPCHandlerFactory,
  services: ConnectorHandlerServices
): void {
  logger.info('Registering connector IPC handlers with factory');

  // Get analytics service from dependency injection
  const analyticsService = services.connectorAnalytics;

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
      return await connector.authenticate(
        params.credentials as Record<string, string>
      );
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

      const authenticated = await connector.isAuthenticated(
        params.integrationId
      );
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

      const syncs = await analyticsService.getRecentSyncs(
        params.name,
        params.limit
      );
      return {
        success: true,
        data: syncs,
      };
    },
  });

  logger.info('Connector IPC handlers registered with factory');
}
