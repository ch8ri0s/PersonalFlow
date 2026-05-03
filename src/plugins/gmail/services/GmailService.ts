// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/* eslint-disable max-lines */
/**
 * Gmail Integration Service for Knowledge Graph
 * Handles OAuth2 authentication and Gmail API interactions
 * Stores all OAuth data as KG entities (Integration, Setting, Consent)
 * Uses platform keystore (via keychain utility) for OAuth tokens
 */

import * as crypto from 'crypto';
import { shell } from 'electron';
import { logger } from '../../../utils/logger.js';
import type { ServiceResult } from '../../../types/services';
import type {
  EntityService,
  Entity,
} from '../../../services/kg/EntityService.types';
import type { SettingsService } from '../../../services/kg/SettingsService';
import type { SecureStorage } from '../../core/ElectronConnectorContext';
import { OAuthRedirectHandler } from '../../../electron/oauth/OAuthRedirectHandler.js';

export interface OAuthConfig {
  provider: 'gmail';
  client_id: string;
  /**
   * Google-specific: Desktop app OAuth clients include client_secret
   * While RFC 8252 Section 8.5 says native apps MUST NOT use client_secret,
   * Google's implementation expects it even for Desktop app clients
   * The client_secret is "optional" in Google's docs but practically required
   */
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

/**
 * Structural shape of the scan-service surface used by
 * {@link GmailService.disconnectAndCleanup}. Declared structurally rather
 * than imported so GmailService stays decoupled from GmailScanService.
 */
export interface GmailDisconnectScanServiceLike {
  getProgress(): {
    success: boolean;
    data?: { status: string } | null | undefined;
  };
  cancelScan(): Promise<unknown>;
}

/**
 * Structural shape of the suggestion-repo surface used by
 * {@link GmailService.disconnectAndCleanup}.
 */
export interface GmailDisconnectSuggestionRepoLike {
  clearBySource(source: string): Promise<number>;
}

export class GmailService {
  private entityService: EntityService;
  private settingsService: SettingsService;
  private secureStorage: SecureStorage;
  private redirectHandler: OAuthRedirectHandler;
  private refreshPromise: Map<string, Promise<ServiceResult<OAuthTokens>>> =
    new Map();

  constructor(
    entityService: EntityService,
    settingsService: SettingsService,
    secureStorage: SecureStorage
  ) {
    if (!entityService)
      throw new Error('EntityService is required for GmailService');
    if (!settingsService)
      throw new Error('SettingsService is required for GmailService');

    this.entityService = entityService;
    this.settingsService = settingsService;
    this.secureStorage = secureStorage;
    this.redirectHandler = OAuthRedirectHandler.getInstance();
  }

  /**
   * Start OAuth flow for Gmail using Google Desktop app OAuth
   *
   * Google OAuth Requirements:
   * - Uses system browser via shell.openExternal (RFC 8252 Section 8.12)
   * - Uses PKCE with S256 for additional security (RFC 8252 Section 8.1)
   * - Uses loopback redirect (http://127.0.0.1:PORT)
   * - Includes client_secret (required by Google Desktop app OAuth)
   * - Secure state parameter (RFC 8252 Section 5.3.5)
   *
   * @param credentials - OAuth credentials (client_id, client_secret, redirect_uri)
   */
  async startOAuthFlow(credentials?: {
    client_id?: string;
    client_secret?: string;
    redirect_uri?: string;
  }): Promise<
    ServiceResult<{
      auth_url: string;
      state: string;
      integration_id: string;
    }>
  > {
    try {
      // Get OAuth config for Gmail
      const config = this.getOAuthConfig(credentials);

      // Fail fast on missing client_id — Vite `define` injects '' when
      // GOOGLE_CLIENT_ID is unset at build time, which would otherwise produce
      // a malformed auth URL and Google would reject with "Error 400: invalid_request".
      if (!config.client_id) {
        throw new Error(
          'Gmail OAuth is not configured: GOOGLE_CLIENT_ID is empty. ' +
            'Create .env.local at the repo root with GOOGLE_CLIENT_ID and ' +
            'GOOGLE_CLIENT_SECRET, then fully restart `npm run dev` ' +
            '(Vite injects these at build time).'
        );
      }

      // Reuse existing Integration entity or create a new one
      let integration: Entity;
      const existing = await this.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail' },
      });
      if (
        existing.success &&
        existing.data?.entities &&
        existing.data.entities.length > 0
      ) {
        integration = existing.data.entities[0];
        await this.entityService.updateEntity(integration.id, {
          client_id: config.client_id,
          // client_secret stored in keychain, NOT in entity properties
          redirect_uri: config.redirect_uri,
          scopes: config.scopes,
          status: 'pending',
        });
        // Update client_secret in keychain
        if (config.client_secret) {
          await this.secureStorage.setPassword(
            'personalflow-gmail-client-secret',
            integration.id,
            config.client_secret
          );
        }
        logger.info('Reusing existing Integration entity', {
          integration_id: integration.id.substring(0, 8) + '...',
        });
      } else {
        integration = await this.createIntegrationEntity(config);
      }

