// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail Data Connector
 * Implements the data connector interface for Gmail integration
 */

import { BaseDataConnector } from '../../services/kg/integrations/connectors/BaseDataConnector';
import type { GmailService } from './services/GmailService';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import { consentCodeOf } from '../../services/kg/privacy/consentInterlock';
import type {
  ConnectorMetadata,
  AuthState,
  HealthCheckResult,
  SyncOptions,
  SyncResult,
  ContactData,
  InteractionData,
  RateLimitInfo,
} from '../../services/kg/integrations/connectors/types';

/** A health-check payload, shaped as `BaseDataConnector.testConnection` builds it. */
function healthData(
  healthy: boolean,
  message: string,
  startTime: number
): HealthCheckResult {
  return {
    healthy,
    message,
    responseTime: Date.now() - startTime,
    lastCheck: new Date(),
  };
}

/**
 * GmailConnector wraps GmailService with the connector interface
 */
export class GmailConnector extends BaseDataConnector {
  private readonly gmailService: GmailService;

  readonly metadata: ConnectorMetadata = {
    name: 'gmail',
    displayName: 'Gmail',
    description:
      'Gmail email and contacts integration with RFC 8252 compliant OAuth2 (PKCE + client_secret for Google Desktop apps)',
    sourceType: 'email',
    authMethod: 'oauth2',
    /**
     * Google Desktop app OAuth requires both client_id and client_secret
     * despite RFC 8252 Section 8.5 saying native apps SHOULD NOT use client_secret.
     * PKCE provides additional security on top.
     */
    requiredCredentials: ['client_id', 'client_secret'],
    optionalCredentials: [],
    capabilities: {
      supportsIncrementalSync: true,
      supportsRealTimeSync: true, // Gmail Push API
      supportsBidirectionalSync: false,
      supportsPagination: true,
      supportsRemoteSearch: true,
      hasRateLimits: true,
    },
    version: '2.0.0', // v2.0.0 - RFC 8252 compliant
    icon: 'gmail',
  };

  constructor(gmailService: GmailService) {
    super();
    this.gmailService = gmailService;
  }

  /**
   * Authenticate with Gmail using OAuth2
   */
  async authenticate(
    credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>> {
    try {
      // Start OAuth flow - Google Desktop apps require client_id + client_secret + PKCE
      const result = await this.gmailService.startOAuthFlow({
        client_id: credentials.client_id,
        client_secret: credentials.client_secret,
        redirect_uri: credentials.redirect_uri,
      });

      if (!result.success || !result.data) {
        return {
          success: false,
          error: result.error || 'OAuth flow failed',
          ...(result.code ? { code: result.code } : {}),
        };
      }

      // Return auth state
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
        ...consentCodeOf(error),
      };
    }
  }

  /**
   * Check if Gmail is authenticated
   */
  async isAuthenticated(integrationId: string): Promise<boolean> {
    try {
      // DW-320 — a withdrawn or unreadable `gmail` consent is not authenticated.
      if (await this.gmailService.checkConsent()) return false;
      return await this.gmailService.isAuthenticated(integrationId);
    } catch (error) {
      this.logError(error as Error);
      return false;
    }
  }

  /**
   * Test connection to Gmail.
   *
   * DW-320 — a withdrawn or unreadable `gmail` consent is not a healthy
   * connection: the refusal itself is returned (`success: false`, the
   * `CONSENT_*` code, `healthy: false`) before any credential read. Consent is
   * read ONCE; the result shapes match `BaseDataConnector.testConnection`.
   */
  async testConnection(
    integrationId: string
  ): Promise<ServiceResult<HealthCheckResult>> {
    const startTime = Date.now();
    try {
      const refusal = await this.gmailService.checkConsent();
      if (refusal) {
        return {
          success: false,
          error: refusal.error,
          code: refusal.code,
          data: healthData(false, refusal.error, startTime),
        };
      }
      if (await this.gmailService.isAuthenticated(integrationId)) {
        return {
          success: true,
          data: healthData(true, 'Connection successful', startTime),
        };
      }
      return {
        success: false,
        error: 'Not authenticated',
        data: healthData(false, 'Authentication required', startTime),
      };
    } catch (error) {
      this.logError(error as Error);
      const message =
        error instanceof Error ? error.message : 'Connection test failed';
      return {
        success: false,
        error: message,
        ...consentCodeOf(error),
        data: {
          ...healthData(false, 'Connection test failed', startTime),
          error: message,
        },
      };
    }
  }

  /**
   * Fetch data from Gmail
   */
  async fetchData(options: SyncOptions): Promise<ServiceResult<SyncResult>> {
    try {
      // Validate options
      const validation = this.validateSyncOptions(options);
      if (!validation.valid) {
        return {
          success: false,
          error: validation.errors?.join(', '),
        };
      }

      // Fetch messages
      const messagesResult = await this.gmailService.getMessages(
        options.integrationId,
        options.query?.q as string | undefined
      );

      if (!messagesResult.success || !messagesResult.data) {
        // DW-227 — keep the refusal code (e.g. CONSENT_REQUIRED) so a caller
        // can tell a consent refusal from a fetch failure.
        return {
          success: false,
          error: messagesResult.error || 'Failed to fetch messages',
          ...(messagesResult.code ? { code: messagesResult.code } : {}),
        };
      }

      // Create sync result
      const syncResult = this.createSyncResult(
        messagesResult.data,
        false, // hasMore - would need pagination implementation
        undefined, // nextCursor
        {
          query: options.query,
        }
      );

      return {
        success: true,
        data: syncResult,
      };
    } catch (error) {
      this.logError(error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to fetch data',
        ...consentCodeOf(error),
      };
    }
  }

  /**
   * Gmail contact extraction is handled by GmailScanAdapter (header-based discovery).
   * The BaseDataConnector.extractContacts path is not used for Gmail — contact discovery
   * happens via DataSourceScanOrchestrator + GmailScanAdapter, not through this connector.
   * TODO(Story 34.2): evaluate whether GmailConnector needs People API contact extraction.
   */
  async extractContacts(_data: any[]): Promise<ContactData[]> {
    return [];
  }

  /**
   * Extract interactions (emails) from Gmail data
   */
  async extractInteractions(data: any[]): Promise<InteractionData[]> {
    try {
      const interactions: InteractionData[] = [];

      for (const message of data) {
        if (!message.id) continue;

        interactions.push({
          type: 'email',
          participants: [], // Would extract from message headers
          timestamp: new Date(), // Would parse from message
          subject: message.snippet || '', // Would extract from headers
          snippet: message.snippet,
          externalId: message.id,
          source: 'gmail',
          metadata: {
            threadId: message.threadId,
            labelIds: message.labelIds,
          },
        });
      }

      return interactions;
    } catch (error) {
      this.logError(error as Error);
      return [];
    }
  }

  /**
   * Get Gmail API rate limit information.
   * TODO(Story 34.2): track actual quota consumption (250 units/user/second).
   * Returns static placeholder until real tracking is implemented.
   */
  async getRateLimitInfo(
    _integrationId: string
  ): Promise<ServiceResult<RateLimitInfo>> {
    return {
      success: true,
      data: {
        remaining: 250,
        limit: 250,
        resetAt: new Date(Date.now() + 1000),
        window: '1s',
      },
    };
  }

  /**
   * Disconnect Gmail integration
   */
  async disconnect(integrationId: string): Promise<ServiceResult<void>> {
    try {
      return await this.gmailService.disconnect(integrationId);
    } catch (error) {
      this.logError(error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Disconnect failed',
        ...consentCodeOf(error),
      };
    }
  }
}
