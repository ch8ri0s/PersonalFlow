// SPDX-License-Identifier: EUPL-1.2
/**
 * Base Data Connector
 * Abstract base class providing common functionality for all connectors
 */

import { logger } from '../../../../utils/logger';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type {
  IDataConnector,
  ConnectorMetadata,
  ConnectorConfig,
  ValidationResult,
  AuthState,
  HealthCheckResult,
  SyncOptions,
  SyncResult,
  ContactData,
  InteractionData,
  RateLimitInfo,
} from './types';

/**
 * BaseDataConnector implements common connector functionality
 * Concrete connectors extend this class and implement abstract methods
 */
export abstract class BaseDataConnector implements IDataConnector {
  abstract readonly metadata: ConnectorMetadata;

  /**
   * Validate connector configuration
   * Default implementation checks required credentials
   */
  async validate(config: ConnectorConfig): Promise<ValidationResult> {
    const errors: string[] = [];
    const warnings: string[] = [];

    this.validateConnectorName(config, errors);
    this.validateRequiredCredentials(config, errors);
    this.validateCredentialValues(config, errors);
    this.validateUnexpectedCredentials(config, warnings);

    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }

  /**
   * Validate connector name matches
   */
  private validateConnectorName(
    config: ConnectorConfig,
    errors: string[]
  ): void {
    if (config.connectorName !== this.metadata.name) {
      errors.push(
        `Connector name mismatch: expected '${this.metadata.name}', got '${config.connectorName}'`
      );
    }
  }

  /**
   * Validate required credentials are present
   */
  private validateRequiredCredentials(
    config: ConnectorConfig,
    errors: string[]
  ): void {
    for (const field of this.metadata.requiredCredentials) {
      if (!config.credentials[field]) {
        errors.push(`Missing required credential: ${field}`);
      }
    }
  }

  /**
   * Validate credential values are not empty
   */
  private validateCredentialValues(
    config: ConnectorConfig,
    errors: string[]
  ): void {
    for (const [key, value] of Object.entries(config.credentials)) {
      if (!value || value.trim() === '') {
        errors.push(`Credential '${key}' is empty`);
      }
    }
  }

  /**
   * Check for unexpected credentials
   */
  private validateUnexpectedCredentials(
    config: ConnectorConfig,
    warnings: string[]
  ): void {
    const allCredentials = [
      ...this.metadata.requiredCredentials,
      ...(this.metadata.optionalCredentials || []),
    ];
    for (const key of Object.keys(config.credentials)) {
      if (!allCredentials.includes(key)) {
        warnings.push(`Unexpected credential: ${key}`);
      }
    }
  }

  /**
   * Helper: wrap an OAuth start-flow call into the connector AuthState
   * shape. The browser round-trip has not completed at this point, so the
   * returned state is `authenticated: false` with the auth handoff data in
   * `metadata`.
   */
  protected async authenticateViaOAuthStart(
    startFlow: () => Promise<
      ServiceResult<{ auth_url: string; state: string; integration_id: string }>
    >,
    fallbackError: string
  ): Promise<ServiceResult<AuthState>> {
    try {
      const result = await startFlow();
      if (!result.success || !result.data) {
        return {
          success: false,
          error: result.error || fallbackError,
        };
      }

      return {
        success: true,
        data: {
          authenticated: false, // Not fully authenticated until callback completes
          metadata: {
            auth_url: result.data.auth_url,
            state: result.data.state,
            integration_id: result.data.integration_id,
          },
        },
      };
    } catch (error) {
      this.logError(error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Authentication failed',
      };
    }
  }

  /**
   * Abstract methods that concrete connectors must implement
   */
  abstract authenticate(
    credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>>;

  abstract isAuthenticated(integrationId: string): Promise<boolean>;

  abstract fetchData(options: SyncOptions): Promise<ServiceResult<SyncResult>>;

  abstract extractContacts(data: any[]): Promise<ContactData[]>;

  abstract extractInteractions(data: any[]): Promise<InteractionData[]>;

  abstract disconnect(integrationId: string): Promise<ServiceResult<void>>;

  /**
   * Test connection to the service
   * Default implementation calls isAuthenticated
   */
  async testConnection(
    integrationId: string
  ): Promise<ServiceResult<HealthCheckResult>> {
    const startTime = Date.now();
    try {
      const authenticated = await this.isAuthenticated(integrationId);
      const responseTime = Date.now() - startTime;

      if (authenticated) {
        return {
          success: true,
          data: {
            healthy: true,
            message: 'Connection successful',
            responseTime,
            lastCheck: new Date(),
          },
        };
      } else {
        return {
          success: false,
          error: 'Not authenticated',
          data: {
            healthy: false,
            message: 'Authentication required',
            responseTime,
            lastCheck: new Date(),
          },
        };
      }
    } catch (error) {
      const responseTime = Date.now() - startTime;
      logger.error(
        `Connection test failed for ${this.metadata.name}:`,
        error as Error
      );
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Connection test failed',
        data: {
          healthy: false,
          message: 'Connection test failed',
          responseTime,
          lastCheck: new Date(),
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      };
    }
  }

  /**
   * Get rate limit information (optional)
   * Override this method if the connector supports rate limiting
   */
  async getRateLimitInfo(
    _integrationId: string
  ): Promise<ServiceResult<RateLimitInfo>> {
    // Default: no rate limiting
    return {
      success: true,
      data: {
        remaining: Infinity,
        limit: Infinity,
        resetAt: new Date(Date.now() + 3600000), // 1 hour from now
      },
    };
  }

  /**
   * Helper: Log connector activity
   */
  protected logActivity(
    activity: string,
    metadata?: Record<string, any>
  ): void {
    logger.info(`[${this.metadata.name}] ${activity}`, {
      connector: this.metadata.name,
      ...metadata,
    });
  }

  /**
   * Helper: Log connector error
   */
  protected logError(
    error: Error | string,
    metadata?: Record<string, any>
  ): void {
    const errorMessage = error instanceof Error ? error.message : error;
    logger.error(`[${this.metadata.name}] ${errorMessage}`, {
      connector: this.metadata.name,
      error: error instanceof Error ? error : new Error(error),
      ...metadata,
    });
  }

  /**
   * Helper: Create a service result
   */
  protected createResult<T>(
    success: boolean,
    data?: T,
    error?: string
  ): ServiceResult<T> {
    return {
      success,
      data,
      error,
    };
  }

  /**
   * Helper: Validate sync options
   */
  protected validateSyncOptions(options: SyncOptions): ValidationResult {
    const errors: string[] = [];

    if (!options.integrationId) {
      errors.push('Integration ID is required');
    }

    if (options.limit !== undefined && options.limit <= 0) {
      errors.push('Limit must be greater than 0');
    }

    if (options.since && options.since > new Date()) {
      errors.push('Since date cannot be in the future');
    }

    return {
      valid: errors.length === 0,
      errors: errors.length > 0 ? errors : undefined,
    };
  }

  /**
   * Helper: Create sync result
   */
  protected createSyncResult<T>(
    items: T[],
    hasMore = false,
    nextCursor?: string,
    metadata?: Record<string, any>
  ): SyncResult<T> {
    return {
      items,
      nextCursor,
      hasMore,
      syncedAt: new Date(),
      itemCount: items.length,
      metadata,
    };
  }
}
