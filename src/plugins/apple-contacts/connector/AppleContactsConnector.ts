// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple Contacts Connector
 * Wraps AppleContactsSyncService in the connector pattern
 * Provides unified interface for Apple Contacts integration on macOS
 */

import { BaseDataConnector } from '../../../services/kg/integrations/connectors/BaseDataConnector';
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
} from '../../../services/kg/integrations/connectors/types';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { AppleContactsSyncService } from '../services/AppleContactsSyncService';
import { consentRefusal } from '../services/AppleContactsWriteBack';
import { logger } from '../../../utils/logger';
import {
  consentCodeOf,
  consentErrorCode,
} from '../../../services/kg/privacy/consentInterlock';

export class AppleContactsConnector extends BaseDataConnector {
  private readonly appleSyncService: AppleContactsSyncService;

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
  async validate(_config: ConnectorConfig): Promise<ValidationResult> {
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
    _credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>> {
    try {
      // Story 62.4: `requestPermission` runs `bridge.enable()`, which touches
      // the real address book — gate on `mac_contacts` consent at call time,
      // before any bridge-reaching call.
      const decision = await this.appleSyncService.checkMacContactsConsent();
      if (decision !== 'allow') {
        return consentRefusal(decision);
      }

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
          ...(permissionResult.code ? { code: permissionResult.code } : {}),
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
        ...consentCodeOf(error),
      };
    }
  }

  /**
   * Check if authenticated (has permission)
   */
  async isAuthenticated(_integrationId: string): Promise<boolean> {
    try {
      // DW-320 — no permission counts while `mac_contacts` consent is not
      // `allow`, the same answer `testConnection` gives.
      const decision = await this.appleSyncService.checkMacContactsConsent();
      if (decision !== 'allow') return false;
      const statusResult = await this.appleSyncService.getStatus();
      return statusResult.success && (statusResult.data?.connected || false);
    } catch (error) {
      logger.error('Apple Contacts auth check error:', error as Error);
      return false;
    }
  }

  /**
   * Test connection to Apple Contacts.
   *
   * DW-228 — a withdrawn or unreadable `mac_contacts` consent is not a healthy
   * connection: the consent refusal itself is returned (`success: false` with
   * the `CONSENT_*` code), the same as `authenticate`, before any status read.
   */
  async testConnection(
    _integrationId: string
  ): Promise<ServiceResult<HealthCheckResult>> {
    try {
      const decision = await this.appleSyncService.checkMacContactsConsent();
      if (decision !== 'allow') {
        return consentRefusal(decision);
      }

      const statusResult = await this.appleSyncService.getStatus();

      if (!statusResult.success) {
        return this.createFailureResult(
          statusResult.error || 'Failed to check status',
          statusResult.code
        );
      }

      return this.createHealthCheckResult(statusResult.data);
    } catch (error) {
      logger.error('Apple Contacts connection test error:', error as Error);
      return this.createFailureResult(
        (error as Error).message,
        consentErrorCode(error)
      );
    }
  }

  /**
   * Create failure result for health check. A `code` from the sync service is
   * carried through (DW-228), as `createSyncFailure` does.
   */
  private createFailureResult(
    error: string,
    code?: ServiceResult<HealthCheckResult>['code']
  ): ServiceResult<HealthCheckResult> {
    return {
      success: false,
      error,
      ...(code ? { code } : {}),
    };
  }

  /**
   * Create health check result from status data
   */
  private createHealthCheckResult(
    statusData: any
  ): ServiceResult<HealthCheckResult> {
    const isHealthy = statusData?.available && statusData?.connected;

    return {
      success: true,
      data: {
        healthy: isHealthy || false,
        responseTime: 0,
        message: isHealthy
          ? 'Connected to Apple Contacts'
          : statusData?.reason || 'Not connected',
        lastCheck: new Date(),
      },
    };
  }

  /**
   * Fetch contacts from Apple Contacts
   */
  async fetchData(options: SyncOptions): Promise<ServiceResult<SyncResult>> {
    try {
      const syncOptions = this.buildSyncOptions(options);
      const syncResult = await this.appleSyncService.syncFromApple(syncOptions);

      if (!syncResult.success) {
        return this.createSyncFailure(syncResult.error, syncResult.code);
      }

      return this.createSyncSuccess(syncResult.data);
    } catch (error) {
      logger.error('Apple Contacts fetch error:', error as Error);
      return this.createSyncFailure(
        (error as Error).message,
        consentErrorCode(error)
      );
    }
  }

  /**
   * Build sync options for AppleContactsSyncService
   */
  private buildSyncOptions(options: SyncOptions): any {
    return {
      batch_size: options.limit || 100,
      conflict_resolution: 'manual',
      auto_deduplicate: true,
      create_missing: true,
    };
  }

  /**
   * Create sync failure result. A `code` from the sync service (e.g. the
   * consent gate's CONSENT_REQUIRED / CONSENT_UNAVAILABLE) is carried through
   * so a generic connector caller can tell a refusal from an unreadable store
   * (Epic 62 retro item 25) — the same pass-through `GmailConnector.authenticate`
   * uses.
   */
  private createSyncFailure(
    error?: string,
    code?: ServiceResult<SyncResult>['code']
  ): ServiceResult<SyncResult> {
    return {
      success: false,
      error: error || 'Sync failed',
      ...(code ? { code } : {}),
    };
  }

  /**
   * Create sync success result
   */
  private createSyncSuccess(data: any): ServiceResult<SyncResult> {
    return {
      success: true,
      data: {
        items: [],
        itemCount: data?.total_processed || 0,
        hasMore: false,
        syncedAt: new Date(),
        metadata: this.buildSyncMetadata(data),
      },
    };
  }

  /**
   * Build metadata from sync result
   */
  private buildSyncMetadata(data: any): Record<string, any> {
    const fields = [
      'total_processed',
      'created',
      'updated',
      'conflicts',
      'errors',
    ];
    const metadata: Record<string, any> = {};

    for (const field of fields) {
      metadata[field] = data?.[field] || 0;
    }

    return metadata;
  }

  /**
   * Extract contacts from Apple Contacts data
   * Note: Apple Contacts integration stores directly in KG,
   * so this method returns empty array
   */
  async extractContacts(_data: any[]): Promise<ContactData[]> {
    // Apple Contacts are already mapped to KG entities by AppleContactsSyncService
    // This method is here for interface compliance but won't be used
    return [];
  }

  /**
   * Extract interactions from Apple Contacts data
   * Note: Apple Contacts doesn't provide interaction history
   */
  async extractInteractions(_data: any[]): Promise<InteractionData[]> {
    // Apple Contacts don't include interaction data
    return [];
  }

  /**
   * Disconnect from Apple Contacts.
   *
   * Delegates to the injected AppleContactsSyncService (this connector is
   * always constructed with a live service instance — see
   * src/plugins/apple-contacts/index.ts), which clears the app-level
   * connection flag, deletes all `apple_sync_state` rows, and resets
   * import-related settings. macOS system (TCC) permission itself still
   * can't be revoked programmatically — the user must do that through
   * System Settings → Privacy & Security → Contacts.
   */
  async disconnect(_integrationId: string): Promise<ServiceResult<void>> {
    return this.appleSyncService.disconnect();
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
        ...consentCodeOf(error),
      };
    }
  }
}
