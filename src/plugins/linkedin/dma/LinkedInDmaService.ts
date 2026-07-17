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
import * as crypto from 'node:crypto';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../services/kg/EntityService.types';
import type { PluginContext } from '../../core/types';
import type { OAuthTokens } from '../services/LinkedInApiHelpers';
import {
  storeDmaTokensInKeychain,
  deleteDmaTokensFromKeychain,
  getValidDmaAccessToken,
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
import { LinkedInDmaSnapshotRepository } from '../../../repositories/LinkedInDmaSnapshotRepository';
import { AISuggestionRepositoryFacade } from '../../../repositories/aiSuggestion/AISuggestionRepositoryFacade';
import { LinkedInDmaSnapshotClient } from './LinkedInDmaSnapshotClient';
import {
  LinkedInDmaSnapshotIngest,
  type PullConnectionsResult,
} from './LinkedInDmaSnapshotIngest';
import { LinkedInDmaJobChangeEmitter } from './LinkedInDmaJobChangeEmitter';

export interface DmaOAuthConfig {
  provider: 'linkedin_dma';
  client_id: string;
  client_secret?: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

interface DmaOAuthState {
  integration_id: string;
  code_verifier?: string;
  initiated_at: Date;
  expires_at: Date;
}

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

/** Typed refusal reasons for `pullConnectionsSnapshot` (AC9: "no error
 * thrown to the user" — a refusal is always a `ServiceResult` failure with
 * one of these reasons in `code`, never a throw). */
export type PullConnectionsRefusalReason =
  | 'not_connected'
  | 'consent_expired'
  | 'consent_revoked'
  | 'not_eligible';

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
      const state = this.generateSecureToken();
      const codeVerifier = this.generateCodeVerifier();
      const codeChallenge = await this.generateCodeChallenge(codeVerifier);

      await this.storeOAuthState(state, {
        integration_id: integration.id,
        code_verifier: codeVerifier,
        initiated_at: new Date(),
        expires_at: new Date(Date.now() + 10 * 60 * 1000),
      });

      const redirectUri = await this.ctx.oauth.startLoopbackServer({
        port: 0,
        host: '127.0.0.1',
      });

      this.ctx.oauth.registerCallback(state, async (callbackData) => {
        if (callbackData.error) {
          logger.error('DMA OAuth callback error:', {
            error: callbackData.error,
            description: callbackData.error_description,
          });
          return;
        }
        await this.handleDmaCallback(callbackData.code, callbackData.state);
      });

      const rfc8252Config = { ...config, redirect_uri: redirectUri };
      const authUrl = this.buildAuthUrl(rfc8252Config, state, codeChallenge);
      await this.ctx.electron.openExternalUrl(authUrl);
      logger.info(
        'LinkedIn DMA OAuth URL opened in system browser (RFC 8252)',
        {
          authUrl: authUrl.substring(0, 100) + '...',
          redirectUri,
        }
      );

      return {
        success: true,
        data: { auth_url: authUrl, state, integration_id: integration.id },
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
      const stateData = await this.retrieveOAuthState(state);
      if (!stateData) throw new Error('Invalid or expired DMA OAuth state');

      const integration = await this.ctx.entityService.getEntity(
        stateData.integration_id
      );
      if (!integration.success || !integration.data)
        throw new Error('DMA integration not found');

      const config = await this.getDmaOAuthConfig();
      const tokens = await this.exchangeCodeForTokens(
        code,
        config,
        stateData.code_verifier
      );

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
      await this.deleteOAuthState(state);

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

  /**
   * Story 59.2 (AC1/AC8/AC9): pull the CONNECTIONS snapshot on demand and
   * land it as `linkedin_api` source records. Gate order mirrors the story's
   * Task 4.2: (1) DMA connected, (2) `linkedin_dma` consent granted + not
   * expired, (3) geo-eligible. A refusal is ALWAYS a typed `ServiceResult`
   * failure (`code` carries the machine-readable reason) — never a throw,
   * so an IPC caller always gets a well-formed result even when the pull
   * itself can't start. Once past the gate, the actual pull/ingest run
   * (`LinkedInDmaSnapshotIngest.runPull`) already catches its own mid-run
   * failures and returns a `status: 'failed'` result rather than throwing,
   * so a successful `ServiceResult` here (`success: true`) can still carry
   * `data.status === 'failed'` — that's an operational pull failure, not a
   * gating refusal, and the caller inspects `data.status` to tell them apart.
   */
  async pullConnectionsSnapshot(): Promise<
    ServiceResult<PullConnectionsResult>
  > {
    try {
      const status = await this.getDmaStatus();
      if (status.status === 'disconnected') {
        return {
          success: false,
          error:
            'LinkedIn DMA is not connected. Connect LinkedIn Data Portability in settings first.',
          code: 'not_connected' as PullConnectionsRefusalReason,
        };
      }
      if (status.status === 'expired') {
        return {
          success: false,
          error:
            'LinkedIn DMA consent has expired. Reconnect to renew consent.',
          code: 'consent_expired' as PullConnectionsRefusalReason,
        };
      }

      // status.status === 'connected' here, so integration_id is set — but
      // re-check consent explicitly rather than trusting getDmaStatus's
      // merged view (it can report `connected` with a null consent in the
      // narrow race between revocation and integration-status update).
      const consent = await getDmaConsent(this.ctx.entityService);
      if (!consent?.granted) {
        return {
          success: false,
          error:
            'LinkedIn DMA consent has been revoked. Reconnect to grant consent again.',
          code: 'consent_revoked' as PullConnectionsRefusalReason,
        };
      }
      if (isDmaConsentExpired(consent.expires_at)) {
        return {
          success: false,
          error:
            'LinkedIn DMA consent has expired. Reconnect to renew consent.',
          code: 'consent_expired' as PullConnectionsRefusalReason,
        };
      }

      const eligibility = await checkDmaEligibility(this.ctx.settingsService);
      if (!eligibility.eligible) {
        return {
          success: false,
          error:
            'LinkedIn DMA data portability is only available for EEA/CH users who have attested their location.',
          code: 'not_eligible' as PullConnectionsRefusalReason,
        };
      }

      if (!this.ctx.db) {
        return {
          success: false,
          error: 'Database not available for LinkedIn DMA connections pull',
        };
      }

      const tokenResult = await getValidDmaAccessToken(
        status.integration_id as string,
        (id) => this.ctx.entityService.getEntity(id),
        this.ctx.secureStorage
      );
      if (!tokenResult.success || !tokenResult.data) {
        return {
          success: false,
          error:
            tokenResult.error ||
            'Failed to get a valid LinkedIn DMA access token',
          code: 'not_connected' as PullConnectionsRefusalReason,
        };
      }

      const ingest = new LinkedInDmaSnapshotIngest({
        client: new LinkedInDmaSnapshotClient(),
        snapshotRepo: new LinkedInDmaSnapshotRepository(this.ctx.db),
        sourceRecordRepo: new ContactSourceRecordRepository(this.ctx.db),
        entityService: this.ctx.entityService,
        searchService: this.ctx.searchService,
        // Story 59.3: after a complete snapshot seals, diff it against each
        // connection's last complete-snapshot observation and emit
        // job-change review events. Relative-import precedent (this file,
        // above): plugins may construct a repository over `ctx.db` via a
        // relative import; they may not import repositories directly.
        jobChangeEmitter: new LinkedInDmaJobChangeEmitter({
          suggestionRepo: new AISuggestionRepositoryFacade(this.ctx.db),
        }),
      });

      const result = await ingest.runPull(tokenResult.data);
      return { success: true, data: result };
    } catch (error) {
      logger.error('LinkedIn DMA pull connections snapshot error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to pull LinkedIn DMA connections snapshot',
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

  private async storeOAuthState(
    state: string,
    data: DmaOAuthState
  ): Promise<void> {
    await this.ctx.settingsService.setSetting({
      key: `dma_oauth_state_${state}`,
      value: data,
    });
  }

  private async retrieveOAuthState(
    state: string
  ): Promise<DmaOAuthState | null> {
    const result = await this.ctx.settingsService.getSetting(
      `dma_oauth_state_${state}`
    );
    if (!result.success || !result.data) return null;
    const stateData = result.data as DmaOAuthState;
    if (new Date() > new Date(stateData.expires_at)) return null;
    return stateData;
  }

  private async deleteOAuthState(state: string): Promise<void> {
    await this.ctx.settingsService.deleteSetting(`dma_oauth_state_${state}`);
  }

  private generateSecureToken(): string {
    return crypto.randomBytes(32).toString('base64url');
  }

  private generateCodeVerifier(): string {
    return crypto.randomBytes(64).toString('base64url');
  }

  private async generateCodeChallenge(verifier: string): Promise<string> {
    return crypto.createHash('sha256').update(verifier).digest('base64url');
  }

  private buildAuthUrl(
    config: DmaOAuthConfig,
    state: string,
    codeChallenge: string
  ): string {
    return `${config.auth_url}?${new URLSearchParams({
      response_type: 'code',
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
      state,
      scope: config.scopes.join(' '),
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    }).toString()}`;
  }

  private async exchangeCodeForTokens(
    code: string,
    config: DmaOAuthConfig,
    codeVerifier?: string
  ): Promise<OAuthTokens> {
    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
    });

    if (codeVerifier) {
      params.append('code_verifier', codeVerifier);
    } else {
      throw new Error('PKCE code_verifier is required (RFC 8252)');
    }

    const response = await fetch(config.token_url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`DMA token exchange failed: ${error}`);
    }

    const tokens = await response.json();

    return {
      access_token: tokens.access_token,
      token_type: 'Bearer',
      expires_in: tokens.expires_in || 5184000,
      expires_at: new Date(Date.now() + (tokens.expires_in || 5184000) * 1000),
      scope: tokens.scope,
    };
  }
}
