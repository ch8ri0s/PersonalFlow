/**
 * Apple Contacts Connector
 * Wraps AppleContactsSyncService in the connector pattern
 * Provides unified interface for Apple Contacts integration on macOS
 */

import { BaseDataConnector } from './BaseDataConnector';
import type {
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
import type { ServiceResult } from '../../../../types/services';
import type { AppleContactsSyncService } from '../AppleContactsSyncService';
import { logger } from '../../../../utils/logger';

export class AppleContactsConnector extends BaseDataConnector {
  private appleSyncService: AppleContactsSyncService;

  readonly metadata: ConnectorMetadata = {
    name: 'apple_contacts',
    displayName: 'Apple Contacts',
    description: 'Sync contacts with macOS Contacts app (macOS only)',
    sourceType: 'crm', // Closest match - local contact management
    authMethod: 'none', // Uses macOS system permissions, not standard auth
    version: '1.0.0',
    requiredCredentials: [], // No credentials needed, just permission
    capabilities: {
      supportsIncrementalSync: true,
      supportsRealTimeSync: true,
      supportsBidirectionalSync: true,
      supportsPagination: false, // Loads all contacts
      supportsRemoteSearch: false,
      hasRateLimits: false, // Local system access, no rate limits
    },
    icon: 'system',
  };

  constructor(appleSyncService: AppleContactsSyncService) {
    super();
    this.appleSyncService = appleSyncService;
  }

  /**
   * Validate configuration (no credentials needed for Apple Contacts)
   */
  async validate(config: ConnectorConfig): Promise<ValidationResult> {
    const result: ValidationResult = {
      valid: true,
    };

    const errors: string[] = [];
    const warnings: string[] = [];

    // Check platform
    if (process.platform !== 'darwin') {
      result.valid = false;
      errors.push('Apple Contacts is only available on macOS');
      result.errors = errors;
      return result;
    }

    // Check if service is available
    const status = await this.appleSyncService.getStatus();
    if (!status.success) {
      warnings.push('Unable to check Apple Contacts availability');
    } else if (!status.data?.available) {
      result.valid = false;
      errors.push(status.data?.reason || 'Apple Contacts not available');
    }

    if (errors.length > 0) {
      result.errors = errors;
    }
    if (warnings.length > 0) {
      result.warnings = warnings;
    }

    return result;
  }

  /**
   * Authenticate (request permission to access contacts)
   */
  async authenticate(
    credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>> {
    try {
      // Check if already authorized
      const statusResult = await this.appleSyncService.getStatus();
      if (statusResult.success && statusResult.data?.connected) {
        return {
          success: true,
          data: {
            authenticated: true,
            expiresAt: undefined, // System permission doesn't expire
          },
        };
      }

      // Request permission
      const permissionResult = await this.appleSyncService.requestPermission();
      if (!permissionResult.success) {
        return {
          success: false,
          error: permissionResult.error || 'Failed to request permission',
        };
      }

      return {
        success: true,
        data: {
          authenticated: permissionResult.data?.granted || false,
          expiresAt: undefined,
        },
      };
    } catch (error) {
      logger.error('Apple Contacts authentication error:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Check if authenticated (has permission)
   */
  async isAuthenticated(integrationId: string): Promise<boolean> {
    try {
      const statusResult = await this.appleSyncService.getStatus();
      return statusResult.success && (statusResult.data?.connected || false);
    } catch (error) {
      logger.error('Apple Contacts auth check error:', error as Error);
      return false;
    }
  }

  /**
   * Test connection to Apple Contacts
   */
  async testConnection(
    integrationId: string
  ): Promise<ServiceResult<HealthCheckResult>> {
    try {
      const statusResult = await this.appleSyncService.getStatus();

      if (!statusResult.success) {
        return {
          success: false,
          error: statusResult.error || 'Failed to check status',
        };
      }

      const isHealthy =
        statusResult.data?.available && statusResult.data?.connected;

      return {
        success: true,
        data: {
          healthy: isHealthy || false,
          responseTime: 0, // Local system, negligible latency
          message: isHealthy
            ? 'Connected to Apple Contacts'
            : statusResult.data?.reason || 'Not connected',
          lastCheck: new Date(),
        },
      };
    } catch (error) {
      logger.error('Apple Contacts connection test error:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Fetch contacts from Apple Contacts
   */
  async fetchData(options: SyncOptions): Promise<ServiceResult<SyncResult>> {
    try {
      // Apple Contacts doesn't use the standard SyncOptions format
      // Map to AppleContactsSyncService format
      const syncResult = await this.appleSyncService.syncFromApple({
        batch_size: options.limit || 100,
        conflict_resolution: 'manual',
        auto_deduplicate: true,
        create_missing: true,
      });

      if (!syncResult.success) {
        return {
          success: false,
          error: syncResult.error || 'Sync failed',
        };
      }

      // Map AppleContactsSyncService result to connector SyncResult format
      return {
        success: true,
        data: {
          items: [], // Contacts are stored in KG, not returned directly
          itemCount: syncResult.data?.total_processed || 0,
          hasMore: false, // Apple Contacts loads all at once
          syncedAt: new Date(),
          metadata: {
            total_processed: syncResult.data?.total_processed || 0,
            created: syncResult.data?.created || 0,
            updated: syncResult.data?.updated || 0,
            conflicts: syncResult.data?.conflicts || 0,
            errors: syncResult.data?.errors || 0,
          },
        },
      };
    } catch (error) {
      logger.error('Apple Contacts fetch error:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }

  /**
   * Extract contacts from Apple Contacts data
   *
   * NOTE: Not applicable for Apple Contacts integration.
   * Apple Contacts uses direct sync via AppleContactsSyncService,
   * not the fetch->extract pattern used by API-based connectors.
   *
   * @throws Error indicating method is not supported
   */
  async extractContacts(data: any[]): Promise<ContactData[]> {
    throw new Error(
      'extractContacts() is not supported for Apple Contacts. ' +
      'Use AppleContactsSyncService.syncFromApple() for direct sync.'
    );
  }

  /**
   * Extract interactions from Apple Contacts data
   *
   * NOTE: Not applicable for Apple Contacts.
   * macOS Contacts app does not provide interaction/activity history.
   *
   * @throws Error indicating method is not supported
   */
  async extractInteractions(data: any[]): Promise<InteractionData[]> {
    throw new Error(
      'extractInteractions() is not supported for Apple Contacts. ' +
      'macOS Contacts app does not provide interaction history.'
    );
  }

  /**
   * Disconnect from Apple Contacts
   *
   * NOTE: Cannot programmatically revoke macOS system permissions.
   * Users must manually revoke permissions through:
   * System Preferences > Security & Privacy > Privacy > Contacts
   *
   * @returns Error indicating manual action required
   */
  async disconnect(integrationId: string): Promise<ServiceResult<void>> {
    return {
      success: false,
      error:
        'Cannot programmatically revoke macOS permissions. ' +
        'Please revoke access manually: System Preferences > Security & Privacy > Privacy > Contacts'
    };
  }

  /**
   * Get rate limit info (no rate limits for local system access)
   */
  async getRateLimitInfo(
    integrationId: string
  ): Promise<ServiceResult<RateLimitInfo>> {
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
   * Get permission status details
   */
  async getPermissionStatus(): Promise<
    ServiceResult<{
      status: 'authorized' | 'denied' | 'notDetermined' | 'restricted';
      canRequest: boolean;
    }>
  > {
    return await this.appleSyncService.getPermissionStatus();
  }

  /**
   * Get sync statistics from AppleContactsSyncService
   */
  async getSyncStats(): Promise<
    ServiceResult<{
      totalContacts: number;
      lastSync?: Date;
      syncStates: number;
    }>
  > {
    try {
      const statusResult = await this.appleSyncService.getStatus();
      const syncStatesResult = await this.appleSyncService.getSyncStates();

      return {
        success: true,
        data: {
          totalContacts: 0, // Would need to count Contact entities with apple_identifier
          lastSync: statusResult.data?.lastSync
            ? new Date(statusResult.data.lastSync)
            : undefined,
          syncStates: syncStatesResult.data?.length || 0,
        },
      };
    } catch (error) {
      logger.error('Get sync stats error:', error as Error);
      return {
        success: false,
        error: (error as Error).message,
      };
    }
  }
}