      // Generate secure state and PKCE (RFC 8252 Section 8.1)
      const state = this.generateSecureToken();
      const codeVerifier = this.generateCodeVerifier();
      const codeChallenge = await this.generateCodeChallenge(codeVerifier);

      // Store state in temporary Setting entity
      await this.storeOAuthState(state, {
        integration_id: integration.id,
        code_verifier: codeVerifier,
        initiated_at: new Date(),
        expires_at: new Date(Date.now() + 10 * 60 * 1000), // 10 minutes
      });

      // RFC 8252 Section 8.3: Use loopback interface for Google OAuth
      // Google does NOT support custom URI schemes - MUST use http://127.0.0.1
      // Start loopback server with dynamic port
      const redirectUri = await this.redirectHandler.startLoopbackServer({
        port: 0, // Dynamic port assignment
        host: '127.0.0.1',
      });

      // Register callback handler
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

      // Update config with RFC 8252 compliant redirect URI
      const rfc8252Config = {
        ...config,
        redirect_uri: redirectUri,
      };

      // Update Integration entity with actual redirect_uri for token exchange
      await this.entityService.updateEntity(integration.id, {
        redirect_uri: redirectUri,
      });
      logger.debug('Integration entity updated with redirect_uri', {
        integration_id: integration.id.substring(0, 8) + '...',
        redirect_uri: redirectUri,
      });

      // Build OAuth URL with PKCE
      const authUrl = this.buildAuthUrl(rfc8252Config, state, codeChallenge);

      // RFC 8252 Section 8.12: Open in external browser (not embedded webview)
      try {
        await shell.openExternal(authUrl);
        logger.info('Gmail OAuth URL opened in system browser (RFC 8252)', {
          authUrl: authUrl.substring(0, 100) + '...',
          redirectUri,
        });
      } catch (browserError) {
        logger.error('Failed to open OAuth URL in browser:', {
          error:
            browserError instanceof Error
              ? browserError.message
              : String(browserError),
        });
        throw new Error(
          'Failed to open OAuth URL in browser. Please ensure you have a default browser configured.'
        );
      }

