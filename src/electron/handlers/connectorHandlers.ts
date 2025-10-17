/**
 * Connector IPC Handlers
 * Handles IPC communication for data connector operations
 */

import { ipcMain } from 'electron';
import { z } from 'zod';
import { logger } from '../../utils/logger';
import { connectorRegistry } from '../../services/kg/integrations/connectors';
import type { ConnectorConfig, SyncOptions } from '../../services/kg/integrations/connectors/types';

/**
 * Zod schemas for request validation
 */
const ConnectorConfigSchema = z.object({
  connectorName: z.string().min(1),
  credentials: z.record(z.string()),
  settings: z.record(z.any()).optional(),
  integrationId: z.string().optional(),
});

const SyncOptionsSchema = z.object({
  integrationId: z.string().min(1),
  since: z.string().datetime().optional(),
  limit: z.number().positive().optional(),
  cursor: z.string().optional(),
  query: z.record(z.any()).optional(),
});

/**
 * Register connector IPC handlers
 */
export function registerConnectorHandlers(): void {
  logger.info('Registering connector IPC handlers');

  /**
   * List all available connectors
   */
  ipcMain.handle('connector:list', async () => {
    try {
      const connectors = connectorRegistry.listConnectors();
      return {
        success: true,
        data: connectors,
      };
    } catch (error) {
      logger.error('Failed to list connectors:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to list connectors',
      };
    }
  });

  /**
   * List connectors by source type
   */
  ipcMain.handle('connector:list-by-type', async (event, { sourceType }: { sourceType: string }) => {
    try {
      const connectors = connectorRegistry.listConnectorsByType(sourceType);
      return {
        success: true,
        data: connectors,
      };
    } catch (error) {
      logger.error('Failed to list connectors by type:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to list connectors',
      };
    }
  });

  /**
   * Get connector metadata
   */
  ipcMain.handle('connector:get-metadata', async (event, { name }: { name: string }) => {
    try {
      const connector = connectorRegistry.getConnector(name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${name}' not found`,
        };
      }

      return {
        success: true,
        data: connector.metadata,
      };
    } catch (error) {
      logger.error('Failed to get connector metadata:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get metadata',
      };
    }
  });

  /**
   * Validate connector configuration
   */
  ipcMain.handle('connector:validate', async (event, config: ConnectorConfig) => {
    try {
      const validated = ConnectorConfigSchema.parse(config);
      return await connectorRegistry.validateConfig(validated);
    } catch (error) {
      logger.error('Config validation error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Validation failed',
      };
    }
  });

  /**
   * Authenticate with a connector
   */
  ipcMain.handle('connector:authenticate', async (event, { name, credentials }: { name: string; credentials: Record<string, string> }) => {
    try {
      const connector = connectorRegistry.getConnector(name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${name}' not found`,
        };
      }

      return await connector.authenticate(credentials);
    } catch (error) {
      logger.error('Authentication error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Authentication failed',
      };
    }
  });

  /**
   * Check if connector is authenticated
   */
  ipcMain.handle('connector:is-authenticated', async (event, { name, integrationId }: { name: string; integrationId: string }) => {
    try {
      const connector = connectorRegistry.getConnector(name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${name}' not found`,
        };
      }

      const authenticated = await connector.isAuthenticated(integrationId);
      return {
        success: true,
        data: authenticated,
      };
    } catch (error) {
      logger.error('Authentication check error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Authentication check failed',
      };
    }
  });

  /**
   * Test connector connection
   */
  ipcMain.handle('connector:test-connection', async (event, { name, integrationId }: { name: string; integrationId: string }) => {
    try {
      const connector = connectorRegistry.getConnector(name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${name}' not found`,
        };
      }

      return await connector.testConnection(integrationId);
    } catch (error) {
      logger.error('Connection test error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Connection test failed',
      };
    }
  });

  /**
   * Sync data from connector
   */
  ipcMain.handle('connector:sync', async (event, { name, options }: { name: string; options: SyncOptions }) => {
    try {
      const connector = connectorRegistry.getConnector(name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${name}' not found`,
        };
      }

      // Validate sync options
      const validatedOptions = SyncOptionsSchema.parse({
        ...options,
        since: options.since ? options.since.toISOString() : undefined,
      });

      // Convert since back to Date if present
      const syncOptions: SyncOptions = {
        ...validatedOptions,
        since: validatedOptions.since ? new Date(validatedOptions.since) : undefined,
      };

      return await connector.fetchData(syncOptions);
    } catch (error) {
      logger.error('Sync error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Sync failed',
      };
    }
  });

  /**
   * Get rate limit information
   */
  ipcMain.handle('connector:get-rate-limit', async (event, { name, integrationId }: { name: string; integrationId: string }) => {
    try {
      const connector = connectorRegistry.getConnector(name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${name}' not found`,
        };
      }

      if (connector.getRateLimitInfo) {
        return await connector.getRateLimitInfo(integrationId);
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
    } catch (error) {
      logger.error('Rate limit check error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Rate limit check failed',
      };
    }
  });

  /**
   * Disconnect connector
   */
  ipcMain.handle('connector:disconnect', async (event, { name, integrationId }: { name: string; integrationId: string }) => {
    try {
      const connector = connectorRegistry.getConnector(name);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${name}' not found`,
        };
      }

      return await connector.disconnect(integrationId);
    } catch (error) {
      logger.error('Disconnect error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Disconnect failed',
      };
    }
  });

  /**
   * Get connector registry statistics
   */
  ipcMain.handle('connector:stats', async () => {
    try {
      const stats = connectorRegistry.getStats();
      return {
        success: true,
        data: stats,
      };
    } catch (error) {
      logger.error('Failed to get connector stats:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get stats',
      };
    }
  });

  logger.info('Connector IPC handlers registered');
}
