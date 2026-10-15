// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn Integration Service for Knowledge Graph
 * Handles OAuth2 authentication and LinkedIn API interactions
 * Stores all OAuth data as KG entities (Integration, Setting, Consent)
 *
 * IDENTITY FLOW = "Sign In with LinkedIn using OpenID Connect" (scopes
 * `openid profile email`). This is deliberately decoupled from the DMA
 * connector (`src/plugins/linkedin/dma/`), which is a separate OAuth
 * identity with its own scope, state keys, and keychain entry.
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../services/kg/EntityService.types';
import type { PluginContext } from '../../core/types';
import {
  fetchLinkedInUserInfo,
  validateLinkedInIdToken,
  storeTokensInKeychain,
  getTokensFromKeychain,
  getValidAccessToken,
} from './LinkedInApiHelpers';
import type { OAuthTokens, LinkedInUserInfo } from './LinkedInApiHelpers';
import {
  runPkceLoopbackFlow,
  retrieveOAuthStateSetting,
  deleteOAuthStateSetting,
  exchangePkceCodeForTokens,
  assertNotDisconnectedIntegration,
} from './pkceOAuthHelpers';

export interface OAuthConfig {
  provider: 'linkedin';
  client_id: string;
  client_secret?: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

// OAuthTokens is defined in LinkedInApiHelpers (the OAuth helper layer) and
// re-exported here for backward compatibility — see the import above.
export type { OAuthTokens };

/** Settings key prefix for this identity's OAuth state (distinct from DMA's). */
const OAUTH_STATE_KEY_PREFIX = 'oauth_state_';

/**
 * Split the scope list served by `SecureConfigService` (comma-joined; spaces
 * tolerated) back into an array. There is intentionally NO fallback array
 * here — SecureConfigService is the single source of LinkedIn scopes, and a
 * local default is exactly the drift this migration removed.
 */
function parseScopeList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,]+/)
    .map((scope) => scope.trim())
    .filter((scope) => scope.length > 0);
}

/**
 * Property bag of the `linkedin_integration` Consent entity written after a
 * successful LinkedIn OAuth. Exported as the single source shared by the
 * private writer and the consent-revoke-gate integration test, so the test
 * cannot drift from what production actually persists. Deliberately carries
 * no `integration_type` — it must never read as an activation consent.
 */
export function buildLinkedInConsentProperties(
  scopes: string[]
): Record<string, unknown> {
  return {
    consent_type: 'linkedin_integration',
    granted: true,
    purpose: 'Access LinkedIn data for professional networking',
    granted_scopes: scopes,
    granted_at: new Date(),
    revocable: true,
  };
}

export class LinkedInService {
  private readonly ctx: PluginContext;
  private initialized: boolean = false;

