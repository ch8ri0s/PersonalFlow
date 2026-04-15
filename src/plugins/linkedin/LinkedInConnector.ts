// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn Data Connector
 * Implements the data connector interface for LinkedIn integration
 */

import { BaseDataConnector } from '../../services/kg/integrations/connectors/BaseDataConnector';
import { LinkedInService } from './services/LinkedInService';
import type { ElectronConnectorContext } from '../core/ElectronConnectorContext';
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
 * LinkedInConnector wraps LinkedInService with the connector interface
 */
export class LinkedInConnector extends BaseDataConnector {
  private linkedInService: LinkedInService;

  readonly metadata: ConnectorMetadata = {
    name: 'linkedin',
    displayName: 'LinkedIn',
    description:
      'LinkedIn professional network integration with RFC 8252 compliant OAuth2 (PKCE, no client_secret)',
    sourceType: 'social',
    authMethod: 'oauth2',
    // RFC 8252: Native apps SHOULD NOT use client_secret
    // Only client_id is required, PKCE provides security
    requiredCredentials: ['client_id'],
    optionalCredentials: [],
    capabilities: {
      supportsIncrementalSync: false, // LinkedIn doesn't provide change tracking
      supportsRealTimeSync: false,
      supportsBidirectionalSync: false,
      supportsPagination: true,
      supportsRemoteSearch: false,
      hasRateLimits: true,
    },
    version: '2.0.0', // v2.0.0 - RFC 8252 compliant
    icon: 'linkedin',
  };

  constructor(
    ctx: ElectronConnectorContext,
    existingService?: LinkedInService
  ) {
    super();
    this.linkedInService = existingService ?? new LinkedInService(ctx);
  }

  /**
   * Authenticate with LinkedIn using OAuth2
   */
  async authenticate(
    _credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>> {
    try {
      // Service was already initialized in the constructor (or by LinkedInPlugin.onLoad).
      const result = await this.linkedInService.startOAuthFlow();
      if (!result.success || !result.data) {
        return {
          success: false,
          error: result.error || 'OAuth flow failed',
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
   * Check if LinkedIn is authenticated
   */
  async isAuthenticated(_integrationId: string): Promise<boolean> {
    try {
      return await this.linkedInService.isConnected();
    } catch (error) {
      this.logError(error as Error);
      return false;
    }
  }

  /**
   * Fetch data from LinkedIn
   */
  async fetchData(options: SyncOptions): Promise<ServiceResult<SyncResult>> {
    try {
      const validation = this.validateSyncOptions(options);
      if (!validation.valid) {
        return {
          success: false,
          error: validation.errors?.join(', '),
        };
      }

      const profileResult = await this.linkedInService.getProfile(
        options.integrationId
      );

      if (!profileResult.success || !profileResult.data) {
        return {
          success: false,
          error: profileResult.error || 'Failed to fetch profile',
        };
      }

      const syncResult = this.createSyncResult(
        [profileResult.data],
        false, // hasMore
        undefined, // nextCursor
        {
          profileId: (profileResult.data as Record<string, unknown>)['id'] as
            | string
            | undefined,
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
   * Extract contacts from LinkedIn profile data
   */
  async extractContacts(data: any[]): Promise<ContactData[]> {
    try {
      const contacts: ContactData[] = [];

      for (const profile of data) {
        if (!profile.id) continue;

        const firstName = profile.firstName?.localized?.en_US || '';
        const lastName = profile.lastName?.localized?.en_US || '';

        contacts.push({
          firstName,
          lastName,
          externalId: profile.id,
          source: 'linkedin',
          profileUrl: `https://www.linkedin.com/in/${profile.id}`,
          metadata: {
            headline: profile.headline,
            vanityName: profile.vanityName,
            profilePicture: profile.profilePicture,
          },
        });
      }

      return contacts;
    } catch (error) {
      this.logError(error as Error);
      return [];
    }
  }

  /**
   * Extract interactions from LinkedIn data
   */
  async extractInteractions(_data: any[]): Promise<InteractionData[]> {
    try {
      this.logActivity('LinkedIn interactions require special API partnership');
      return [];
    } catch (error) {
      this.logError(error as Error);
      return [];
    }
  }

  /**
   * Get LinkedIn API rate limit information
   */
  async getRateLimitInfo(
    _integrationId: string
  ): Promise<ServiceResult<RateLimitInfo>> {
    return {
      success: true,
      data: {
        remaining: 500,
        limit: 500,
        resetAt: new Date(Date.now() + 86400000), // 24 hours
        window: '24h',
      },
    };
  }

  /**
   * Disconnect LinkedIn integration
   */
  async disconnect(integrationId: string): Promise<ServiceResult<void>> {
    try {
      return await this.linkedInService.disconnect(integrationId);
    } catch (error) {
      this.logError(error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Disconnect failed',
      };
    }
  }
}
