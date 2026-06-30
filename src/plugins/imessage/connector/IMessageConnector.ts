// SPDX-License-Identifier: EUPL-1.2
/**
 * IMessageConnector — exposes iMessage discovery through the IDataConnector
 * contract so it appears alongside Gmail/LinkedIn/Apple Contacts in the
 * connector registry.
 *
 * Like AppleContactsConnector, discovered handles are persisted directly via
 * the sync service rather than returned through `extractContacts`, so the
 * extraction methods are interface-compliance stubs. `sourceType: 'messaging'`
 * uses the slot already reserved in ConnectorSourceType.
 */
import { BaseDataConnector } from '../../../services/kg/integrations/connectors/BaseDataConnector';
import type {
  AuthState,
  ConnectorConfig,
  ConnectorMetadata,
  ContactData,
  HealthCheckResult,
  InteractionData,
  SyncOptions,
  SyncResult,
  ValidationResult,
} from '../../../services/kg/integrations/connectors/types';
import type { ServiceResult } from '../../../types/services';
import { logger } from '../../../utils/logger';
import type { IMessageSyncService } from '../services/IMessageSyncService';

export class IMessageConnector extends BaseDataConnector {
  readonly metadata: ConnectorMetadata = {
    name: 'imessage',
    displayName: 'iMessage',
    description: 'Discover new contacts from your macOS Messages history (macOS only)',
    sourceType: 'messaging',
    authMethod: 'none', // Uses macOS Full Disk Access, not standard auth
    version: '1.0.0',
    requiredCredentials: [],
    capabilities: {
      supportsIncrementalSync: true,
      supportsRealTimeSync: false,
      supportsBidirectionalSync: false, // Read-only — never writes to Messages
      supportsPagination: false,
      supportsRemoteSearch: false,
      hasRateLimits: false,
    },
    icon: 'message-circle',
  };

  constructor(private readonly syncService: IMessageSyncService) {
    super();
  }

  async validate(_config: ConnectorConfig): Promise<ValidationResult> {
    if (process.platform !== 'darwin') {
      return { valid: false, errors: ['iMessage sync is only available on macOS'] };
    }
    const status = await this.syncService.getStatus();
    if (status.success && status.data && !status.data.connected) {
      return { valid: false, errors: [status.data.reason ?? 'iMessage not available'] };
    }
    return { valid: true };
  }

  async authenticate(_credentials: Record<string, string>): Promise<ServiceResult<AuthState>> {
    // No interactive auth: access is governed by macOS Full Disk Access.
    const status = await this.syncService.getStatus();
    return {
      success: true,
      data: { authenticated: status.success && (status.data?.connected ?? false) },
    };
  }

  async isAuthenticated(_integrationId: string): Promise<boolean> {
    const status = await this.syncService.getStatus();
    return status.success && (status.data?.connected ?? false);
  }

  async testConnection(_integrationId: string): Promise<ServiceResult<HealthCheckResult>> {
    try {
      const status = await this.syncService.getStatus();
      const connected = status.success && (status.data?.connected ?? false);
      return {
        success: true,
        data: {
          healthy: connected,
          message: connected
            ? 'Connected to Messages database'
            : status.data?.reason ?? 'Not connected',
          lastCheck: new Date(),
        },
      };
    } catch (error) {
      logger.error('iMessage connection test error:', error as Error);
      return { success: false, error: (error as Error).message };
    }
  }

  async fetchData(_options: SyncOptions): Promise<ServiceResult<SyncResult>> {
    const result = await this.syncService.sync();
    if (!result.success) {
      return { success: false, error: result.error ?? 'Sync failed' };
    }
    return {
      success: true,
      data: {
        items: [],
        itemCount: result.data?.processed ?? 0,
        hasMore: false,
        syncedAt: new Date(),
        metadata: { ...result.data },
      },
    };
  }

  /** Handles are persisted by the sync service, so extraction is a stub. */
  async extractContacts(_data: any[]): Promise<ContactData[]> {
    return [];
  }

  /** Interaction history is out of scope for the discovery MVP. */
  async extractInteractions(_data: any[]): Promise<InteractionData[]> {
    return [];
  }

  async disconnect(_integrationId: string): Promise<ServiceResult<void>> {
    // Nothing to revoke — Full Disk Access is managed in macOS System Settings.
    return { success: true, data: undefined };
  }
}
