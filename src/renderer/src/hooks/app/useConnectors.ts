// SPDX-License-Identifier: EUPL-1.2
/**
 * Connectors Hook
 * Provides unified interface for managing all data connectors
 * Replaces service-specific hooks with dynamic connector discovery
 */

import { useState, useCallback, useEffect } from 'react';
import { logger } from '../../utils/logger';
import { useToast } from './useToast';

export interface ConnectorMetadata {
  name: string;
  displayName: string;
  description: string;
  sourceType: 'email' | 'social' | 'crm' | 'file' | 'calendar' | 'messaging';
  authMethod: 'oauth2' | 'api_key' | 'basic_auth' | 'jwt' | 'none';
  requiredCredentials: string[];
  optionalCredentials?: string[];
  capabilities: {
    supportsIncrementalSync: boolean;
    supportsRealTimeSync: boolean;
    supportsBidirectionalSync: boolean;
    supportsPagination: boolean;
    supportsRemoteSearch: boolean;
    hasRateLimits: boolean;
  };
  version: string;
  icon?: string;
}

export interface ConnectorStatus {
  connectorName: string;
  connected: boolean;
  integrationId?: string;
  userEmail?: string;
  lastSync?: Date;
  error?: string;
  isLoading?: boolean;
}

export interface ConnectorStats {
  total: number;
  bySourceType: Record<string, number>;
  byAuthMethod: Record<string, number>;
  withRealTimeSync: number;
  withIncrementalSync: number;
}

export interface ConnectorAnalytics {
  connectorName: string;
  totalSyncs: number;
  lastSync?: Date;
  errorRate: number;
  avgResponseTime: number;
  dataVolume: number;
}

interface UseConnectorsReturn {
  // Discovery
  connectors: ConnectorMetadata[];
  connectorsByType: (type: string) => ConnectorMetadata[];
  getConnector: (name: string) => ConnectorMetadata | undefined;
  stats: ConnectorStats | null;

  // Status Management
  statuses: Map<string, ConnectorStatus>;
  getStatus: (connectorName: string) => ConnectorStatus | undefined;
  isConnected: (connectorName: string) => boolean;

  // Actions
  connect: (
    connectorName: string,
    credentials?: Record<string, string>
  ) => Promise<void>;
  disconnect: (connectorName: string) => Promise<void>;
  testConnection: (connectorName: string) => Promise<boolean>;
  refresh: (connectorName: string) => Promise<void>;

  // Analytics
  analytics: Map<string, ConnectorAnalytics>;
  getAnalytics: (connectorName: string) => ConnectorAnalytics | undefined;

  // Loading
  isLoading: boolean;
  loadAll: () => Promise<void>;
}

/**
 * Hook for managing all data connectors
 * Provides unified interface for connector discovery, authentication, and monitoring
 */

