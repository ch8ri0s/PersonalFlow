/**
 * LinkedIn Integration Service for Knowledge Graph
 * Handles OAuth2 authentication and LinkedIn API interactions
 * Stores all OAuth data as KG entities (Integration, Setting, Consent)
 */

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
  // RFC 8252: Native apps SHOULD NOT use client_secret (Section 8.5)
  client_secret?: string; // Optional, not recommended for native apps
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
    if (!entityService) throw new Error('EntityService is required for LinkedInService');
    if (!settingsService) throw new Error('SettingsService is required for LinkedInService');

    this.entityService = entityService;
    this.settingsService = settingsService;
    // Pass the database service from EntityService to SecureConfigService
    this.secureConfigService = new SecureConfigService((entityService as any).db);
    this.redirectHandler = OAuthRedirectHandler.getInstance();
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
   * Start OAuth flow for LinkedIn (RFC 8252 Compliant)
   *
   * RFC 8252 Requirements:
   * - Uses system browser via shell.openExternal (Section 8.12)
   * - Uses PKCE with S256 (Section 8.1)
   * - Uses custom URI scheme or loopback redirect (Section 7.1, 8.3)
   * - Does not use client_secret (Section 8.5)
   * - Secure state parameter (Section 5.3.5)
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

      // Generate secure state and PKCE (RFC 8252 Section 8.1)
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

      // RFC 8252 Section 8.3: Use loopback interface for LinkedIn OAuth
      // LinkedIn requires http:// or https:// redirect URIs
      // Start loopback server with dynamic port
      const redirectUri = await this.redirectHandler.startLoopbackServer({
        port: 0, // Dynamic port assignment
        host: '127.0.0.1'
      });

      // Register callback handler
      this.redirectHandler.registerCallback(state, async (callbackData) => {
        if (callbackData.error) {
          logger.error('OAuth callback error:', {
            error: callbackData.error,
            description: callbackData.error_description
          });
          return;
        }
        await this.handleCallback(callbackData.code, callbackData.state);
      });

      // Update config with RFC 8252 compliant redirect URI
      const rfc8252Config = {
        ...config,
        redirect_uri: redirectUri
      };

      // Build OAuth URL with PKCE
      const authUrl = this.buildAuthUrl(rfc8252Config, state, codeChallenge);

      // RFC 8252 Section 8.12: Open in external browser (not embedded webview)
      await shell.openExternal(authUrl);
      logger.info('LinkedIn OAuth URL opened in system browser (RFC 8252)', {
        authUrl: authUrl.substring(0, 100) + '...',
        redirectUri
      });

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

      // RFC 8252 Best Practice: Store tokens in OS keychain (not SQLite)
      // This provides OS-level encryption (macOS Keychain, Windows Credential Vault)
      await this.storeTokensInKeychain(
        stateData.integration_id,
        tokens
      );

      // Get user info
      const userInfo = await this.getUserInfo(tokens.access_token);

      // Update Integration entity (metadata only, no tokens!)
      await this.entityService.updateEntity({
        id: stateData.integration_id,
        data: {
          status: 'connected',
          user_email: userInfo.email,
          user_id: userInfo.id,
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

      // Get current tokens from OS keychain (RFC 8252 compliant storage)
      const currentTokens = await this.getTokensFromKeychain(integration_id);
      if (!currentTokens) {
        throw new Error('No tokens found in keychain');
      }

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
      // Delete tokens from OS keychain
      const service = 'personalflow-linkedin-oauth';
      const account = integration_id;
      await keychain.deletePassword(service, account);
      logger.info('OAuth tokens deleted from keychain', {
        integration_id: integration_id.substring(0, 8) + '...',
      });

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

    // RFC 8252 Compliant Configuration for LinkedIn OAuth
    // LinkedIn requires http:// or https:// redirect URIs
    // Custom URI schemes are NOT supported by LinkedIn
    // Do NOT use client_secret for native apps (RFC 8252 Section 8.5)

    return {
      provider: 'linkedin',
      client_id: clientId || '',
      // RFC 8252 Section 8.5: Native apps SHOULD NOT use client_secret
      // PKCE provides sufficient security without client secrets
      // client_secret intentionally omitted
      redirect_uri: '', // Will be set dynamically to http://127.0.0.1:PORT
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
    // RFC 8252 Section 8.5: Native apps MUST NOT use client_secret
    // Only send client_id and code_verifier (PKCE)
    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      client_id: config.client_id,
      redirect_uri: config.redirect_uri
    });

    // RFC 8252 Section 8.1: PKCE code_verifier MUST be sent
    if (codeVerifier) {
      params.append('code_verifier', codeVerifier);
    } else {
      throw new Error('PKCE code_verifier is required (RFC 8252)');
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

  /**
   * Store OAuth tokens in OS keychain (RFC 8252 compliant)
   *
   * Uses platform-specific secure storage:
   * - macOS: Keychain
   * - Windows: Credential Vault
   * - Linux: libsecret
   */
  private async storeTokensInKeychain(
    integration_id: string,
    tokens: OAuthTokens
  ): Promise<void> {
    const service = 'personalflow-linkedin-oauth';
    const account = integration_id;
    const tokenData = JSON.stringify(tokens);

    await keychain.setPassword(service, account, tokenData);
    logger.info('OAuth tokens stored securely in system keychain', {
      integration_id: integration_id.substring(0, 8) + '...',
    });
  }

  /**
   * Retrieve OAuth tokens from OS keychain
   */
  private async getTokensFromKeychain(
    integration_id: string
  ): Promise<OAuthTokens | null> {
    const service = 'personalflow-linkedin-oauth';
    const account = integration_id;

    const tokenData = await keychain.getPassword(service, account);
    if (!tokenData) {
      return null;
    }

    try {
      return JSON.parse(tokenData) as OAuthTokens;
    } catch (error) {
      logger.error('Failed to parse tokens from keychain:', error as Error);
      return null;
    }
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

      // Get tokens from OS keychain (RFC 8252 compliant storage)
      const tokens = await this.getTokensFromKeychain(integration_id);
      if (!tokens) {
        throw new Error('No tokens found in keychain');
      }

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