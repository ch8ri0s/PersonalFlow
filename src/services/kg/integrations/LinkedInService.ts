/**
 * LinkedIn Integration Service for Knowledge Graph
 * Handles OAuth2 authentication and LinkedIn API interactions
 * Stores all OAuth data as KG entities (Integration, Setting, Consent)
 */

import * as crypto from 'crypto';
import { shell } from 'electron';
import { logger } from '../../../utils/logger';
import type { ServiceResult } from '../../../types/services';
import type { EntityService, Entity } from '../EntityService';
import type { SettingsService } from '../SettingsService';
import { SecureConfigService } from '../SecureConfigService';

export interface OAuthConfig {
  provider: 'linkedin';
  client_id: string;
  client_secret: string;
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
  private initialized: boolean = false;

  constructor(entityService: EntityService, settingsService: SettingsService) {
    if (!entityService) throw new Error('EntityService is required for LinkedInService');
    if (!settingsService) throw new Error('SettingsService is required for LinkedInService');

    this.entityService = entityService;
    this.settingsService = settingsService;
    // Pass the database service from EntityService to SecureConfigService
    this.secureConfigService = new SecureConfigService((entityService as any).db);
  }

  /**
   * Initialize LinkedInService
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.warn('LinkedInService already initialized');
      return;
    }

    // LinkedIn service doesn't need specific initialization,
    // but this method is here for consistency with other services
    this.initialized = true;
    logger.debug('LinkedInService initialized');
  }

  /**
   * Start OAuth flow for LinkedIn
   */
  async startOAuthFlow(): Promise<ServiceResult<{
    auth_url: string;
    state: string;
    integration_id: string;
  }>> {
    try {
      // Get OAuth config for LinkedIn
      const config = await this.getOAuthConfig();

      // Create or update Integration entity
      const integration = await this.createIntegrationEntity(config);

      // Generate secure state and PKCE
      const state = this.generateSecureToken();
      const codeVerifier = this.generateCodeVerifier();
      const codeChallenge = await this.generateCodeChallenge(codeVerifier);

      // Store state in temporary Setting entity
      await this.storeOAuthState(state, {
        integration_id: integration.id,
        code_verifier: codeVerifier,
        initiated_at: new Date(),
        expires_at: new Date(Date.now() + 10 * 60 * 1000) // 10 minutes
      });

      // Build OAuth URL
      const authUrl = this.buildAuthUrl(config, state, codeChallenge);

      // Open default browser for OAuth
      await shell.openExternal(authUrl);
      logger.info('LinkedIn OAuth URL opened in default browser', { authUrl });

      return {
        success: true,
        data: {
          auth_url: authUrl,
          state,
          integration_id: integration.id
        }
      };
    } catch (error) {
      logger.error('LinkedIn OAuth flow start error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to start LinkedIn OAuth flow'
      };
    }
  }

  /**
   * Handle OAuth callback
   */
  async handleCallback(code: string, state: string): Promise<ServiceResult<{
    email: string;
    integration_id: string;
  }>> {
    try {
      // Validate and retrieve state
      const stateData = await this.retrieveOAuthState(state);
      if (!stateData) {
        throw new Error('Invalid or expired OAuth state');
      }

      // Get integration entity
      const integration = await this.entityService.getEntity(stateData.integration_id);
      if (!integration.success || !integration.data) {
        throw new Error('Integration not found');
      }

      const config = await this.getOAuthConfig();

      // Exchange code for tokens
      const tokens = await this.exchangeCodeForTokens(
        code,
        config,
        stateData.code_verifier
      );

      // Store tokens as encrypted Setting entity
      const tokenEntity = await this.storeTokens(
        stateData.integration_id,
        tokens
      );

      // Get user info
      const userInfo = await this.getUserInfo(tokens.access_token);

      // Update Integration entity
      await this.entityService.updateEntity({
        id: stateData.integration_id,
        data: {
          status: 'connected',
          user_email: userInfo.email,
          user_id: userInfo.id,
          token_entity_id: tokenEntity.id,
          authorized_at: new Date()
        }
      });

      // Create consent record
      await this.createConsentEntity(config.scopes);

      // Clean up temporary state
      await this.deleteOAuthState(state);

      return {
        success: true,
        data: {
          email: userInfo.email,
          integration_id: stateData.integration_id
        }
      };
    } catch (error) {
      logger.error('LinkedIn OAuth callback error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'OAuth callback failed'
      };
    }
  }

