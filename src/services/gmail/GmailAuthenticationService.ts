// @ts-nocheck
import { OAuth2Client } from 'google-auth-library';
import { google } from 'googleapis';
import { logger } from '../../utils/logger';
import type { GmailAuthConfig } from './types';
import { OAuthSecurityValidator } from '../oauth/shared/OAuthSecurityValidator';
import { OAuthCallbackServer } from '../oauth/shared/OAuthCallbackServer';
import { pkceManager } from '../oauth/shared/OAuthPKCEManager';
import { GmailCredentialManager } from './credentials/GmailCredentialManager';

/**
 * GmailAuthenticationService - OAuth2 authentication and token management
 * Refactored to use composed services for better maintainability
 */
export class GmailAuthenticationService {
  private oauth2Client: OAuth2Client | null = null;
  private securityValidator: OAuthSecurityValidator;
  private callbackServer: OAuthCallbackServer;
  private credentialManager: GmailCredentialManager;

  private readonly scopes = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/calendar.readonly',
  ];

  constructor() {
    logger.info('GmailAuthenticationService constructor called');
    this.securityValidator = new OAuthSecurityValidator();
    this.callbackServer = new OAuthCallbackServer(this.securityValidator);
    this.credentialManager = new GmailCredentialManager();
  }

  /**
   * Initialize OAuth2 client with environment variables
   */
  async initialize(): Promise<void> {
    try {
      const isConfigured = this.initializeOAuth();

      // Only proceed with credential operations if OAuth is configured
      if (isConfigured) {
        await this.credentialManager.loadStoredCredentials();

        // Set up OAuth client with stored credentials if available
        const credentials = this.credentialManager.getCredentials();
        if (credentials && this.oauth2Client) {
          this.oauth2Client.setCredentials(credentials);
        }

        logger.info('Gmail authentication service initialized successfully');
      } else {
        logger.info(
          'Gmail authentication service initialized in unconfigured state (missing OAuth credentials)'
        );
      }
    } catch (error) {
      logger.error('Failed to initialize Gmail authentication service', {
        error,
      });
      // Don't throw error for missing configuration - allow service to run in degraded mode
      logger.warn(
        'Gmail service will operate in degraded mode without authentication capabilities'
      );
    }
  }

  /**
   * Set up OAuth2 client configuration
   * @returns true if OAuth was successfully configured, false otherwise
   */
  private initializeOAuth(): boolean {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri =
      process.env.GOOGLE_REDIRECT_URI ||
      'http://localhost:8080/auth/google/callback';

    logger.info('Initializing OAuth2 client', {
      hasClientId: !!clientId,
      hasClientSecret: !!clientSecret,
      redirectUri,
    });

    if (!clientId || !clientSecret) {
      logger.warn(
        'Gmail OAuth credentials not configured - service will operate in limited mode',
        {
          GOOGLE_CLIENT_ID: !!clientId,
          GOOGLE_CLIENT_SECRET: !!clientSecret,
          availableEnvVars: Object.keys(process.env).filter((key) =>
            key.startsWith('GOOGLE_')
          ),
        }
      );
      return false;
    }

    // Validate redirect URI against whitelist for security
    if (!this.securityValidator.validateRedirectUri(redirectUri)) {
      logger.error('Invalid redirect URI provided', {
        providedUri: redirectUri,
        allowedUris: this.securityValidator.getAllowedRedirectUris(),
      });
      throw new Error(
        `Invalid redirect URI: ${redirectUri}. Must be one of: ${this.securityValidator.getAllowedRedirectUris().join(', ')}`
      );
    }

    this.oauth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      redirectUri
    );

    // Set up token refresh callback
    this.oauth2Client.on('tokens', async (tokens) => {
      if (tokens.refresh_token) {
        this.credentialManager.updateCredentials(tokens);
        await this.credentialManager.storeCredentials(
          tokens,
          this.credentialManager.getUserEmail() || undefined
        );
      }
    });

    logger.info('OAuth2 client initialized successfully', {
      hasClientId: !!clientId,
      redirectUri,
    });

    return true;
  }

  /**
   * Start OAuth flow and return authorization URL
   */
  async startOAuthFlow(): Promise<string> {
    if (!this.oauth2Client) {
      throw new Error(
        'Gmail integration is not configured. Please check your environment variables.'
      );
    }

    // Start the callback server first
    await this.callbackServer.start(this.handleOAuthCallback.bind(this));

    // Generate and store state parameter for CSRF protection
    const state = this.securityValidator.generateOAuthState();

    // Generate PKCE challenge for enhanced security
    const pkceChallenge = pkceManager.generatePKCEChallenge();
    const pkceParams = pkceManager.getAuthorizationParams(pkceChallenge);

    // Store PKCE verifier with state for later retrieval
    pkceManager.storePendingVerifier(state, pkceChallenge.verifier);

    const redirectUri =
      process.env.GOOGLE_REDIRECT_URI ||
      'http://localhost:8080/auth/google/callback';

    // Additional validation before generating auth URL
    if (!this.securityValidator.validateRedirectUri(redirectUri)) {
      throw new Error(`Invalid redirect URI: ${redirectUri}`);
    }

    const authUrl = this.oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: this.scopes,
      redirect_uri: redirectUri,
      prompt: 'consent',
      state: state,
      ...pkceParams, // Add PKCE parameters
    });

    // Open the OAuth URL in the user's default browser
    try {
      const { shell } = require('electron');
      await shell.openExternal(authUrl);
      logger.info('Gmail OAuth URL opened in browser successfully');
    } catch (error) {
      logger.error('Failed to open OAuth URL in browser', { error });
      throw new Error(
        'Failed to open authorization page. Please check your default browser settings.'
      );
    }

    return authUrl;
  }

  /**
   * Handle OAuth callback with authorization code
   */
  async handleOAuthCallback(code: string): Promise<void> {
    logger.info('Starting OAuth callback handling', {
      codeLength: code?.length,
    });

    if (!this.oauth2Client) {
      logger.error('OAuth client not initialized during callback');
      throw new Error('OAuth client not initialized');
    }

    try {
      logger.info('Exchanging authorization code for tokens...');
      const { tokens } = await this.oauth2Client.getToken(code);

      logger.info('Tokens received successfully', {
        hasAccessToken: !!tokens.access_token,
        hasRefreshToken: !!tokens.refresh_token,
        expiryDate: tokens.expiry_date,
      });

      this.oauth2Client.setCredentials(tokens);

      // Get user profile to store email
      logger.info('Fetching user profile...');
      const userEmail = await this.fetchUserProfile();

      // Store credentials securely
      logger.info('Storing credentials securely...');
      await this.credentialManager.storeCredentials(tokens, userEmail);

      logger.info('OAuth callback handled successfully', {
        userEmail: userEmail,
        hasRefreshToken: !!tokens.refresh_token,
      });
    } catch (error) {
      logger.error('Failed to handle OAuth callback', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        codeReceived: !!code,
      });
      throw new Error(
        `Failed to complete OAuth authorization: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Get current connection status
   */
  async getConnectionStatus(): Promise<{
    isConnected: boolean;
    userEmail?: string;
    lastConnected?: Date;
    tokenExpiry?: Date;
  }> {
    const status = await this.credentialManager.getConnectionStatus();
    
    // If connected but missing userEmail, try to fetch it
    if (status.isConnected && !status.userEmail) {
      logger.info('🔄 Connected but missing userEmail, attempting to fetch...');
      try {
        const userEmail = await this.fetchUserProfile();
        if (userEmail) {
          logger.info('✅ Successfully fetched missing userEmail:', { userEmail });
          // Update the credential manager with the fetched email
          const credentials = this.credentialManager.getCredentials();
          if (credentials) {
            await this.credentialManager.storeCredentials(credentials, userEmail);
          }
          return { ...status, userEmail };
        }
      } catch (error) {
        logger.warn('⚠️ Failed to fetch missing userEmail:', { error: error instanceof Error ? error.message : String(error) });
      }
    }
    
    return status;
  }

  /**
   * Force reload credentials from storage - useful after biometric setup
   */
  async forceReloadCredentials(): Promise<void> {
    await this.credentialManager.forceReloadCredentials();

    // Update OAuth client with reloaded credentials
    const credentials = this.credentialManager.getCredentials();
    if (credentials && this.oauth2Client) {
      this.oauth2Client.setCredentials(credentials);
    }
  }

  /**
   * Check if currently connected and authenticated
   */
  isConnected(): boolean {
    const hasOAuth2Client = !!this.oauth2Client;
    const credentials = this.credentialManager.getCredentials();
    const hasCredentials = !!credentials;
    const hasAccessToken = !!(credentials && credentials.access_token);
    const isConnected = hasOAuth2Client && hasCredentials && hasAccessToken;

    logger.info('Gmail connection status check', {
      hasOAuth2Client,
      hasCredentials,
      hasAccessToken,
      isConnected,
      userEmail: this.credentialManager.getUserEmail(),
    });

    return isConnected;
  }

  /**
   * Disconnect and clear stored credentials
   */
  async disconnect(): Promise<void> {
    try {
      // Revoke token if possible
      if (this.oauth2Client && this.credentialManager.getAccessToken()) {
        try {
          await this.oauth2Client.revokeCredentials();
        } catch (error) {
          logger.warn('Failed to revoke OAuth token', { error });
        }
      }

      // Clear in-memory state
      if (this.oauth2Client) {
        this.oauth2Client.setCredentials({});
      }

      // Clear stored credentials
      await this.credentialManager.clearStoredCredentials();

      logger.info('Gmail disconnected successfully');
    } catch (error) {
      logger.error('Error during Gmail disconnect', { error });
      throw error;
    }
  }

  /**
   * Get current OAuth2 client (for API calls)
   */
  getOAuth2Client(): OAuth2Client | null {
    return this.oauth2Client;
  }

  /**
   * Get current user email
   */
  getUserEmail(): string | null {
    return this.credentialManager.getUserEmail();
  }

  /**
   * Get current access token
   */
  getAccessToken(): string | null {
    return this.credentialManager.getAccessToken();
  }

  /**
   * Check if token needs refresh
   */
  needsTokenRefresh(): boolean {
    return this.credentialManager.needsTokenRefresh();
  }

  /**
   * Refresh access token if needed
   */
  async refreshTokenIfNeeded(): Promise<boolean> {
    if (!this.needsTokenRefresh()) {
      return true;
    }

    const credentials = this.credentialManager.getCredentials();
    if (!this.oauth2Client || !credentials?.refresh_token) {
      logger.warn(
        'Cannot refresh token - missing OAuth client or refresh token'
      );
      return false;
    }

    try {
      const { credentials: newCredentials } =
        await this.oauth2Client.refreshAccessToken();
      this.credentialManager.updateCredentials(newCredentials);
      this.oauth2Client.setCredentials(this.credentialManager.getCredentials());

      await this.credentialManager.storeCredentials(
        this.credentialManager.getCredentials()!
      );

      logger.info('Access token refreshed successfully');
      return true;
    } catch (error) {
      logger.error('Failed to refresh token', { error });
      return false;
    }
  }

  /**
   * Set biometric service for enhanced security
   */
  setBiometricService(biometricService: any): void {
    this.credentialManager.setBiometricService(biometricService);
  }

  /**
   * Validate current credentials
   */
  async validateCredentials(): Promise<boolean> {
    if (!this.isConnected()) {
      return false;
    }

    const isValid = await this.credentialManager.validateCredentials(
      this.oauth2Client
    );

    if (!isValid) {
      // Try to refresh if possible
      const credentials = this.credentialManager.getCredentials();
      if (credentials?.refresh_token) {
        return await this.refreshTokenIfNeeded();
      }
    }

    return isValid;
  }

  /**
   * Get authentication configuration
   */
  getAuthConfig(): GmailAuthConfig | null {
    if (!this.oauth2Client) {
      return null;
    }

    return {
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirectUri:
        process.env.GOOGLE_REDIRECT_URI ||
        'http://localhost:8080/auth/google/callback',
      scopes: this.scopes,
    };
  }

  /**
   * Fetch user profile information
   */
  private async fetchUserProfile(): Promise<string | null> {
    if (!this.oauth2Client) {
      throw new Error('OAuth client not initialized');
    }

    try {
      const gmail = google.gmail({ version: 'v1', auth: this.oauth2Client });
      const profile = await gmail.users.getProfile({ userId: 'me' });
      const userEmail = profile.data.emailAddress || null;

      logger.info('User profile fetched', {
        emailAddress: userEmail,
      });

      return userEmail;
    } catch (error) {
      logger.error('Failed to fetch user profile', { error });
      // Don't throw - this is not critical for authentication
      return null;
    }
  }

  /**
   * Cleanup method to stop callback server
   */
  async cleanup(): Promise<void> {
    this.callbackServer.stop();
    this.securityValidator.clearPendingOAuthState();
  }
}