export const useConnectors = (): UseConnectorsReturn => {
  const [connectors, setConnectors] = useState<ConnectorMetadata[]>([]);
  const [stats, setStats] = useState<ConnectorStats | null>(null);
  const [statuses, setStatuses] = useState<Map<string, ConnectorStatus>>(
    new Map()
  );
  const [analytics, setAnalytics] = useState<Map<string, ConnectorAnalytics>>(
    new Map()
  );
  const [isLoading, setIsLoading] = useState(false);

  const toast = useToast();

  /**
   * Load all available connectors from registry
   */
  const loadConnectors = useCallback(async () => {
    try {
      logger.info('[useConnectors] Loading available connectors...');
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients. Blocked: connectorClient uses transformToSnakeCase, but the connector:* Zod schemas require camelCase (integrationId), so routing through it today would fail validation.
      const result = await window.kg.invoke('connector:list', {});

      if (result.success && result.data) {
        logger.info('[useConnectors] Loaded connectors:', result.data);
        setConnectors(result.data);
      } else {
        logger.error(
          '[useConnectors] Failed to load connectors:',
          result.error
        );
      }
    } catch (error) {
      logger.error('[useConnectors] Error loading connectors:', error as Error);
    }
  }, []);

  /**
   * Load connector registry statistics
   */
  const loadStats = useCallback(async () => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients. Blocked: connectorClient uses transformToSnakeCase, but the connector:* Zod schemas require camelCase (integrationId), so routing through it today would fail validation.
      const result = await window.kg.invoke('connector:stats', {});

      if (result.success && result.data) {
        setStats(result.data);
      }
    } catch (error) {
      logger.error('[useConnectors] Error loading stats:', error as Error);
    }
  }, []);

  /**
   * Load status for a specific connector
   */
  const loadStatus = useCallback(
    async (connectorName: string, integrationId?: string) => {
      try {
        // Use unified connector API for all connectors
        if (!integrationId) {
          logger.debug(
            `[useConnectors] No integration ID provided for ${connectorName}`
          );
          return;
        }

        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients. Blocked: connectorClient uses transformToSnakeCase, but the connector:* Zod schemas require camelCase (integrationId), so routing through it today would fail validation.
        const result = await window.kg.invoke('connector:is-authenticated', {
          name: connectorName,
          integrationId,
        });

        if (result?.success) {
          const status: ConnectorStatus = {
            connectorName,
            connected: result.data?.connected || result.data === true,
            integrationId,
            userEmail: result.data?.email,
            lastSync: result.data?.lastSync
              ? new Date(result.data.lastSync)
              : undefined,
          };

          setStatuses((prev) => new Map(prev).set(connectorName, status));
        }
      } catch (error) {
        logger.error(
          `[useConnectors] Error loading status for ${connectorName}:`,
          error as Error
        );
      }
    },
    []
  );

  /**
   * Load analytics for a specific connector
   */
  const loadAnalytics = useCallback(async (connectorName: string) => {
    try {
      // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients. Blocked: connectorClient uses transformToSnakeCase, but the connector:* Zod schemas require camelCase (integrationId), so routing through it today would fail validation.
      const result = await window.kg.invoke('connector:get-analytics', {
        name: connectorName,
      });

      if (result.success && result.data) {
        setAnalytics((prev) => new Map(prev).set(connectorName, result.data));
      }
    } catch {
      logger.debug(
        `[useConnectors] Analytics not available for ${connectorName}`
      );
    }
  }, []);

  /**
   * Load all data
   */
  const loadAll = useCallback(async () => {
    setIsLoading(true);
    try {
      await Promise.all([loadConnectors(), loadStats()]);

      // Load status for each discovered connector
      const statusPromises = connectors.map((connector) =>
        loadStatus(connector.name)
      );
      await Promise.all(statusPromises);

      // Load analytics
      const analyticsPromises = connectors.map((connector) =>
        loadAnalytics(connector.name)
      );
      await Promise.all(analyticsPromises);
    } finally {
      setIsLoading(false);
    }
  }, [loadConnectors, loadStats, connectors, loadStatus, loadAnalytics]);

  /**
   * Connect to a connector
   */
  const connect = useCallback(
    async (connectorName: string, credentials?: Record<string, string>) => {
      try {
        logger.info(`[useConnectors] Connecting to ${connectorName}...`);

        // Update loading state
        setStatuses((prev) => {
          const updated = new Map(prev);
          const current = updated.get(connectorName) || {
            connectorName,
            connected: false,
          };
          updated.set(connectorName, { ...current, isLoading: true });
          return updated;
        });

        // Use unified connector API for all connectors
        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients. Blocked: connectorClient uses transformToSnakeCase, but the connector:* Zod schemas require camelCase (integrationId), so routing through it today would fail validation.
        const result = await window.kg.invoke('connector:authenticate', {
          name: connectorName,
          credentials,
        });

        if (result?.success) {
          logger.info(
            `[useConnectors] ${connectorName} connected successfully`
          );
          await loadStatus(connectorName, result.data?.integration_id);

          toast.success(`${connectorName} connected`, {
            description: 'Your integration has been set up successfully',
          });
        } else {
          throw new Error(result?.error || 'Connection failed');
        }
      } catch (error) {
        logger.error(
          `[useConnectors] Failed to connect ${connectorName}:`,
          error as Error
        );

        // Update error state
        setStatuses((prev) => {
          const updated = new Map(prev);
          const current = updated.get(connectorName) || {
            connectorName,
            connected: false,
          };
          updated.set(connectorName, {
            ...current,
            isLoading: false,
            error: error instanceof Error ? error.message : 'Connection failed',
          });
          return updated;
        });

        toast.error(`Failed to connect ${connectorName}`, {
          description:
            error instanceof Error
              ? error.message
              : 'Please check your credentials and try again',
        });

        throw error;
      } finally {
        // Clear loading state
        setStatuses((prev) => {
          const updated = new Map(prev);
          const current = updated.get(connectorName);
          if (current) {
            updated.set(connectorName, { ...current, isLoading: false });
          }
          return updated;
        });
      }
    },
    [loadStatus, toast]
  );

  /**
   * Disconnect from a connector
   */
  const disconnect = useCallback(
    async (connectorName: string) => {
      try {
        logger.info(`[useConnectors] Disconnecting ${connectorName}...`);

        const status = statuses.get(connectorName);
        let result;

        if (status?.integrationId) {
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients. Blocked: connectorClient uses transformToSnakeCase, but the connector:* Zod schemas require camelCase (integrationId), so routing through it today would fail validation.
          result = await window.kg.invoke('connector:disconnect', {
            name: connectorName,
            integrationId: status.integrationId,
          });
        } else {
          // Use legacy handler
          // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients; see MEMORY.md
          result = await window.kg.invoke(`${connectorName}:disconnect`, {});
        }

        if (result?.success) {
          setStatuses((prev) => {
            const updated = new Map(prev);
            updated.set(connectorName, { connectorName, connected: false });
            return updated;
          });

          toast.success(`${connectorName} disconnected`, {
            description: 'Your integration has been removed',
          });
        } else {
          throw new Error(result?.error || 'Disconnection failed');
        }
      } catch (error) {
        logger.error(
          `[useConnectors] Failed to disconnect ${connectorName}:`,
          error as Error
        );
        toast.error(`Failed to disconnect ${connectorName}`, {
          description:
            error instanceof Error
              ? error.message
              : 'An unexpected error occurred',
        });
        throw error;
      }
    },
    [statuses, toast]
  );

  /**
   * Test connection to a connector
   */
  const testConnection = useCallback(
    async (connectorName: string): Promise<boolean> => {
      try {
        const status = statuses.get(connectorName);
        if (!status?.integrationId) {
          return false;
        }

        // eslint-disable-next-line no-restricted-syntax -- TODO(ipc-migration): migrate to typed client in src/renderer/src/ipc/clients. Blocked: connectorClient uses transformToSnakeCase, but the connector:* Zod schemas require camelCase (integrationId), so routing through it today would fail validation.
        const result = await window.kg.invoke('connector:test-connection', {
          name: connectorName,
          integrationId: status.integrationId,
        });

        return result.success && result.data?.healthy;
      } catch (error) {
        logger.error(
          `[useConnectors] Connection test failed for ${connectorName}:`,
          error as Error
        );
        return false;
      }
    },
    [statuses]
  );

  /**
   * Refresh connector status
   */
  const refresh = useCallback(
    async (connectorName: string) => {
      try {
        logger.info(`[useConnectors] Refreshing ${connectorName}...`);

        const status = statuses.get(connectorName);
        await loadStatus(connectorName, status?.integrationId);

        toast.success(`${connectorName} refreshed`, {
          description: 'Integration status has been updated',
        });
      } catch (error) {
        logger.error(
          `[useConnectors] Failed to refresh ${connectorName}:`,
          error as Error
        );
        toast.error(`Failed to refresh ${connectorName}`, {
          description:
            error instanceof Error
              ? error.message
              : 'An unexpected error occurred',
        });
        throw error;
      }
    },
    [statuses, loadStatus, toast]
  );

  /**
   * Get connectors by source type
   */
  const connectorsByType = useCallback(
    (type: string): ConnectorMetadata[] => {
      return connectors.filter((c) => c.sourceType === type);
    },
    [connectors]
  );

  /**
   * Get specific connector
   */
  const getConnector = useCallback(
    (name: string): ConnectorMetadata | undefined => {
      return connectors.find((c) => c.name === name);
    },
    [connectors]
  );

  /**
   * Get status for a connector
   */
  const getStatus = useCallback(
    (connectorName: string): ConnectorStatus | undefined => {
      return statuses.get(connectorName);
    },
    [statuses]
  );

  /**
   * Check if connector is connected
   */
  const isConnected = useCallback(
    (connectorName: string): boolean => {
      return statuses.get(connectorName)?.connected || false;
    },
    [statuses]
  );

  /**
   * Get analytics for a connector
   */
  const getAnalytics = useCallback(
    (connectorName: string): ConnectorAnalytics | undefined => {
      return analytics.get(connectorName);
    },
    [analytics]
  );

  // Load initial data
  useEffect(() => {
    loadAll();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    // Discovery
    connectors,
    connectorsByType,
    getConnector,
    stats,

    // Status
    statuses,
    getStatus,
    isConnected,

    // Actions
    connect,
    disconnect,
    testConnection,
    refresh,

    // Analytics
    analytics,
    getAnalytics,

    // Loading
    isLoading,
    loadAll,
  };
};