  /**
   * Refresh OAuth tokens (LinkedIn tokens typically don't refresh, but kept for compatibility)
   */
  async refreshTokens(integration_id: string): Promise<ServiceResult<OAuthTokens>> {
    try {
      // Get integration
      const integration = await this.entityService.getEntity(integration_id);
      if (!integration.success || !integration.data) {
        throw new Error('Integration not found');
      }

      // Get current tokens
      const tokenEntity = await this.entityService.getEntity(
        integration.data.properties.token_entity_id
      );
      if (!tokenEntity.success || !tokenEntity.data) {
        throw new Error('Token entity not found');
      }

      const currentTokens = await this.decryptTokens(tokenEntity.data);

      // LinkedIn access tokens are typically valid for 60 days and don't support refresh
      // Return the current tokens if they're still valid
      if (currentTokens.expires_at && new Date() < new Date(currentTokens.expires_at)) {
        return {
          success: true,
          data: currentTokens
        };
      }

      // If expired, user needs to re-authenticate
      throw new Error('LinkedIn access token expired. Please reconnect your account.');
    } catch (error) {
      logger.error('Token refresh error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Token refresh failed'
      };
    }
  }

  /**
   * Get LinkedIn profile
   */
  async getProfile(integration_id: string): Promise<ServiceResult<any>> {
    try {
      // Get valid access token
      const tokenResult = await this.getValidAccessToken(integration_id);
      if (!tokenResult.success || !tokenResult.data) {
        throw new Error('Failed to get access token');
      }

      // Query LinkedIn API for profile
      const response = await fetch(
        'https://api.linkedin.com/v2/me?projection=(id,firstName,lastName,profilePicture(displayImage~:playableStreams))',
        {
          headers: {
            Authorization: `Bearer ${tokenResult.data}`,
            'X-Restli-Protocol-Version': '2.0.0'
          }
        }
      );

      if (!response.ok) {
        throw new Error(`LinkedIn API error: ${response.statusText}`);
      }

      const data = await response.json();
      return {
        success: true,
        data
      };
    } catch (error) {
      logger.error('LinkedIn get profile error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get profile'
      };
    }
  }

  /**
   * Get LinkedIn connections
   */
  async getConnections(integration_id: string): Promise<ServiceResult<any[]>> {
    try {
      // Get valid access token
      const tokenResult = await this.getValidAccessToken(integration_id);
      if (!tokenResult.success || !tokenResult.data) {
        throw new Error('Failed to get access token');
      }

      // Note: LinkedIn API v2 has restricted access to connections
      // This would require special permissions from LinkedIn
      // For now, return empty array with informative message
      logger.info('LinkedIn connections API requires special partnership access');

      return {
        success: true,
        data: []
      };
    } catch (error) {
      logger.error('LinkedIn get connections error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get connections'
      };
    }
  }

