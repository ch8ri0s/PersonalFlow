/**
 * Connector Registry
 * Central registry for managing data connectors
 * Provides discovery, registration, and lifecycle management
 */

import { logger } from '../../../../utils/logger';
import type {
  IDataConnector,
  ConnectorMetadata,
  ConnectorConfig,
  ValidationResult,
} from './types';
import type { ServiceResult } from '../../../../types/services';

/**
 * ConnectorRegistry manages all available data connectors
 * Uses dependency injection pattern for better testability and flexibility
 */
export class ConnectorRegistry {
  private connectors: Map<string, IDataConnector> = new Map();
  private initialized = false;

  constructor() {
    // Public constructor for dependency injection
  }

  /**
   * Initialize the registry (called once at app startup)
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.warn('ConnectorRegistry already initialized');
      return;
    }

    logger.info('Initializing ConnectorRegistry');
    this.initialized = true;
  }

  /**
   * Register a connector
   */
  register(connector: IDataConnector): void {
    const name = connector.metadata.name;

    if (this.connectors.has(name)) {
      logger.warn(`Connector '${name}' already registered, overwriting`);
    }

    this.connectors.set(name, connector);
    logger.info(`Registered connector: ${name}`, {
      displayName: connector.metadata.displayName,
      sourceType: connector.metadata.sourceType,
      version: connector.metadata.version,
    });
  }

  /**
   * Unregister a connector
   */
  unregister(name: string): boolean {
    const removed = this.connectors.delete(name);
    if (removed) {
      logger.info(`Unregistered connector: ${name}`);
    }
    return removed;
  }

  /**
   * Get a connector by name
   */
  getConnector(name: string): IDataConnector | undefined {
    return this.connectors.get(name);
  }

  /**
   * Check if a connector is registered
   */
  hasConnector(name: string): boolean {
    return this.connectors.has(name);
  }

  /**
   * List all available connectors
   */
  listConnectors(): ConnectorMetadata[] {
    return Array.from(this.connectors.values()).map(
      (connector) => connector.metadata
    );
  }

  /**
   * List connectors by source type
   */
  listConnectorsByType(sourceType: string): ConnectorMetadata[] {
    return Array.from(this.connectors.values())
      .filter((connector) => connector.metadata.sourceType === sourceType)
      .map((connector) => connector.metadata);
  }

  /**
   * Get connectors supporting specific capabilities
   */
  findConnectorsByCapability(
    capability: keyof ConnectorMetadata['capabilities']
  ): ConnectorMetadata[] {
    return (
      Array.from(this.connectors.values())
        // eslint-disable-next-line security/detect-object-injection -- capability is type-safe enum
        .filter((connector) => connector.metadata.capabilities[capability])
        .map((connector) => connector.metadata)
    );
  }

  /**
   * Validate a connector configuration
   */
  async validateConfig(
    config: ConnectorConfig
  ): Promise<ServiceResult<ValidationResult>> {
    try {
      const connector = this.getConnector(config.connectorName);
      if (!connector) {
        return {
          success: false,
          error: `Connector '${config.connectorName}' not found`,
        };
      }

      const result = await connector.validate(config);
      return {
        success: result.valid,
        data: result,
        error: result.valid ? undefined : result.errors?.join(', '),
      };
    } catch (error) {
      logger.error('Config validation error:', error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Validation failed',
      };
    }
  }

  /**
   * Get statistics about registered connectors
   */
  getStats(): {
    total: number;
    bySourceType: Record<string, number>;
    byAuthMethod: Record<string, number>;
    withRealTimeSync: number;
    withIncrementalSync: number;
  } {
    const connectors = Array.from(this.connectors.values());

    const bySourceType: Record<string, number> = {};
    const byAuthMethod: Record<string, number> = {};
    let withRealTimeSync = 0;
    let withIncrementalSync = 0;

    for (const connector of connectors) {
      const { sourceType, authMethod, capabilities } = connector.metadata;

      // eslint-disable-next-line security/detect-object-injection -- sourceType and authMethod are controlled enum values
      bySourceType[sourceType] = (bySourceType[sourceType] || 0) + 1;
      // eslint-disable-next-line security/detect-object-injection -- sourceType and authMethod are controlled enum values
      byAuthMethod[authMethod] = (byAuthMethod[authMethod] || 0) + 1;

      if (capabilities.supportsRealTimeSync) withRealTimeSync++;
      if (capabilities.supportsIncrementalSync) withIncrementalSync++;
    }

    return {
      total: connectors.length,
      bySourceType,
      byAuthMethod,
      withRealTimeSync,
      withIncrementalSync,
    };
  }

  /**
   * Clear all connectors (for testing)
   */
  clear(): void {
    this.connectors.clear();
    logger.info('Cleared all connectors from registry');
  }
}

// Export a default instance for backward compatibility
// Applications should inject their own instance instead
export const connectorRegistry = new ConnectorRegistry();
