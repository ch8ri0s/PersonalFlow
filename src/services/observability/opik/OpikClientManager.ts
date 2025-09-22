/**
 * Opik Client Manager
 *
 * Handles the initialization, configuration, and lifecycle management
 * of the Opik client instance.
 */

import { logger } from '../../../utils/logger';
import {
  OpikClient,
  OpikConfig,
  OpikConfiguration,
  OpikClientError,
  DEFAULT_OPIK_CONFIG
} from './types';
import { OpikCircuitBreaker } from './CircuitBreaker';

export interface ClientManagerStatus {
  isInitialized: boolean;
  isEnabled: boolean;
  hasValidConfig: boolean;
  lastInitializationAttempt?: Date;
  initializationError?: string;
}

/**
 * Manages the Opik client lifecycle and configuration
 */
export class OpikClientManager {
  private client: OpikClient | null = null;
  private circuitBreaker: OpikCircuitBreaker;
  private config: OpikConfiguration;
  private lastInitializationAttempt?: Date;
  private initializationError?: string;

  constructor(
    config: OpikConfiguration,
    circuitBreaker?: OpikCircuitBreaker
  ) {
    this.config = { ...DEFAULT_OPIK_CONFIG, ...config };
    this.circuitBreaker = circuitBreaker || new OpikCircuitBreaker(this.config.circuitBreaker);
  }

  /**
   * Initialize the Opik client with current configuration
   */
  async initialize(): Promise<void> {
    this.lastInitializationAttempt = new Date();
    this.initializationError = undefined;

    if (!this.config.enabled) {
      logger.info('[OpikClientManager] Service disabled, skipping initialization');
      this.client = null;
      return;
    }

    if (!this.isConfigurationValid()) {
      const error = 'Invalid configuration: missing apiKey or endpoint';
      this.initializationError = error;
      throw new OpikClientError(error);
    }

    try {
      await this.circuitBreaker.execute(async () => {
        await this.createClient();
        await this.testConnection();
      });

      logger.info('[OpikClientManager] Client initialized successfully', {
        projectName: this.config.projectName,
        endpoint: this.config.endpoint
      });
    } catch (error) {
      this.initializationError = error instanceof Error ? error.message : String(error);
      logger.error('[OpikClientManager] Failed to initialize client', {
        error: this.initializationError
      });
      this.client = null;
      throw error;
    }
  }

  /**
   * Create the Opik client instance
   */
  private async createClient(): Promise<void> {
    try {
      // Dynamic import to handle when opik package is not installed
      let opikModule: any;
      try {
        // Use a safer dynamic import approach
        const { createRequire } = require('module');
        const customRequire = createRequire(__filename);
        opikModule = customRequire('opik');
      } catch (importError) {
        throw new OpikClientError(
          'Opik package not installed. Install with: npm install opik',
          importError instanceof Error ? importError : undefined
        );
      }

      const { Opik } = opikModule;

      const opikConfig: OpikConfig = {
        apiKey: this.config.apiKey!,
        baseUrl: this.config.endpoint!,
      };

      this.client = new Opik(opikConfig) as OpikClient;

      logger.debug('[OpikClientManager] Client instance created', {
        endpoint: this.config.endpoint
      });
    } catch (error) {
      throw new OpikClientError(
        'Failed to create Opik client instance',
        error instanceof Error ? error : undefined
      );
    }
  }

  /**
   * Test the connection to Opik service
   */
  private async testConnection(): Promise<void> {
    if (!this.client) {
      throw new OpikClientError('Client not initialized');
    }

    try {
      await this.client.getOrCreateProject({
        name: this.config.projectName || 'PersonalFlow-CRM'
      });

      logger.debug('[OpikClientManager] Connection test successful');
    } catch (error) {
      throw new OpikClientError(
        'Connection test failed',
        error instanceof Error ? error : undefined
      );
    }
  }

  /**
   * Check if the current configuration is valid
   */
  private isConfigurationValid(): boolean {
    return !!(this.config.apiKey && this.config.endpoint);
  }

  /**
   * Update the configuration and reinitialize if needed
   */
  async updateConfiguration(newConfig: Partial<OpikConfiguration>): Promise<void> {
    const oldConfig = { ...this.config };
    this.config = { ...this.config, ...newConfig };

    // Check if reinitialization is needed
    const configChangeRequiresReinit =
      oldConfig.apiKey !== this.config.apiKey ||
      oldConfig.endpoint !== this.config.endpoint ||
      oldConfig.enabled !== this.config.enabled;

    if (configChangeRequiresReinit) {
      logger.info('[OpikClientManager] Configuration changed, reinitializing client');
      await this.initialize();
    } else {
      logger.debug('[OpikClientManager] Configuration updated without reinitializing');
    }
  }

  /**
   * Get the current client instance
   */
  getClient(): OpikClient | null {
    return this.client;
  }

  /**
   * Check if the client is ready for use
   */
  isReady(): boolean {
    return !!(this.client && this.config.enabled);
  }

  /**
   * Check if the service is enabled
   */
  isEnabled(): boolean {
    return this.config.enabled;
  }

  /**
   * Get current configuration
   */
  getConfiguration(): OpikConfiguration {
    return { ...this.config };
  }

  /**
   * Get circuit breaker instance
   */
  getCircuitBreaker(): OpikCircuitBreaker {
    return this.circuitBreaker;
  }

  /**
   * Get comprehensive status information
   */
  getStatus(): ClientManagerStatus {
    return {
      isInitialized: !!this.client,
      isEnabled: this.config.enabled,
      hasValidConfig: this.isConfigurationValid(),
      lastInitializationAttempt: this.lastInitializationAttempt,
      initializationError: this.initializationError
    };
  }

  /**
   * Flush any pending operations and cleanup
   */
  async flush(): Promise<void> {
    if (this.client) {
      try {
        await this.client.flush();
        logger.debug('[OpikClientManager] Client flushed successfully');
      } catch (error) {
        logger.error('[OpikClientManager] Error flushing client', { error });
        throw new OpikClientError(
          'Failed to flush client',
          error instanceof Error ? error : undefined
        );
      }
    }
  }

  /**
   * Cleanup and disconnect the client
   */
  async disconnect(): Promise<void> {
    if (this.client) {
      try {
        await this.flush();
        this.client = null;
        logger.info('[OpikClientManager] Client disconnected');
      } catch (error) {
        logger.error('[OpikClientManager] Error during disconnect', { error });
        this.client = null; // Force cleanup even if flush fails
        throw error;
      }
    }
  }

  /**
   * Execute an operation with circuit breaker protection
   */
  async executeWithProtection<T>(operation: () => Promise<T>): Promise<T> {
    if (!this.isReady()) {
      throw new OpikClientError('Client not ready');
    }

    return await this.circuitBreaker.execute(operation);
  }
}