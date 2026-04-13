// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail Data Connector
 * Implements the data connector interface for Gmail integration
 */

import { BaseDataConnector } from '../../services/kg/integrations/connectors/BaseDataConnector';
import { GmailService } from './services/GmailService';
import type { EntityService } from '../../services/kg/EntityService.types';
import type { SettingsService } from '../../services/kg/SettingsService';
import type { SecureStorage } from '../core/ElectronConnectorContext';
import type { ServiceResult } from '../../types/services';
import type {
  ConnectorMetadata,
  AuthState,
  SyncOptions,
  SyncResult,
  ContactData,
  InteractionData,
  RateLimitInfo,
} from '../../services/kg/integrations/connectors/types';

/**
 * GmailConnector wraps GmailService with the connector interface
 */
export class GmailConnector extends BaseDataConnector {
  private gmailService: GmailService;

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

  constructor(
    entityService: EntityService,
    settingsService: SettingsService,
    secureStorage: SecureStorage
  ) {
    super();
    this.gmailService = new GmailService(
      entityService,
      settingsService,
      secureStorage
    );
  }

  /**
   * Authenticate with Gmail using OAuth2
   */
  async authenticate(
    credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>> {
    try {
      // Initialize service if needed
      await this.gmailService.initialize();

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
      };
    }
  }

  /**
   * Check if Gmail is authenticated
   */
  async isAuthenticated(integrationId: string): Promise<boolean> {
    try {
      return await this.gmailService.isAuthenticated(integrationId);
    } catch (error) {
      this.logError(error as Error);
      return false;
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
        return {
          success: false,
          error: messagesResult.error || 'Failed to fetch messages',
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
      };
    }
  }

  /**
   * Extract contacts from Gmail data
   */
  async extractContacts(_data: any[]): Promise<ContactData[]> {
    try {
      // Fetch contacts from People API
      // For now, use the first integration found
      const isConnected = await this.gmailService.isConnected();
      if (!isConnected) {
        return [];
      }

      // This would require getting the integration ID
      // For now, return empty array - full implementation would use People API
      this.logActivity('Extract contacts not yet implemented for Gmail');
      return [];
    } catch (error) {
      this.logError(error as Error);
      return [];
    }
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
   * Get Gmail API rate limit information
   */
  async getRateLimitInfo(
    _integrationId: string
  ): Promise<ServiceResult<RateLimitInfo>> {
    // Gmail API rate limits:
    // - 250 quota units per user per second
    // - 1 billion quota units per day
    return {
      success: true,
      data: {
        remaining: 250, // Would track actual usage
        limit: 250,
        resetAt: new Date(Date.now() + 1000), // 1 second window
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
      };
    }
  }
}
