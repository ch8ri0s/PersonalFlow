// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA (Digital Markets Act) Consent Flow — OAuth/consent service.
 *
 * Story 59.1: a SECOND, fully independent OAuth identity from the
 * extension's `linkedin` connector (`../services/LinkedInService.ts`).
 * Mirrors that service's flow shape (state storage, PKCE, loopback OAuth,
 * consent bookkeeping) but scoped entirely to the DMA scope/keychain/
 * consent-type/integration markers in `./dmaConstants.ts`.
 *
 * No profile/email/REST calls happen here — the DMA access token only
 * carries the DMA scope, so `/v2/me` and friends would fail. Snapshot
 * pulls arrive in Story 59.2.
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../services/kg/EntityService.types';
import type { PluginContext } from '../../core/types';
import {
  runPkceLoopbackFlow,
  retrieveOAuthStateSetting,
  deleteOAuthStateSetting,
  exchangePkceCodeForTokens,
} from '../services/pkceOAuthHelpers';
import {
  storeDmaTokensInKeychain,
  deleteDmaTokensFromKeychain,
} from './dmaKeychain';
import {
  createDmaConsentEntity,
  getDmaConsent,
  isDmaConsentExpired,
  isDmaConsentExpiringSoon,
  revokeDmaConsent,
} from './dmaConsent';
import { checkDmaEligibility } from './dmaGeoGate';
import {
  DMA_SCOPE,
  DMA_INTEGRATION_TYPE,
  DMA_SOURCE_CONNECTOR,
} from './dmaConstants';
// Relative import required — plugins may not import repositories directly
// (ESLint plugin boundary), but MAY construct a repository over `ctx.db`
// via a relative import. Apple-contacts precedent: src/plugins/apple-contacts/index.ts.
import { ContactSourceRecordRepository } from '../../../repositories/ContactSourceRecordRepository';

export interface DmaOAuthConfig {
  provider: 'linkedin_dma';
  client_id: string;
  client_secret?: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

/**
 * Settings key prefix for DMA OAuth state — distinct from the extension
 * identity's 'oauth_state_' prefix so the two flows never collide.
 */
const DMA_OAUTH_STATE_KEY_PREFIX = 'dma_oauth_state_';

export interface DmaConsentStatus {
  granted: boolean;
  granted_at: string | Date;
  expires_at: string | Date;
  expired: boolean;
  expiring_soon: boolean;
}

export interface DmaStatus {
  connected: boolean;
  status: 'disconnected' | 'connected' | 'expired';
  integration_id?: string;
  consent: DmaConsentStatus | null;
}

export interface DisconnectDmaOptions {
  deleteSourceRecords: boolean;
}

export interface DisconnectDmaResult {
  disconnected: true;
  source_records_deleted: boolean;
}

export class LinkedInDmaService {
  private readonly ctx: PluginContext;

  constructor(ctx: PluginContext) {
    if (!ctx)
      throw new Error('PluginContext is required for LinkedInDmaService');
    this.ctx = ctx;
  }

  /**
   * DMA OAuth config. Builds `scopes` as a FRESH array literal on every
   * call — never references or mutates the extension's scope array in
   * `LinkedInService.getOAuthConfig()`.
   */
  async getDmaOAuthConfig(): Promise<DmaOAuthConfig> {
    const clientId = await this.ctx.secureConfig.getOAuthCredential(
      'linkedin',
      'client_id'
    );

    return {
      provider: 'linkedin_dma',
      client_id: clientId || '',
      redirect_uri: '',
      scopes: [DMA_SCOPE],
      auth_url: 'https://www.linkedin.com/oauth/v2/authorization',
      token_url: 'https://www.linkedin.com/oauth/v2/accessToken',
    };
  }

  /**
   * Start the DMA OAuth flow. Enforces the geo eligibility gate FIRST — a
   * non-attested user gets `{ success: false, error }` without an
   * Integration entity being created and without a browser opening. This
   * is the enforcement point: it applies even to a direct IPC invocation
   * that bypasses the UI's attestation prompt.
   */
  async startDmaOAuthFlow(): Promise<
    ServiceResult<{
      auth_url: string;
      state: string;
      integration_id: string;
    }>
  > {
    try {
      const eligibility = await checkDmaEligibility(this.ctx.settingsService);
      if (!eligibility.eligible) {
        return {
          success: false,
          error:
            'LinkedIn DMA data portability is only available for EEA/CH users who have attested their location. Please confirm your location in settings first.',
        };
      }

      const config = await this.getDmaOAuthConfig();
      const integration = await this.createDmaIntegrationEntity(config);

      const { auth_url, state } = await runPkceLoopbackFlow({
        ctx: this.ctx,
        config,
        integration_id: integration.id,
        state_key_prefix: DMA_OAUTH_STATE_KEY_PREFIX,
        callback_error_label: 'DMA OAuth callback error:',
        open_log_message:
          'LinkedIn DMA OAuth URL opened in system browser (RFC 8252)',
        onCallback: (code, cbState) => this.handleDmaCallback(code, cbState),
      });

      return {
        success: true,
        data: { auth_url, state, integration_id: integration.id },
      };
    } catch (error) {
      logger.error('LinkedIn DMA OAuth flow start error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to start LinkedIn DMA OAuth flow',
      };
    }
  }