      return {
        success: true,
        data: {
          auth_url: authUrl,
          state,
          integration_id: integration.id,
        },
      };
    } catch (error) {
      // Clean up loopback server if it was started before the error
      this.redirectHandler.stopLoopbackServer();
      logger.error('Gmail OAuth flow start error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to start Gmail OAuth flow',
      };
    }
  }

  /**
   * Handle OAuth callback
   */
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
      logger.debug('OAuth callback started', {
        hasCode: !!code,
        hasState: !!state,
      });

      // Validate and retrieve state
      const stateData = await this.retrieveOAuthState(state);
      if (!stateData) {
        throw new Error('Invalid or expired OAuth state');
      }
      logger.debug('OAuth state retrieved', {
        integration_id: stateData.integration_id,
      });

      // Get integration entity
      const integration = await this.entityService.getEntity(
        stateData.integration_id
      );
      if (!integration.success || !integration.data) {
        throw new Error('Integration not found');
      }
      logger.debug('Integration entity loaded');

      // Retrieve OAuth config from Integration entity + keychain
      const props = integration.data.properties;
      if (!props) {
        throw new Error('Integration entity has no properties');
      }
      // Retrieve client_secret from keychain (not stored in entity)
      const clientSecret = await this.secureStorage.getPassword(
        'personalflow-gmail-client-secret',
        stateData.integration_id
      );
      const config = this.getOAuthConfig({
        client_id: props.client_id,
        client_secret: clientSecret || undefined,
        redirect_uri: props.redirect_uri,
      });

      // Exchange code for tokens
      logger.debug('Exchanging code for tokens...');
      const tokens = await this.exchangeCodeForTokens(
        code,
        config,
        stateData.code_verifier
      );
      logger.debug('Tokens received from Google');

      // Store tokens securely in system keychain
      logger.debug('Storing tokens in keychain...');
      await this.storeTokens(stateData.integration_id, tokens);
      logger.debug('Tokens stored successfully');

      // Get user info
      logger.debug('Fetching user info from Google...');
      const userInfo = await this.getUserInfo(tokens.access_token);
      logger.debug('User info received', { email: userInfo.email });

      // Update Integration entity with metadata only (no tokens!)
      logger.debug('Updating integration entity...');
      await this.entityService.updateEntity(stateData.integration_id, {
        status: 'connected',
        user_email: userInfo.email,
        user_id: userInfo.id,
        user_name: userInfo.name,
        authorized_at: new Date(),
      });
      logger.debug('Integration entity updated');

      // Create consent record
      logger.debug('Creating consent entity...');
      await this.createConsentEntity(config.scopes);
      logger.debug('Consent entity created');

      // Clean up temporary state
      await this.deleteOAuthState(state);
      logger.debug('OAuth state cleaned up');

      return {
        success: true,
        data: {
          email: userInfo.email,
          integration_id: stateData.integration_id,
        },
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      const errorStack = error instanceof Error ? error.stack : undefined;

      logger.error('Gmail OAuth callback error:', {
        error: errorMessage,
        stack: errorStack,
        type: error instanceof Error ? error.constructor.name : typeof error,
      });

      return {
        success: false,
        error: errorMessage || 'OAuth callback failed',
      };
    }
  }

  /**
   * Refresh OAuth tokens
   */
  async refreshTokens(
    integration_id: string
  ): Promise<ServiceResult<OAuthTokens>> {
    try {
      // Get integration
      const integration = await this.entityService.getEntity(integration_id);
      if (!integration.success || !integration.data) {
        throw new Error('Integration not found');
      }

      // Get current tokens from keychain
      const currentTokens = await this.getTokensFromKeychain(integration_id);
      if (!currentTokens) {
        throw new Error('No tokens found in keychain');
      }

      if (!currentTokens.refresh_token) {
        throw new Error('No refresh token available');
      }

      // Retrieve client_id from integration entity and client_secret from keychain
      const props = integration.data.properties;
      if (!props) {
        throw new Error('Integration entity has no properties');
      }
      const clientSecret = await this.secureStorage.getPassword(
        'personalflow-gmail-client-secret',
        integration_id
      );
      const config = this.getOAuthConfig({
        client_id: props.client_id,
        client_secret: clientSecret || undefined,
      });

      // Refresh tokens
      const newTokens = await this.performTokenRefresh(
        currentTokens.refresh_token,
        config
      );

      // Update tokens in keychain
      await this.storeTokens(integration_id, newTokens);

      return {
        success: true,
        data: newTokens,
      };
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

  /**
   * Check if user is authenticated with valid tokens
   */
  async isAuthenticated(integration_id: string): Promise<boolean> {
    try {
      // Get tokens from keychain
      const tokens = await this.getTokensFromKeychain(integration_id);
      if (!tokens) {
        return false;
      }

      // Check if tokens exist and are not expired
      if (!tokens.access_token) {
        return false;
      }

      if (tokens.expires_at) {
        const expiresAt = new Date(tokens.expires_at);
        const now = new Date();

        // Token is expired if it expires within the next 5 minutes
        return expiresAt.getTime() > now.getTime() + 5 * 60 * 1000;
      }

      // If no expiration date, assume valid
      return true;
    } catch (error) {
      logger.error('Token authentication check error:', error as Error);
      return false;
    }
  }

  /**
   * Get Gmail messages
   */
  async getMessages(
    integration_id: string,
    query?: string
  ): Promise<ServiceResult<any[]>> {
    try {
      // Get valid access token
      const tokenResult = await this.getValidAccessToken(integration_id);
      if (!tokenResult.success || !tokenResult.data) {
        throw new Error('Failed to get access token');
      }

      // Query Gmail API
      const response = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages?${query ? `q=${encodeURIComponent(query)}` : ''}`,
        {
          headers: {
            Authorization: `Bearer ${tokenResult.data}`,
          },
        }
      );

      if (!response.ok) {
        throw new Error(`Gmail API error: ${response.statusText}`);
      }

      const data = await response.json();
      return {
        success: true,
        data: data.messages || [],
      };
    } catch (error) {
      logger.error('Gmail get messages error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get messages',
      };
    }
  }

  /**
   * Get Gmail contacts
   */
  async getContacts(integration_id: string): Promise<ServiceResult<any[]>> {
    try {
      // Get valid access token
      const tokenResult = await this.getValidAccessToken(integration_id);
      if (!tokenResult.success || !tokenResult.data) {
        throw new Error('Failed to get access token');
      }

      // Query People API
      const response = await fetch(
        'https://people.googleapis.com/v1/people/me/connections?personFields=names,emailAddresses,phoneNumbers,organizations',
        {
          headers: {
            Authorization: `Bearer ${tokenResult.data}`,
          },
        }
      );

      if (!response.ok) {
        throw new Error(`People API error: ${response.statusText}`);
      }

      const data = await response.json();
      return {
        success: true,
        data: data.connections || [],
      };
    } catch (error) {
      logger.error('Gmail get contacts error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get contacts',
      };
    }
  }

  /**
   * Check if Gmail is connected
   */
  async isConnected(): Promise<boolean> {
    try {
      const integrations = await this.entityService.queryEntities({
        type: 'Integration',
        properties: { provider: 'gmail', status: 'connected' },
      });

      return !!(
        integrations.success &&
        integrations.data &&
        integrations.data.entities.length > 0
      );
    } catch (error) {
      logger.error('Gmail connection check error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return false;
    }
  }

  /**
   * Disconnect Gmail integration
   */
  async disconnect(integration_id: string): Promise<ServiceResult<void>> {
    try {
      // Revoke token at Google (best-effort, don't block disconnect)
      await this.revokeGoogleToken(integration_id);

      // Delete tokens from keychain
      const service = 'personalflow-gmail-oauth';
      const account = integration_id;
      await this.secureStorage.deletePassword(service, account);
      logger.info('OAuth tokens deleted from keychain', {
        integration_id: integration_id.substring(0, 8) + '...',
      });

      // Update integration status
      await this.entityService.updateEntity(integration_id, {
        status: 'disconnected',
        disconnected_at: new Date(),
      });

      // Revoke consent
      await this.revokeConsent();

      return { success: true };
    } catch (error) {
      logger.error('Gmail disconnect error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to disconnect Gmail',
      };
    }
  }

  /**
   * Disconnect Gmail with full cleanup of related state.
   *
   * Wraps {@link disconnect} with two additional steps that the
   * `gmail:disconnect` IPC handler previously orchestrated inline:
   *
   *   1. Cancel any active scan via the optional scan service.
   *   2. Clear pending Gmail-sourced suggestions via the optional repo.
   *   3. Standard disconnect — revoke Google token, delete keychain,
   *      update integration status, revoke consent.
   *
   * Each step is best-effort — failures are logged at warn level but do
   * not abort the sequence. Returns counts useful for surfacing in the UI.
   *
   * The two cleanup dependencies are passed per-call rather than via the
   * constructor so GmailService itself stays decoupled from the suggestion
   * repository and scan-service types.
   */
  async disconnectAndCleanup(
    integration_id: string,
    deps: {
      scanService?: GmailDisconnectScanServiceLike | null;
      suggestionRepository?: GmailDisconnectSuggestionRepoLike | null;
    }
  ): Promise<
    ServiceResult<{ scan_cancelled: boolean; suggestions_cleared: number }>
  > {
    const stats = { scan_cancelled: false, suggestions_cleared: 0 };

    // Step 1: Cancel any active scan
    if (deps.scanService) {
      try {
        const progress = deps.scanService.getProgress();
        if (progress?.success && progress.data?.status === 'scanning') {
          await deps.scanService.cancelScan();
          stats.scan_cancelled = true;
          logger.info('Active Gmail scan cancelled during disconnect');
        }
      } catch (error) {
        logger.warn(
          'Failed to cancel scan during disconnect, proceeding:',
          error as Error
        );
      }
    }

    // Step 2: Clear pending Gmail suggestions
    if (deps.suggestionRepository) {
      try {
        stats.suggestions_cleared =
          await deps.suggestionRepository.clearBySource('gmail_scan');
        logger.info(
          `Cleared ${stats.suggestions_cleared} pending Gmail suggestions`
        );
      } catch (error) {
        logger.warn(
          'Failed to clear suggestions during disconnect:',
          error as Error
        );
      }
    }

    // Step 3: Standard disconnect — revoke Google token, delete keychain,
    // update integration status, revoke consent.
    const disconnectResult = await this.disconnect(integration_id);
    if (!disconnectResult.success) {
      return {
        success: false,
        error: disconnectResult.error || 'Failed to disconnect Gmail',
        data: stats,
      };
    }

    return { success: true, data: stats };
  }

  // Private helper methods

  /**
   * Revoke Google OAuth token (best-effort).
   * Called before deleting local tokens on disconnect.
   */
  private async revokeGoogleToken(integration_id: string): Promise<void> {
    try {
      const tokens = await this.getTokensFromKeychain(integration_id);
      if (!tokens?.access_token) return;

      const token = tokens.refresh_token || tokens.access_token;
      const response = await fetch(
        `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        }
      );

      if (response.ok) {
        logger.info('Google OAuth token revoked successfully');
      } else {
        logger.warn('Google token revocation returned non-OK status', {
          status: response.status,
        });
      }
    } catch (error) {
      logger.warn(
        'Google token revocation failed (proceeding with disconnect)',
        {
          error: error instanceof Error ? error.message : String(error),
        }
      );
    }
  }

  private getOAuthConfig(credentials?: {
    client_id?: string;
    client_secret?: string;
    redirect_uri?: string;
  }): OAuthConfig {
    // Google Desktop app OAuth configuration
    // Google requires loopback interface (http://127.0.0.1:PORT)
    // Custom URI schemes are NOT supported by Google
    //
    // Note: While RFC 8252 Section 8.5 says native apps MUST NOT use client_secret,
    // Google's Desktop app OAuth clients expect it to be sent in token exchange

    return {
      provider: 'gmail',
      client_id: credentials?.client_id || process.env.GOOGLE_CLIENT_ID || '',
      client_secret:
        credentials?.client_secret || process.env.GOOGLE_CLIENT_SECRET || '',
      redirect_uri: credentials?.redirect_uri || '', // Will be set dynamically to http://127.0.0.1:PORT
      scopes: [
        'https://www.googleapis.com/auth/gmail.readonly',
        'https://www.googleapis.com/auth/contacts.readonly',
        'https://www.googleapis.com/auth/calendar.readonly',
        'https://www.googleapis.com/auth/userinfo.email',
      ],
      auth_url: 'https://accounts.google.com/o/oauth2/v2/auth',
      token_url: 'https://oauth2.googleapis.com/token',
    };
  }

  private async createIntegrationEntity(config: OAuthConfig): Promise<Entity> {
    const result = await this.entityService.createEntity('Integration', {
      integration_type: 'gmail',
      client_id: config.client_id,
      // client_secret stored in keychain, NOT in entity properties
      redirect_uri: config.redirect_uri,
      scopes: config.scopes,
      status: 'pending',
      provider: 'gmail',
    });

    // Store client_secret securely in keychain (not in plaintext SQLite)
    if (config.client_secret && result.success && result.data) {
      await this.secureStorage.setPassword(
        'personalflow-gmail-client-secret',
        result.data.id,
        config.client_secret
      );
    }

    if (!result.success || !result.data) {
      throw new Error('Failed to create integration entity');
    }

    return result.data;
  }

  private async storeOAuthState(
    state: string,
    data: OAuthState
  ): Promise<void> {
    // SECURITY: Store PKCE code_verifier in platform keystore (short-lived, expires in 10min)
    if (data.code_verifier) {
      await this.secureStorage.setPassword(
        'PersonalFlow-Gmail-OAuth-State',
        state,
        data.code_verifier
      );
    }

    // Store state metadata in settings (without sensitive code_verifier)
    const dataToStore = {
      integration_id: data.integration_id,
      initiated_at: data.initiated_at,
      expires_at: data.expires_at,
      // code_verifier stored separately in keystore
    };

    await this.settingsService.setSetting({
      key: `oauth_state_${state}`,
      value: dataToStore,
    });
  }

  private async retrieveOAuthState(state: string): Promise<OAuthState | null> {
    const result = await this.settingsService.getSetting(
      `oauth_state_${state}`
    );
    if (!result.success || !result.data) {
      logger.warn('OAuth state not found in settings', {
        state: state.substring(0, 10) + '...',
      });
      return null;
    }

    const stateData = result.data as Omit<OAuthState, 'code_verifier'>;

    // Convert date strings to Date objects if needed
    const expiresAt =
      typeof stateData.expires_at === 'string'
        ? new Date(stateData.expires_at)
        : stateData.expires_at;

    const initiatedAt =
      typeof stateData.initiated_at === 'string'
        ? new Date(stateData.initiated_at)
        : stateData.initiated_at;

    if (new Date() > expiresAt) {
      logger.warn('OAuth state expired', {
        state: state.substring(0, 10) + '...',
        expiresAt,
        now: new Date(),
      });
      // Clean up expired code_verifier from keystore
      await this.secureStorage.deletePassword(
        'PersonalFlow-Gmail-OAuth-State',
        state
      );
      return null;
    }

    // SECURITY: Retrieve PKCE code_verifier from platform keystore
    const codeVerifier = await this.secureStorage.getPassword(
      'PersonalFlow-Gmail-OAuth-State',
      state
    );

    return {
      ...stateData,
      code_verifier: codeVerifier || undefined,
      expires_at: expiresAt,
      initiated_at: initiatedAt,
    };
  }

  private async deleteOAuthState(state: string): Promise<void> {
    // Delete state metadata from settings
    await this.settingsService.deleteSetting(`oauth_state_${state}`);

    // Delete code_verifier from keystore
    await this.secureStorage.deletePassword(
      'PersonalFlow-Gmail-OAuth-State',
      state
    );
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

  private buildAuthUrl(
    config: OAuthConfig,
    state: string,
    codeChallenge: string
  ): string {
    const params = new URLSearchParams({
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
      response_type: 'code',
      scope: config.scopes.join(' '),
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      access_type: 'offline',
      prompt: 'consent',
    });

    return `${config.auth_url}?${params.toString()}`;
  }

  private async exchangeCodeForTokens(
    code: string,
    config: OAuthConfig,
    codeVerifier?: string
  ): Promise<OAuthTokens> {
    // Google Desktop app OAuth token exchange
    // Includes client_secret even though RFC 8252 says native apps shouldn't use it
    const params = new URLSearchParams({
      code,
      client_id: config.client_id,
      redirect_uri: config.redirect_uri,
      grant_type: 'authorization_code',
    });

    // Add client_secret if provided (required by Google Desktop app OAuth)
    if (config.client_secret) {
      params.append('client_secret', config.client_secret);
    }

    // PKCE code_verifier for additional security
    if (codeVerifier) {
      params.append('code_verifier', codeVerifier);
    } else {
      throw new Error('PKCE code_verifier is required (RFC 8252)');
    }

    // Debug: Log non-sensitive token exchange metadata
    logger.debug('Token exchange request details', {
      token_url: config.token_url,
      has_code: !!code,
      has_code_verifier: !!codeVerifier,
      has_client_secret: !!config.client_secret,
    });

    const response = await fetch(config.token_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    logger.debug('Token exchange response received', {
      status: response.status,
      ok: response.ok,
      statusText: response.statusText,
    });

    if (!response.ok) {
      const error = await response.text();
      logger.error('Token exchange failed', {
        status: response.status,
        error_response: error,
        client_id_prefix: config.client_id.substring(0, 20) + '...',
      });
      throw new Error('Token exchange failed');
    }

    const tokens = await response.json();

    return {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      token_type: tokens.token_type || 'Bearer',
      expires_in: tokens.expires_in,
      expires_at: tokens.expires_in
        ? new Date(Date.now() + tokens.expires_in * 1000)
        : undefined,
      scope: tokens.scope,
    };
  }

  private async getUserInfo(accessToken: string): Promise<{
    email: string;
    id: string;
    name?: string;
  }> {
    const response = await fetch(
      'https://www.googleapis.com/oauth2/v2/userinfo',
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );

    if (!response.ok) {
      throw new Error('Failed to get user info');
    }

    const data = await response.json();
    return {
      email: data.email,
      id: data.id,
      name: data.name,
    };
  }

  private async storeTokens(
    integration_id: string,
    tokens: OAuthTokens
  ): Promise<void> {
    // Store tokens in system keychain (macOS Keychain, Windows Credential Vault, etc.)
    // This is more secure than SQLite as it uses OS-level encryption
    const service = 'personalflow-gmail-oauth';
    const account = integration_id;
    const tokenData = JSON.stringify(tokens);

    await this.secureStorage.setPassword(service, account, tokenData);
    logger.info('OAuth tokens stored securely in system keychain', {
      integration_id: integration_id.substring(0, 8) + '...',
    });
  }

  private async getTokensFromKeychain(
    integration_id: string
  ): Promise<OAuthTokens | null> {
    const service = 'personalflow-gmail-oauth';
    const account = integration_id;

    const tokenData = await this.secureStorage.getPassword(service, account);
    if (!tokenData) {
      logger.warn('No tokens in keychain for integration', {
        integration_id: integration_id.substring(0, 8) + '...',
        service,
      });
      return null;
    }

    try {
      return JSON.parse(tokenData) as OAuthTokens;
    } catch (error) {
      logger.error('Failed to parse tokens from keychain:', error as Error);
      return null;
    }
  }

  private async performTokenRefresh(
    refresh_token: string,
    config: OAuthConfig
  ): Promise<OAuthTokens> {
    // Google Desktop app OAuth token refresh
    const params = new URLSearchParams({
      refresh_token,
      client_id: config.client_id,
      grant_type: 'refresh_token',
    });

    // Add client_secret if provided (required by Google Desktop app OAuth)
    if (config.client_secret) {
      params.append('client_secret', config.client_secret);
    }

    const response = await fetch(config.token_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params.toString(),
    });

    if (!response.ok) {
      const errorText = await response.text();
      // Parse Google's error response to detect revoked/expired grants
      try {
        const errorJson = JSON.parse(errorText);
        if (errorJson.error === 'invalid_grant') {
          throw new Error('OAUTH_REAUTH_REQUIRED');
        }
      } catch (parseError) {
        if (
          parseError instanceof Error &&
          parseError.message === 'OAUTH_REAUTH_REQUIRED'
        ) {
          throw parseError;
        }
        // Not JSON, fall through to generic error
      }
      throw new Error(`Token refresh failed: ${errorText}`);
    }

    const tokens = await response.json();

    return {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token || refresh_token,
      token_type: tokens.token_type || 'Bearer',
      expires_in: tokens.expires_in,
      expires_at: tokens.expires_in
        ? new Date(Date.now() + tokens.expires_in * 1000)
        : undefined,
      scope: tokens.scope,
    };
  }

  private async createConsentEntity(scopes: string[]): Promise<void> {
    await this.entityService.createEntity('Consent', {
      consent_type: 'gmail_integration',
      granted: true,
      purpose: 'Access Gmail data for contact intelligence',
      granted_scopes: scopes,
      granted_at: new Date(),
      revocable: true,
    });
  }

  private async revokeConsent(): Promise<void> {
    const consents = await this.entityService.queryEntities({
      type: 'Consent',
      properties: { consent_type: 'gmail_integration', granted: true },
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

  async getValidAccessToken(
    integration_id: string
  ): Promise<ServiceResult<string>> {
    try {
      // Get integration
      const integration = await this.entityService.getEntity(integration_id);
      if (!integration.success || !integration.data) {
        throw new Error('Integration not found');
      }

      // Get tokens from keychain
      const tokens = await this.getTokensFromKeychain(integration_id);
      if (!tokens) {
        throw new Error('No tokens found in keychain');
      }

      // Check if token needs refresh: expired, or no expiry info but refresh_token available
      const needsRefresh = tokens.expires_at
        ? new Date() > new Date(tokens.expires_at)
        : !!tokens.refresh_token;
      if (needsRefresh) {
        // Deduplicate concurrent refresh calls for the same integration
        let refreshPromise = this.refreshPromise.get(integration_id);
        if (!refreshPromise) {
          refreshPromise = this.refreshTokens(integration_id).finally(() => {
            this.refreshPromise.delete(integration_id);
          });
          this.refreshPromise.set(integration_id, refreshPromise);
        }
        const refreshResult = await refreshPromise;
        if (!refreshResult.success || !refreshResult.data) {
          throw new Error('Failed to refresh tokens');
        }
        return {
          success: true,
          data: refreshResult.data.access_token,
        };
      }

      return {
        success: true,
        data: tokens.access_token,
      };
    } catch (error) {
      logger.error('Get valid access token error:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get access token',
      };
    }
  }
}
