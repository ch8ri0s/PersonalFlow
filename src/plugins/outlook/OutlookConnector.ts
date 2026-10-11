// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook Data Connector — Story 54.1 (connection only).
 *
 * Registers Outlook in the ConnectorRegistry so it appears alongside the
 * other data sources. Authentication delegates to the shared
 * `OutlookOAuthService`; there is NO data path yet — contact folders and
 * per-folder delta sync land in Story 54.2, so `fetchData` reports that
 * honestly instead of returning fake data.
 *
 * Strict plugin boundary (Story 54.1, owner decision 1): `IDataConnector` is
 * implemented directly over the `src/plugins/core` type re-exports — no
 * `BaseDataConnector`, no import of `src/services/**` of any kind.
 */
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import type {
  AuthState,
  ConnectorConfig,
  ConnectorMetadata,
  ContactData,
  HealthCheckResult,
  IDataConnector,
  InteractionData,
  SyncOptions,
  SyncResult,
  ValidationResult,
} from '../core/types';
import type { OutlookOAuthService } from './services/oauth/OutlookOAuthService';

export const OUTLOOK_SYNC_UNAVAILABLE_ERROR =
  'Outlook contact sync is not available yet (Story 54.2)';

/** The slice of the OAuth service the connector drives. */
export type OutlookConnectorOAuth = Pick<
  OutlookOAuthService,
  'startOAuthFlow' | 'isAuthenticated' | 'disconnect'
>;

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class OutlookConnector implements IDataConnector {
  readonly metadata: ConnectorMetadata = {
    name: 'outlook',
    displayName: 'Outlook',
    description:
      'Microsoft 365 / Outlook cloud connection (read-only contacts via Microsoft Graph) — RFC 8252 loopback OAuth2 with PKCE, public client',
    // A contacts source (as Apple Contacts is), not a mail source: v1 reads
    // Outlook contacts only.
    sourceType: 'crm',
    authMethod: 'oauth2',
    requiredCredentials: ['client_id'],
    optionalCredentials: [],
    // Nothing is synced until Story 54.2 — no capability is claimed yet.
    capabilities: {
      supportsIncrementalSync: false,
      supportsRealTimeSync: false,
      supportsBidirectionalSync: false,
      supportsPagination: false,
      supportsRemoteSearch: false,
      hasRateLimits: false,
    },
    version: '1.0.0',
    icon: 'outlook',
  };

  constructor(private readonly oauthService: OutlookConnectorOAuth) {}

  /** Valid when the (public-client) Microsoft `client_id` is non-empty. */
  validate(config: ConnectorConfig): Promise<ValidationResult> {
    const clientId = config.credentials?.client_id;
    if (typeof clientId === 'string' && clientId.trim() !== '') {
      return Promise.resolve({ valid: true });
    }
    return Promise.resolve({
      valid: false,
      errors: ['Missing required credential: client_id'],
    });
  }

  /** Start the loopback flow; `authenticated` stays false until the callback lands. */
  async authenticate(
    _credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>> {
    try {
      const result = await this.oauthService.startOAuthFlow();
      if (!result.success || !result.data) {
        return {
          success: false,
          error: result.error || 'Outlook OAuth flow failed',
          code: result.code,
        };
      }
      return {
        success: true,
        data: {
          authenticated: false, // Not authenticated until the callback completes
          metadata: {
            auth_url: result.data.auth_url,
            state: result.data.state,
            integration_id: result.data.integration_id,
          },
        },
      };
    } catch (error) {
      this.logError('authenticate', error);
      return { success: false, error: describeError(error) };
    }
  }

  async isAuthenticated(integrationId: string): Promise<boolean> {
    try {
      return await this.oauthService.isAuthenticated(integrationId);
    } catch (error) {
      this.logError('isAuthenticated', error);
      return false;
    }
  }

  /** Local check only (`isAuthenticated`) plus its timing — no network call. */
  async testConnection(
    integrationId: string
  ): Promise<ServiceResult<HealthCheckResult>> {
    const startTime = Date.now();
    const authenticated = await this.isAuthenticated(integrationId);
    const data: HealthCheckResult = {
      healthy: authenticated,
      message: authenticated
        ? 'Connection successful'
        : 'Authentication required',
      responseTime: Date.now() - startTime,
      lastCheck: new Date(),
    };
    return authenticated
      ? { success: true, data }
      : { success: false, error: 'Not authenticated', data };
  }

  fetchData(_options: SyncOptions): Promise<ServiceResult<SyncResult>> {
    return Promise.resolve({
      success: false,
      error: OUTLOOK_SYNC_UNAVAILABLE_ERROR,
    });
  }

  /** TODO(Story 54.2): map Graph contacts once the delta walk exists. */
  extractContacts(_data: unknown[]): Promise<ContactData[]> {
    return Promise.resolve([]);
  }

  /** TODO(Story 54.2): Outlook v1 syncs contacts only — no interactions yet. */
  extractInteractions(_data: unknown[]): Promise<InteractionData[]> {
    return Promise.resolve([]);
  }

  async disconnect(integrationId: string): Promise<ServiceResult<void>> {
    try {
      return await this.oauthService.disconnect(integrationId);
    } catch (error) {
      this.logError('disconnect', error);
      return {
        success: false,
        error: describeError(error) || 'Disconnect failed',
      };
    }
  }

  private logError(operation: string, error: unknown): void {
    logger.error(`[outlook] ${operation} failed`, {
      connector: this.metadata.name,
      error: describeError(error),
    });
  }
}