  async handleDmaCallback(
    code: string,
    state: string
  ): Promise<
    ServiceResult<{
      integration_id: string;
      connected: boolean;
    }>
  > {
    try {
      const stateData = await retrieveOAuthStateSetting(
        this.ctx.settingsService,
        DMA_OAUTH_STATE_KEY_PREFIX,
        state
      );
      if (!stateData) throw new Error('Invalid or expired DMA OAuth state');

      const integration = await this.ctx.entityService.getEntity(
        stateData.integration_id
      );
      if (!integration.success || !integration.data)
        throw new Error('DMA integration not found');

      const config = await this.getDmaOAuthConfig();
      const tokens = await exchangePkceCodeForTokens({
        code,
        config,
        code_verifier: stateData.code_verifier,
        error_prefix: 'DMA token exchange failed',
      });

      await storeDmaTokensInKeychain(
        stateData.integration_id,
        tokens,
        this.ctx.secureStorage
      );

      // No profile/email fetch: the DMA token only carries DMA_SCOPE, so
      // /v2/me (and friends) would fail. Snapshot pulls arrive in 59.2.
      await this.ctx.entityService.updateEntity(stateData.integration_id, {
        status: 'connected',
        authorized_at: new Date(),
      });

      await createDmaConsentEntity(this.ctx.entityService, {
        grantedScopes: config.scopes,
      });
      await deleteOAuthStateSetting(
        this.ctx.settingsService,
        DMA_OAUTH_STATE_KEY_PREFIX,
        state
      );

      return {
        success: true,
        data: { integration_id: stateData.integration_id, connected: true },
      };
    } catch (error) {
      logger.error('LinkedIn DMA OAuth callback error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'DMA OAuth callback failed',
      };
    }
  }

  async getDmaStatus(): Promise<DmaStatus> {
    const integrationResult = await this.ctx.entityService.queryEntities({
      type: 'Integration',
      properties: { provider: DMA_INTEGRATION_TYPE },
    });

    const integrations =
      integrationResult.success && integrationResult.data
        ? integrationResult.data.entities
        : [];

    const connectedIntegration = integrations.find(
      (entity) => entity.properties?.status === 'connected'
    );
    const integration = connectedIntegration ?? integrations[0];

    const consentSnapshot = await getDmaConsent(this.ctx.entityService);
    const consent: DmaConsentStatus | null = consentSnapshot
      ? {
          granted: consentSnapshot.granted,
          granted_at: consentSnapshot.granted_at,
          expires_at: consentSnapshot.expires_at,
          expired: isDmaConsentExpired(consentSnapshot.expires_at),
          expiring_soon: isDmaConsentExpiringSoon(consentSnapshot.expires_at),
        }
      : null;

    if (!integration) {
      return { connected: false, status: 'disconnected', consent };
    }

    if (consent?.expired) {
      return {
        connected: false,
        status: 'expired',
        integration_id: integration.id,
        consent,
      };
    }

    const status: DmaStatus['status'] =
      integration.properties?.status === 'connected'
        ? 'connected'
        : 'disconnected';

    return {
      connected: status === 'connected',
      status,
      integration_id: integration.id,
      consent,
    };
  }

  /**
   * Disconnect the DMA connector. Deletes DMA keychain tokens ONLY
   * (`DMA_KEYCHAIN_SERVICE` — never the extension's
   * 'personalflow-linkedin-oauth'), marks DMA Integration entities
   * disconnected, and revokes `linkedin_dma` consent. Source-record
   * deletion happens ONLY when explicitly requested.
   */
  async disconnectDma(
    options: DisconnectDmaOptions
  ): Promise<ServiceResult<DisconnectDmaResult>> {
    try {
      const integrationResult = await this.ctx.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: DMA_INTEGRATION_TYPE },
      });

      const integrations =
        integrationResult.success && integrationResult.data
          ? integrationResult.data.entities
          : [];

      for (const integration of integrations) {
        await deleteDmaTokensFromKeychain(
          integration.id,
          this.ctx.secureStorage
        );
        await this.ctx.entityService.updateEntity(integration.id, {
          status: 'disconnected',
          disconnected_at: new Date(),
        });
      }

      await revokeDmaConsent(this.ctx.entityService);

      let sourceRecordsDeleted = false;
      if (options.deleteSourceRecords === true && this.ctx.db) {
        new ContactSourceRecordRepository(this.ctx.db).deleteBySourceConnector(
          DMA_SOURCE_CONNECTOR
        );
        sourceRecordsDeleted = true;
      }

      return {
        success: true,
        data: {
          disconnected: true,
          source_records_deleted: sourceRecordsDeleted,
        },
      };
    } catch (error) {
      logger.error('LinkedIn DMA disconnect error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to disconnect LinkedIn DMA',
      };
    }
  }

  private async createDmaIntegrationEntity(
    config: DmaOAuthConfig
  ): Promise<Entity> {
    const result = await this.ctx.entityService.createEntity('Integration', {
      integration_type: DMA_INTEGRATION_TYPE,
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
      scopes: config.scopes,
      status: 'pending',
      provider: DMA_INTEGRATION_TYPE,
    });
    if (!result.success || !result.data)
      throw new Error('Failed to create DMA integration entity');
    return result.data;
  }
}
