// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn Integration Service for Knowledge Graph
 * Handles OAuth2 authentication and LinkedIn API interactions
 * Stores all OAuth data as KG entities (Integration, Setting, Consent)
 */
/* global fetch */
import * as crypto from 'crypto';
import { shell } from 'electron';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../types/services';
import type { EntityService, Entity } from '../EntityService.types';
import type { SettingsService } from '../SettingsService';
import { SecureConfigService } from '../SecureConfigService';
import { OAuthRedirectHandler } from '../../../electron/oauth/OAuthRedirectHandler';
import keychain from '../../../utils/keychain';
export interface OAuthConfig {
  provider: 'linkedin';
  client_id: string;
  client_secret?: string;
  redirect_uri: string;
  scopes: string[];
  auth_url: string;
  token_url: string;
}

export interface OAuthTokens {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in?: number;
  expires_at?: Date;
  scope?: string;
}

interface OAuthState {
  integration_id: string;
  code_verifier?: string;
  initiated_at: Date;
  expires_at: Date;
}

export class LinkedInService {
  private entityService: EntityService;
  private settingsService: SettingsService;
  private secureConfigService: SecureConfigService;
  private redirectHandler: OAuthRedirectHandler;
  private initialized: boolean = false;

  constructor(entityService: EntityService, settingsService: SettingsService) {
    if (!entityService)
      throw new Error('EntityService is required for LinkedInService');
    if (!settingsService)
      throw new Error('SettingsService is required for LinkedInService');
    this.entityService = entityService;
    this.settingsService = settingsService;
    this.secureConfigService = new SecureConfigService(
      (entityService as any).db
    );
    this.redirectHandler = OAuthRedirectHandler.getInstance();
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
      const state = this.generateSecureToken();
      const codeVerifier = this.generateCodeVerifier();
      const codeChallenge = await this.generateCodeChallenge(codeVerifier);

      await this.storeOAuthState(state, {
        integration_id: integration.id,
        code_verifier: codeVerifier,
        initiated_at: new Date(),
        expires_at: new Date(Date.now() + 10 * 60 * 1000),
      });

      const redirectUri = await this.redirectHandler.startLoopbackServer({
        port: 0,
        host: '127.0.0.1',
      });

      this.redirectHandler.registerCallback(state, async (callbackData) => {
        if (callbackData.error) {
          logger.error('OAuth callback error:', {
            error: callbackData.error,
            description: callbackData.error_description,
          });
          return;
        }
        await this.handleCallback(callbackData.code, callbackData.state);
      });

      const rfc8252Config = { ...config, redirect_uri: redirectUri };
      const authUrl = this.buildAuthUrl(rfc8252Config, state, codeChallenge);
      await shell.openExternal(authUrl);
      logger.info('LinkedIn OAuth URL opened in system browser (RFC 8252)', {
        authUrl: authUrl.substring(0, 100) + '...',
        redirectUri,
      });

      return {
        success: true,
        data: { auth_url: authUrl, state, integration_id: integration.id },
      };
    } catch (error) {
      logger.error('LinkedIn OAuth flow start error:', error as any);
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
      const stateData = await this.retrieveOAuthState(state);
      if (!stateData) throw new Error('Invalid or expired OAuth state');

      const integration = await this.entityService.getEntity(
        stateData.integration_id
      );
      if (!integration.success || !integration.data)
        throw new Error('Integration not found');

      const config = await this.getOAuthConfig();
      const tokens = await this.exchangeCodeForTokens(
        code,
        config,
        stateData.code_verifier
      );

      await this.storeTokensInKeychain(stateData.integration_id, tokens);
      const userInfo = await this.getUserInfo(tokens.access_token);

      await this.entityService.updateEntity(stateData.integration_id, {
        status: 'connected',
        user_email: userInfo.email,
        user_id: userInfo.id,
        authorized_at: new Date(),
      });

      await this.createConsentEntity(config.scopes);
      await this.deleteOAuthState(state);

      return {
        success: true,
        data: {
          email: userInfo.email,
          integration_id: stateData.integration_id,
        },
      };
    } catch (error) {
      logger.error('LinkedIn OAuth callback error:', error as any);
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
      const integration = await this.entityService.getEntity(integration_id);
      if (!integration.success || !integration.data)
        throw new Error('Integration not found');

      const currentTokens = await this.getTokensFromKeychain(integration_id);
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
      logger.error('Token refresh error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Token refresh failed',
      };
    }
  }

  async getProfile(integration_id: string): Promise<ServiceResult<Record<string, unknown>>> {
    try {
      const tokenResult = await this.getValidAccessToken(integration_id);
      if (!tokenResult.success || !tokenResult.data)
        throw new Error('Failed to get access token');

      const response = await fetch(
        'https://api.linkedin.com/v2/me?projection=(id,firstName,lastName,profilePicture(displayImage~:playableStreams))',
        {
          headers: {
            Authorization: `Bearer ${tokenResult.data}`,
            'X-Restli-Protocol-Version': '2.0.0',
          },
        }
      );

      if (!response.ok)
        throw new Error(`LinkedIn API error: ${response.statusText}`);

      const data = await response.json();
      return { success: true, data };
    } catch (error) {
      logger.error('LinkedIn get profile error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get profile',
      };
    }
  }

  async getConnections(integration_id: string): Promise<ServiceResult<any[]>> {
    try {
      const tokenResult = await this.getValidAccessToken(integration_id);
      if (!tokenResult.success || !tokenResult.data)
        throw new Error('Failed to get access token');

      logger.info(
        'LinkedIn connections API requires special partnership access'
      );
      return { success: true, data: [] };
    } catch (error) {
      logger.error('LinkedIn get connections error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get connections',
      };
    }
  }

  async isConnected(): Promise<boolean> {
    try {
      const integrations = await this.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'linkedin', status: 'connected' },
      });
      return !!(
        integrations.success &&
        integrations.data &&
        integrations.data.entities.length > 0
      );
    } catch (error) {
      logger.error('LinkedIn connection check error:', error as any);
      return false;
    }
  }

  async disconnect(integration_id: string): Promise<ServiceResult<void>> {
    try {
      await keychain.deletePassword(
        'personalflow-linkedin-oauth',
        integration_id
      );
      logger.info('OAuth tokens deleted from keychain', {
        integration_id: integration_id.substring(0, 8) + '...',
      });
      await this.entityService.updateEntity(integration_id, {
        status: 'disconnected',
        disconnected_at: new Date(),
      });
      await this.revokeConsent();
      return { success: true };
    } catch (error) {
      logger.error('LinkedIn disconnect error:', error as any);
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
    const clientId = await this.secureConfigService.getOAuthCredential(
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
    const result = await this.entityService.createEntity('Integration', {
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

  private async storeOAuthState(
    state: string,
    data: OAuthState
  ): Promise<void> {
    await this.settingsService.setSetting({
      key: `oauth_state_${state}`,
      value: data,
    });
  }

  private async retrieveOAuthState(state: string): Promise<OAuthState | null> {
    const result = await this.settingsService.getSetting(
      `oauth_state_${state}`
    );
    if (!result.success || !result.data) return null;
    const stateData = result.data as OAuthState;
    if (new Date() > new Date(stateData.expires_at)) return null;
    return stateData;
  }

  private async deleteOAuthState(state: string): Promise<void> {
    await this.settingsService.deleteSetting(`oauth_state_${state}`);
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
    config: OAuthConfig,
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
    config: OAuthConfig,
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
      throw new Error(`Token exchange failed: ${error}`);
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

  private async getUserInfo(accessToken: string): Promise<{
    email: string;
    id: string;
    name?: string;
  }> {
    const profile = await this.fetchLinkedInProfile(accessToken);
    const email = await this.fetchLinkedInEmail(accessToken);
    const name = this.extractNameFromProfile(profile);
    return { email: email || '', id: profile.id, name: name || undefined };
  }

  private buildLinkedInAuthHeaders(
    accessToken: string
  ): Record<string, string> {
    return {
      Authorization: `Bearer ${accessToken}`,
      'X-Restli-Protocol-Version': '2.0.0',
    };
  }

  private async fetchLinkedInProfile(accessToken: string): Promise<any> {
    const response = await fetch('https://api.linkedin.com/v2/me', {
      headers: this.buildLinkedInAuthHeaders(accessToken),
    });
    if (!response.ok) throw new Error('Failed to get LinkedIn profile');
    return response.json();
  }

  private async fetchLinkedInEmail(accessToken: string): Promise<string> {
    const response = await fetch(
      'https://api.linkedin.com/v2/emailAddress?q=members&projection=(elements*(handle~))',
      { headers: this.buildLinkedInAuthHeaders(accessToken) }
    );
    if (!response.ok) throw new Error('Failed to get LinkedIn email');
    const emailData = await response.json();
    return emailData.elements?.[0]?.['handle~']?.emailAddress || '';
  }

  private extractNameFromProfile(profile: any): string | undefined {
    const name =
      `${profile.firstName?.localized?.en_US || ''} ${profile.lastName?.localized?.en_US || ''}`.trim();
    return name || undefined;
  }

  private async storeTokensInKeychain(
    integration_id: string,
    tokens: OAuthTokens
  ): Promise<void> {
    await keychain.setPassword(
      'personalflow-linkedin-oauth',
      integration_id,
      JSON.stringify(tokens)
    );
    logger.info('OAuth tokens stored securely in system keychain', {
      integration_id: integration_id.substring(0, 8) + '...',
    });
  }

  private async getTokensFromKeychain(
    integration_id: string
  ): Promise<OAuthTokens | null> {
    const tokenData = await keychain.getPassword(
      'personalflow-linkedin-oauth',
      integration_id
    );
    if (!tokenData) return null;

    try {
      return JSON.parse(tokenData) as OAuthTokens;
    } catch (error) {
      logger.error('Failed to parse tokens from keychain:', error as Error);
      return null;
    }
  }

  private async createConsentEntity(scopes: string[]): Promise<void> {
    await this.entityService.createEntity('Consent', {
      consent_type: 'linkedin_integration',
      granted: true,
      purpose: 'Access LinkedIn data for professional networking',
      granted_scopes: scopes,
      granted_at: new Date(),
      revocable: true,
    });
  }

  private async revokeConsent(): Promise<void> {
    const consents = await this.entityService.queryEntities({
      type: 'Consent',
      properties: { consent_type: 'linkedin_integration', granted: true },
    });

    if (
      consents.success &&
      consents.data &&
      consents.data.entities.length > 0
    ) {
      for (const consent of consents.data.entities) {
        await this.entityService.updateEntity(consent.id, {
          granted: false,
          revoked_at: new Date(),
        });
      }
    }
  }

  private async getValidAccessToken(
    integration_id: string
  ): Promise<ServiceResult<string>> {
    try {
      const integration = await this.entityService.getEntity(integration_id);
      if (!integration.success || !integration.data)
        throw new Error('Integration not found');

      const tokens = await this.getTokensFromKeychain(integration_id);
      if (!tokens) throw new Error('No tokens found in keychain');

      if (tokens.expires_at && new Date() > new Date(tokens.expires_at)) {
        throw new Error(
          'LinkedIn access token expired. Please reconnect your account.'
        );
      }

      return { success: true, data: tokens.access_token };
    } catch (error) {
      logger.error('Get valid access token error:', error as any);
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get access token',
      };
    }
  }
}