  constructor(ctx: PluginContext) {
    if (!ctx) throw new Error('PluginContext is required for LinkedInService');
    this.ctx = ctx;
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.warn('LinkedInService already initialized');
      return;
    }
    this.initialized = true;
    logger.debug('LinkedInService initialized');
  }

  async startOAuthFlow(): Promise<
    ServiceResult<{
      auth_url: string;
      state: string;
      integration_id: string;
    }>
  > {
    try {
      const config = await this.getOAuthConfig();
      const integration = await this.createIntegrationEntity(config);

      const { auth_url, state } = await runPkceLoopbackFlow({
        ctx: this.ctx,
        config,
        integration_id: integration.id,
        state_key_prefix: OAUTH_STATE_KEY_PREFIX,
        callback_error_label: 'OAuth callback error:',
        open_log_message:
          'LinkedIn OAuth URL opened in system browser (RFC 8252)',
        onCallback: (code, cbState) => this.handleCallback(code, cbState),
      });

      return {
        success: true,
        data: { auth_url, state, integration_id: integration.id },
      };
    } catch (error) {
      logger.error('LinkedIn OAuth flow start error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to start LinkedIn OAuth flow',
      };
    }
  }

  async handleCallback(
    code: string,
    state: string
  ): Promise<
    ServiceResult<{
      email: string;
      integration_id: string;
    }>
  > {
    try {
      const stateData = await retrieveOAuthStateSetting(
        this.ctx.settingsService,
        OAUTH_STATE_KEY_PREFIX,
        state
      );
      if (!stateData) throw new Error('Invalid or expired OAuth state');

      const integrationId = stateData.integration_id;
      await this.loadLiveIntegration(integrationId);

      const config = await this.getOAuthConfig();
      const tokens = await exchangePkceCodeForTokens({
        code,
        config,
        code_verifier: stateData.code_verifier,
        error_prefix: 'Token exchange failed',
      });
      // Resolve identity BEFORE touching the keychain so a failed userinfo
      // call cannot leave a grant the user already Disconnect'd.
      const userInfo = await this.resolveUserInfo(tokens, config);

      await this.loadLiveIntegration(integrationId);
      await storeTokensInKeychain(
        integrationId,
        tokens,
        this.ctx.secureStorage
      );
      try {
        await this.loadLiveIntegration(integrationId);
      } catch (error) {
        await this.ctx.secureStorage.deletePassword(
          'personalflow-linkedin-oauth',
          integrationId
        );
        throw error;
      }

      await this.ctx.entityService.updateEntity(integrationId, {
        status: 'connected',
        user_email: userInfo.email || '',
        // The OIDC `sub` is the stable, never-reassigned subject id. It is
        // written to `user_id` (the property downstream readers already use)
        // and to `user_sub`, which names the claim it actually came from.
        user_id: userInfo.sub,
        user_sub: userInfo.sub,
        user_name: userInfo.name || '',
        authorized_at: new Date(),
      });

      await this.createConsentEntity(config.scopes);
      await deleteOAuthStateSetting(
        this.ctx.settingsService,
        OAUTH_STATE_KEY_PREFIX,
        state
      );

      return {
        success: true,
        data: {
          email: userInfo.email || '',
          integration_id: integrationId,
        },
      };
    } catch (error) {
      logger.error('LinkedIn OAuth callback error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'OAuth callback failed',
      };
    }
  }

  async refreshTokens(
    integration_id: string
  ): Promise<ServiceResult<OAuthTokens>> {
    try {
      const integration =
        await this.ctx.entityService.getEntity(integration_id);
      if (!integration.success || !integration.data)
        throw new Error('Integration not found');

      const currentTokens = await getTokensFromKeychain(
        integration_id,
        this.ctx.secureStorage
      );
      if (!currentTokens) throw new Error('No tokens found in keychain');

      if (
        currentTokens.expires_at &&
        new Date() < new Date(currentTokens.expires_at)
      ) {
        return { success: true, data: currentTokens };
      }

      throw new Error(
        'LinkedIn access token expired. Please reconnect your account.'
      );
    } catch (error) {
      logger.error('Token refresh error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Token refresh failed',
      };
    }
  }

  async getProfile(
    integration_id: string
  ): Promise<ServiceResult<Record<string, unknown>>> {
    try {
      const tokenResult = await getValidAccessToken(
        integration_id,
        (id) => this.ctx.entityService.getEntity(id),
        this.ctx.secureStorage
      );
      if (!tokenResult.success || !tokenResult.data)
        throw new Error('Failed to get access token');

      // OIDC: `/v2/me` requires the deprecated `r_liteprofile` scope and 403s
      // under `openid profile email`. `/v2/userinfo` is the replacement.
      const userInfo = await fetchLinkedInUserInfo(tokenResult.data);

      // `id` is kept as an alias of `sub` so existing consumers of the profile
      // payload (e.g. LinkedInConnector's sync metadata) keep resolving.
      return { success: true, data: { ...userInfo, id: userInfo.sub } };
    } catch (error) {
      logger.error('LinkedIn get profile error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get profile',
      };
    }
  }

  /**
   * NOT SUPPORTED under the identity flow.
   *
   * LinkedIn exposes no connections API to `openid profile email` (nor to the
   * pre-OIDC scopes this flow used to request — that path only ever returned
   * an empty array behind a "requires partnership access" log). Returning an
   * empty success result made "no connections" indistinguishable from "the
   * capability does not exist", so this now fails explicitly.
   *
   * Connection data comes from the DMA connector
   * (`src/plugins/linkedin/dma/`) or the Chrome extension capture path.
   */
  async getConnections(integration_id: string): Promise<ServiceResult<any[]>> {
    try {
      const tokenResult = await getValidAccessToken(
        integration_id,
        (id) => this.ctx.entityService.getEntity(id),
        this.ctx.secureStorage
      );
      if (!tokenResult.success || !tokenResult.data)
        throw new Error('Failed to get access token');

      throw new Error(
        'LinkedIn does not expose a connections API under OpenID Connect scopes. Use the LinkedIn DMA connector to import connections.'
      );
    } catch (error) {
      logger.error('LinkedIn get connections error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get connections',
      };
    }
  }

  async isConnected(): Promise<boolean> {
    try {
      const integrations = await this.ctx.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'linkedin', status: 'connected' },
      });
      return !!(
        integrations.success &&
        integrations.data &&
        integrations.data.entities.length > 0
      );
    } catch (error) {
      logger.error('LinkedIn connection check error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  async disconnect(integration_id: string): Promise<ServiceResult<void>> {
    try {
      await this.ctx.secureStorage.deletePassword(
        'personalflow-linkedin-oauth',
        integration_id
      );
      logger.info('OAuth tokens deleted from keychain', {
        integration_id: integration_id.substring(0, 8) + '...',
      });
      await this.ctx.entityService.updateEntity(integration_id, {
        status: 'disconnected',
        disconnected_at: new Date(),
      });
      await this.revokeConsent();
      return { success: true };
    } catch (error) {
      logger.error('LinkedIn disconnect error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to disconnect LinkedIn',
      };
    }
  }

  /**
   * Build the identity OAuth config.
   *
   * `client_id` AND `scopes` both come from `SecureConfigService` — the one
   * place LinkedIn scopes are defined. `getOAuthCredential('linkedin',
   * 'client_id')` is also what `dma/LinkedInDmaService.getDmaOAuthConfig()`
   * calls; both continue to read the same credential independently.
   */
  private async getOAuthConfig(): Promise<OAuthConfig> {
    const [clientId, rawScopes] = await Promise.all([
      this.ctx.secureConfig.getOAuthCredential('linkedin', 'client_id'),
      this.ctx.secureConfig.getOAuthCredential('linkedin', 'scopes'),
    ]);

    const scopes = parseScopeList(rawScopes);
    if (scopes.length === 0) {
      throw new Error(
        'LinkedIn OAuth scopes are not configured in SecureConfigService'
      );
    }

    return {
      provider: 'linkedin',
      client_id: clientId || '',
      redirect_uri: '',
      scopes,
      auth_url: 'https://www.linkedin.com/oauth/v2/authorization',
      token_url: 'https://www.linkedin.com/oauth/v2/accessToken',
    };
  }

  /**
   * Re-read the Integration and refuse if Disconnect already won.
   * Used before the code exchange and again before/after the keychain write.
   */
  private async loadLiveIntegration(integrationId: string): Promise<Entity> {
    const integration = await this.ctx.entityService.getEntity(integrationId);
    if (!integration.success || !integration.data) {
      throw new Error('Integration not found');
    }
    assertNotDisconnectedIntegration(integration.data);
    return integration.data;
  }

  private async createIntegrationEntity(config: OAuthConfig): Promise<Entity> {
    const result = await this.ctx.entityService.createEntity('Integration', {
      integration_type: 'linkedin',
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
      scopes: config.scopes,
      status: 'pending',
      provider: 'linkedin',
    });
    if (!result.success || !result.data)
      throw new Error('Failed to create integration entity');
    return result.data;
  }

  /**
   * Resolve the connecting member's identity.
   *
   * `/v2/userinfo` (authenticated with the just-issued access token) is the
   * source of truth. The `id_token`, when present, is only a cross-check:
   * its claims are validated (iss/aud/exp — see `validateLinkedInIdToken`,
   * which documents why the signature is not verified) and its `sub` must
   * agree with userinfo's. Anything inconsistent aborts the connection.
   */
  private async resolveUserInfo(
    tokens: OAuthTokens,
    config: OAuthConfig
  ): Promise<LinkedInUserInfo> {
    if (tokens.id_token) {
      const validation = validateLinkedInIdToken({
        id_token: tokens.id_token,
        client_id: config.client_id,
      });
      if (!validation.valid) {
        throw new Error(`Invalid LinkedIn id_token: ${validation.reason}`);
      }

      const userInfo = await fetchLinkedInUserInfo(tokens.access_token);
      if (validation.claims.sub !== userInfo.sub) {
        throw new Error(
          'LinkedIn id_token subject does not match the userinfo subject'
        );
      }
      return userInfo;
    }

    // No id_token (non-OIDC grant, or the token exchange did not surface it).
    // Not fatal: userinfo is an authenticated call and remains authoritative.
    //
    // ⚠️ KNOWN GAP: `exchangePkceCodeForTokens()` in the SHARED
    // `pkceOAuthHelpers.ts` currently drops `id_token` when mapping the token
    // response, so this branch is always taken today. Forwarding it there
    // (`id_token: tokens.id_token`) is a purely additive one-liner that the
    // DMA identity ignores, and lights up the cross-check above with no
    // further changes here.
    logger.warn(
      'LinkedIn token response carried no id_token; relying on /v2/userinfo alone'
    );
    return fetchLinkedInUserInfo(tokens.access_token);
  }

  private async createConsentEntity(scopes: string[]): Promise<void> {
    await this.ctx.entityService.createEntity(
      'Consent',
      buildLinkedInConsentProperties(scopes)
    );
  }

  private async revokeConsent(): Promise<void> {
    const consents = await this.ctx.entityService.queryEntities({
      type: 'Consent',
      properties: { consent_type: 'linkedin_integration', granted: true },
    });

    if (
      consents.success &&
      consents.data &&
      consents.data.entities.length > 0
    ) {
      for (const consent of consents.data.entities) {
        await this.ctx.entityService.updateEntity(consent.id, {
          granted: false,
          revoked_at: new Date(),
        });
      }
    }
  }
}