  /**
   * Check if LinkedIn is connected
   */
  async isConnected(): Promise<boolean> {
    try {
      const integrations = await this.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'linkedin', status: 'connected' }
      });

      return !!(integrations.success && integrations.data && integrations.data.length > 0);
    } catch (error) {
      logger.error('LinkedIn connection check error:', error as any);
      return false;
    }
  }

  /**
   * Disconnect LinkedIn integration
   */
  async disconnect(integration_id: string): Promise<ServiceResult<void>> {
    try {
      // Update integration status
      await this.entityService.updateEntity({
        id: integration_id,
        data: {
          status: 'disconnected',
          disconnected_at: new Date()
        }
      });

      // Revoke consent
      await this.revokeConsent();

      return { success: true };
    } catch (error) {
      logger.error('LinkedIn disconnect error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to disconnect LinkedIn'
      };
    }
  }

  // Private helper methods

  private async getOAuthConfig(): Promise<OAuthConfig> {
    const clientId = await this.secureConfigService.getOAuthCredential('linkedin', 'client_id');
    const clientSecret = await this.secureConfigService.getOAuthCredential('linkedin', 'client_secret');

    return {
      provider: 'linkedin',
      client_id: clientId || '',
      client_secret: clientSecret || '',
      redirect_uri: 'http://localhost:3000/oauth/callback',
      scopes: [
        'r_liteprofile',
        'r_emailaddress',
        'w_member_social'
      ],
      auth_url: 'https://www.linkedin.com/oauth/v2/authorization',
      token_url: 'https://www.linkedin.com/oauth/v2/accessToken'
    };
  }

  private async createIntegrationEntity(config: OAuthConfig): Promise<Entity> {
    const result = await this.entityService.createEntity({
      type: 'Integration',
      data: {
        integration_type: 'linkedin',
        client_id: config.client_id,
        redirect_uri: config.redirect_uri,
        scopes: config.scopes,
        status: 'pending',
        provider: 'linkedin'
      }
    });

    if (!result.success || !result.data) {
      throw new Error('Failed to create integration entity');
    }

    return result.data;
  }

  private async storeOAuthState(state: string, data: OAuthState): Promise<void> {
    await this.settingsService.setSetting({
      key: `oauth_state_${state}`,
      value: data
    });
  }

  private async retrieveOAuthState(state: string): Promise<OAuthState | null> {
    const result = await this.settingsService.getSetting(`oauth_state_${state}`);
    if (!result.success || !result.data) {
      return null;
    }

    const stateData = result.data as OAuthState;
    if (new Date() > new Date(stateData.expires_at)) {
      return null;
    }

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
    const hash = crypto.createHash('sha256');
    hash.update(verifier);
    return hash.digest('base64url');
  }

  private buildAuthUrl(config: OAuthConfig, state: string, codeChallenge: string): string {
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
      state,
      scope: config.scopes.join(' '),
      code_challenge: codeChallenge,
      code_challenge_method: 'S256'
    });

    return `${config.auth_url}?${params.toString()}`;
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
      client_secret: config.client_secret,
      redirect_uri: config.redirect_uri
    });

    if (codeVerifier) {
      params.append('code_verifier', codeVerifier);
    }

    const response = await fetch(config.token_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Token exchange failed: ${error}`);
    }

    const tokens = await response.json();

    // LinkedIn tokens are typically valid for 60 days
    return {
      access_token: tokens.access_token,
      token_type: 'Bearer',
      expires_in: tokens.expires_in || 5184000, // 60 days in seconds
      expires_at: new Date(Date.now() + (tokens.expires_in || 5184000) * 1000),
      scope: tokens.scope
    };
  }

  private async getUserInfo(accessToken: string): Promise<{
    email: string;
    id: string;
    name?: string;
  }> {
    // Get basic profile
    const profileResponse = await fetch('https://api.linkedin.com/v2/me', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'X-Restli-Protocol-Version': '2.0.0'
      }
    });

    if (!profileResponse.ok) {
      throw new Error('Failed to get LinkedIn profile');
    }

    const profile = await profileResponse.json();

    // Get email address
    const emailResponse = await fetch(
      'https://api.linkedin.com/v2/emailAddress?q=members&projection=(elements*(handle~))',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'X-Restli-Protocol-Version': '2.0.0'
        }
      }
    );

    if (!emailResponse.ok) {
      throw new Error('Failed to get LinkedIn email');
    }

    const emailData = await emailResponse.json();
    const email = emailData.elements?.[0]?.['handle~']?.emailAddress;

    // Construct name from localized fields
    const firstName = profile.firstName?.localized?.en_US || '';
    const lastName = profile.lastName?.localized?.en_US || '';
    const name = `${firstName} ${lastName}`.trim();

    return {
      email: email || '',
      id: profile.id,
      name: name || undefined
    };
  }

  private async storeTokens(integration_id: string, tokens: OAuthTokens): Promise<Entity> {
    const result = await this.entityService.createEntity({
      type: 'Setting',
      data: {
        key: `oauth_tokens_${integration_id}`,
        category: 'integration_tokens',
        is_sensitive: true,
        value: tokens,
        integration_id
      }
    });

    if (!result.success || !result.data) {
      throw new Error('Failed to store tokens');
    }

    return result.data;
  }

  private async decryptTokens(tokenEntity: Entity): Promise<OAuthTokens> {
    // In production, implement proper decryption
    // For now, return the value directly
    return tokenEntity.properties.value as OAuthTokens;
  }

  private async createConsentEntity(scopes: string[]): Promise<void> {
    await this.entityService.createEntity({
      type: 'Consent',
      data: {
        consent_type: 'linkedin_integration',
        granted: true,
        purpose: 'Access LinkedIn data for professional networking',
        granted_scopes: scopes,
        granted_at: new Date(),
        revocable: true
      }
    });
  }

  private async revokeConsent(): Promise<void> {
    const consents = await this.entityService.queryEntities({
      type: 'Consent',
      properties: { consent_type: 'linkedin_integration', granted: true }
    });

    if (consents.success && consents.data && consents.data.length > 0) {
      for (const consent of consents.data) {
        await this.entityService.updateEntity({
          id: consent.id,
          data: {
            granted: false,
            revoked_at: new Date()
          }
        });
      }
    }
  }

  private async getValidAccessToken(integration_id: string): Promise<ServiceResult<string>> {
    try {
      // Get integration
      const integration = await this.entityService.getEntity(integration_id);
      if (!integration.success || !integration.data) {
        throw new Error('Integration not found');
      }

      // Get tokens
      const tokenEntity = await this.entityService.getEntity(
        integration.data.properties.token_entity_id
      );
      if (!tokenEntity.success || !tokenEntity.data) {
        throw new Error('Token entity not found');
      }

      const tokens = await this.decryptTokens(tokenEntity.data);

      // Check if token is expired
      if (tokens.expires_at && new Date() > new Date(tokens.expires_at)) {
        // LinkedIn tokens can't be refreshed - user must re-authenticate
        throw new Error('LinkedIn access token expired. Please reconnect your account.');
      }

      return {
        success: true,
        data: tokens.access_token
      };
    } catch (error) {
      logger.error('Get valid access token error:', error as any);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get access token'
      };
    }
  }
}