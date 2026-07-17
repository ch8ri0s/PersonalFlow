// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn Integration Service for Knowledge Graph
 * Handles OAuth2 authentication and LinkedIn API interactions
 * Stores all OAuth data as KG entities (Integration, Setting, Consent)
 */
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { Entity } from '../../../services/kg/EntityService.types';
import type { PluginContext } from '../../core/types';
import {
  buildLinkedInAuthHeaders,
  fetchLinkedInProfile,
  fetchLinkedInEmail,
  extractNameFromProfile,
  storeTokensInKeychain,
  getTokensFromKeychain,
  getValidAccessToken,
} from './LinkedInApiHelpers';
import type { OAuthTokens } from './LinkedInApiHelpers';
import {
  runPkceLoopbackFlow,
  retrieveOAuthStateSetting,
  deleteOAuthStateSetting,
  exchangePkceCodeForTokens,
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

      const integration = await this.ctx.entityService.getEntity(
        stateData.integration_id
      );
      if (!integration.success || !integration.data)
        throw new Error('Integration not found');

      const config = await this.getOAuthConfig();
      const tokens = await exchangePkceCodeForTokens({
        code,
        config,
        code_verifier: stateData.code_verifier,
        error_prefix: 'Token exchange failed',
      });

      await storeTokensInKeychain(
        stateData.integration_id,
        tokens,
        this.ctx.secureStorage
      );
      const userInfo = await this.getUserInfo(tokens.access_token);

      await this.ctx.entityService.updateEntity(stateData.integration_id, {
        status: 'connected',
        user_email: userInfo.email,
        user_id: userInfo.id,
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
          email: userInfo.email,
          integration_id: stateData.integration_id,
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

      const response = await fetch(
        'https://api.linkedin.com/v2/me?projection=(id,firstName,lastName,profilePicture(displayImage~:playableStreams))',
        {
          headers: buildLinkedInAuthHeaders(tokenResult.data),
        }
      );

      if (!response.ok)
        throw new Error(`LinkedIn API error: ${response.statusText}`);

      const data = await response.json();
      return { success: true, data };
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

  async getConnections(integration_id: string): Promise<ServiceResult<any[]>> {
    try {
      const tokenResult = await getValidAccessToken(
        integration_id,
        (id) => this.ctx.entityService.getEntity(id),
        this.ctx.secureStorage
      );
      if (!tokenResult.success || !tokenResult.data)
        throw new Error('Failed to get access token');

      logger.info(
        'LinkedIn connections API requires special partnership access'
      );
      return { success: true, data: [] };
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

  private async getOAuthConfig(): Promise<OAuthConfig> {
    const clientId = await this.ctx.secureConfig.getOAuthCredential(
      'linkedin',
      'client_id'
    );

    return {
      provider: 'linkedin',
      client_id: clientId || '',
      redirect_uri: '',
      scopes: ['r_liteprofile', 'r_emailaddress', 'w_member_social'],
      auth_url: 'https://www.linkedin.com/oauth/v2/authorization',
      token_url: 'https://www.linkedin.com/oauth/v2/accessToken',
    };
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

  private async getUserInfo(accessToken: string): Promise<{
    email: string;
    id: string;
    name?: string;
  }> {
    const profile = await fetchLinkedInProfile(accessToken);
    const email = await fetchLinkedInEmail(accessToken);
    const name = extractNameFromProfile(profile);
    return { email: email || '', id: profile.id, name: name || undefined };
  }

  private async createConsentEntity(scopes: string[]): Promise<void> {
    await this.ctx.entityService.createEntity('Consent', {
      consent_type: 'linkedin_integration',
      granted: true,
      purpose: 'Access LinkedIn data for professional networking',
      granted_scopes: scopes,
      granted_at: new Date(),
      revocable: true,
    });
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
