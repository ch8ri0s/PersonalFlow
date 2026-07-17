// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA Data Connector
 *
 * Sibling of `../LinkedInConnector.ts`, wrapping `LinkedInDmaService` with
 * the connector interface. `fetchData`/`extractContacts`/
 * `extractInteractions` are deliberately not-implemented in this story —
 * DMA snapshot pulls arrive in Story 59.2 (AC8).
 */

import { BaseDataConnector } from '../../../services/kg/integrations/connectors/BaseDataConnector';
import { LinkedInDmaService } from './LinkedInDmaService';
import type { PluginContext } from '../../core/types';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type {
  ConnectorMetadata,
  AuthState,
  SyncOptions,
  SyncResult,
  ContactData,
  InteractionData,
  RateLimitInfo,
} from '../../../services/kg/integrations/connectors/types';
import { DMA_CONNECTOR_NAME } from './dmaConstants';

/**
 * LinkedInDmaConnector wraps LinkedInDmaService with the connector interface.
 */
export class LinkedInDmaConnector extends BaseDataConnector {
  private readonly dmaService: LinkedInDmaService;

  readonly metadata: ConnectorMetadata = {
    name: DMA_CONNECTOR_NAME,
    displayName: 'LinkedIn Data Portability (EEA/CH)',
    description:
      'Official LinkedIn Member Data Portability API (DMA) — opt-in cloud-connected data portability for EEA/CH users, independent of the browser-extension LinkedIn connector.',
    sourceType: 'social',
    authMethod: 'oauth2',
    requiredCredentials: ['client_id'],
    optionalCredentials: [],
    capabilities: {
      supportsIncrementalSync: false,
      supportsRealTimeSync: false,
      supportsBidirectionalSync: false,
      supportsPagination: true,
      supportsRemoteSearch: false,
      hasRateLimits: true,
    },
    version: '0.1.0',
    icon: 'linkedin',
  };

  constructor(ctx: PluginContext, existingService?: LinkedInDmaService) {
    super();
    this.dmaService = existingService ?? new LinkedInDmaService(ctx);
  }

  /**
   * Authenticate with LinkedIn DMA using OAuth2. The geo eligibility gate
   * is enforced inside `LinkedInDmaService.startDmaOAuthFlow` itself.
   */
  async authenticate(
    _credentials: Record<string, string>
  ): Promise<ServiceResult<AuthState>> {
    try {
      const result = await this.dmaService.startDmaOAuthFlow();
      if (!result.success || !result.data) {
        return {
          success: false,
          error: result.error || 'DMA OAuth flow failed',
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

  async isAuthenticated(_integrationId: string): Promise<boolean> {
    try {
      const status = await this.dmaService.getDmaStatus();
      return status.status === 'connected';
    } catch (error) {
      this.logError(error as Error);
      return false;
    }
  }

  /**
   * Not implemented in Story 59.1 — DMA snapshot pulls arrive in Story
   * 59.2. Honest not-implemented response rather than a silent no-op.
   */
  async fetchData(_options: SyncOptions): Promise<ServiceResult<SyncResult>> {
    return {
      success: false,
      error: 'LinkedIn DMA snapshot pulls arrive in Story 59.2',
    };
  }

  async extractContacts(_data: any[]): Promise<ContactData[]> {
    return [];
  }

  async extractInteractions(_data: any[]): Promise<InteractionData[]> {
    return [];
  }

  async getRateLimitInfo(
    _integrationId: string
  ): Promise<ServiceResult<RateLimitInfo>> {
    return {
      success: true,
      data: {
        remaining: 100,
        limit: 100,
        resetAt: new Date(Date.now() + 86400000), // 24 hours
        window: '24h',
      },
    };
  }

  async disconnect(_integrationId: string): Promise<ServiceResult<void>> {
    try {
      const result = await this.dmaService.disconnectDma({
        deleteSourceRecords: false,
      });
      if (!result.success) {
        return { success: false, error: result.error };
      }
      return { success: true };
    } catch (error) {
      this.logError(error as Error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Disconnect failed',
      };
    }
  }
}
