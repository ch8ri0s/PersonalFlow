// @ts-nocheck
import { OAuth2Client } from 'google-auth-library';
import { google } from 'googleapis';
import { logger } from '../../utils/logger';
import type { GmailAuthConfig, GmailTokens } from './types';
import { OAuthSecurityValidator } from './security/OAuthSecurityValidator';
import { OAuthCallbackServer } from './server/OAuthCallbackServer';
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
    this.securityValidator = new OAuthSecurityValidator();
    this.callbackServer = new OAuthCallbackServer(this.securityValidator);
    this.credentialManager = new GmailCredentialManager();
  }

  /**
   * Initialize OAuth2 client with environment variables
   */
  async initialize(): Promise<void> {
    try {
      this.initializeOAuth();
      await this.credentialManager.loadStoredCredentials();
      logger.info('Gmail authentication service initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize Gmail authentication service', {
        error,
      });
      throw error;
    }
  }

  /**
   * Set up OAuth2 client configuration
   */
  private initializeOAuth(): void {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri =
      process.env.GOOGLE_REDIRECT_URI ||
      'http://localhost:8080/auth/google/callback';

    logger.info('Initializing OAuth2 client', {
      hasClientId: !!clientId,
      hasClientSecret: !!clientSecret,
      redirectUri,
      clientIdPreview: clientId
        ? clientId.substring(0, 10) + '...'
        : 'undefined',
    });

    if (!clientId || !clientSecret) {
      logger.error('Gmail OAuth credentials not configured', {
        GOOGLE_CLIENT_ID: !!clientId,
        GOOGLE_CLIENT_SECRET: !!clientSecret,
        availableEnvVars: Object.keys(process.env).filter((key) =>
          key.startsWith('GOOGLE_')
        ),
      });
      return;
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
    this.oauth2Client.on('tokens', (tokens) => {
      if (tokens.refresh_token) {
        this.credentialManager.updateCredentials(tokens);
        this.credentialManager.storeCredentials(
          tokens,
          this.credentialManager.getUserEmail() || undefined
        );
      }
    });

    logger.info('OAuth2 client initialized successfully', {
      clientId: clientId.substring(0, 10) + '...',
      redirectUri,
    });
  }

  /**
   * Generate cryptographically secure state parameter for CSRF protection
   */
  private generateOAuthState(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Validate OAuth state parameter to prevent CSRF attacks
   */
  private validateOAuthState(receivedState: string): boolean {
    if (!this.pendingOAuthState || !receivedState) {
      logger.error('OAuth state validation failed', {
        hasPendingState: !!this.pendingOAuthState,
        hasReceivedState: !!receivedState,
      });
      return false;
    }

    const isValid = crypto.timingSafeEqual(
      Buffer.from(this.pendingOAuthState),
      Buffer.from(receivedState)
    );

    if (!isValid) {
      logger.error('OAuth state parameter mismatch', {
        expected: this.pendingOAuthState.substring(0, 8) + '...',
        received: receivedState.substring(0, 8) + '...',
      });
    }

    // Clear the state after validation (one-time use)
    this.pendingOAuthState = null;
    return isValid;
  }

  /**
   * Comprehensive OAuth callback request validation
   */
  private validateCallbackRequest(
    requestUrl: string,
    parsedUrl: url.UrlWithParsedQuery
  ): string | null {
    // 1. Validate URL structure
    if (!requestUrl || !parsedUrl) {
      return 'Invalid request URL structure';
    }

    // 2. Validate pathname matches expected callback endpoint
    if (parsedUrl.pathname !== '/auth/google/callback') {
      return `Invalid callback path: ${parsedUrl.pathname}`;
    }

    // 3. Validate host/origin (for localhost callbacks)
    const host = parsedUrl.host || 'localhost:8080';
    const allowedHosts = ['localhost:8080', '127.0.0.1:8080'];

    if (!allowedHosts.some((allowedHost) => host === allowedHost)) {
      return `Invalid callback host: ${host}`;
    }

    // 4. Validate protocol (should be http for localhost development)
    const protocol = parsedUrl.protocol || 'http:';
    const allowedProtocols = ['http:', 'https:'];

    if (!allowedProtocols.includes(protocol)) {
      return `Invalid protocol: ${protocol}`;
    }

    // 5. Validate query parameters exist
    if (!parsedUrl.query || typeof parsedUrl.query !== 'object') {
      return 'Missing query parameters';
    }

    // 6. Check for suspicious query parameters (basic security check)
    const query = parsedUrl.query;
    const suspiciousPatterns = [
      /<script/i,
      /javascript:/i,
      /<iframe/i,
      /on\w+=/i, // event handlers like onclick=
      /data:text\/html/i,
    ];

    for (const [key, value] of Object.entries(query)) {
      const stringValue = Array.isArray(value)
        ? value.join('')
        : String(value || '');

      // Check for XSS patterns
      if (suspiciousPatterns.some((pattern) => pattern.test(stringValue))) {
        return `Suspicious content detected in parameter: ${key}`;
      }

      // Check parameter length (prevent DoS)
      if (stringValue.length > 10000) {
        return `Parameter too long: ${key}`;
      }
    }

    // 7. Validate expected parameters are present
    const { code, error, state } = query;

    if (!code && !error) {
      return 'Missing required OAuth parameters (code or error)';
    }

    if (code && error) {
      return 'Invalid OAuth response: both code and error present';
    }

    // All validations passed
    return null;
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
    await this.startCallbackServer();

    // Generate and store state parameter for CSRF protection
    this.pendingOAuthState = this.generateOAuthState();

    const redirectUri =
      process.env.GOOGLE_REDIRECT_URI ||
      'http://localhost:8080/auth/google/callback';

    // Additional validation before generating auth URL
    if (!this.allowedRedirectUris.includes(redirectUri)) {
      throw new Error(`Invalid redirect URI: ${redirectUri}`);
    }

    const authUrl = this.oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: this.scopes,
      redirect_uri: redirectUri,
      prompt: 'consent',
      state: this.pendingOAuthState,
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
      this.credentials = tokens;

      // Get user profile to store email
      logger.info('Fetching user profile...');
      await this.fetchUserProfile();

      // Store credentials securely
      logger.info('Storing credentials securely...');
      await this.storeCredentials(tokens);

      logger.info('OAuth callback handled successfully', {
        userEmail: this.userEmail,
        hasRefreshToken: !!tokens.refresh_token,
      });
    } catch (error) {
      logger.error('Failed to handle OAuth callback', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
        code: code?.substring(0, 20) + '...', // Log first 20 chars of code for debugging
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
    // Always try to load credentials if we don't have them yet
    // This handles the case where biometric service is set after initial load
    if (!this.credentials) {
      logger.info(
        '🔄 No credentials in memory, attempting to load from storage...'
      );
      try {
        await this.loadStoredCredentials();
        if (this.credentials) {
          logger.info('✅ Successfully loaded credentials from storage', {
            userEmail: this.userEmail,
            hasAccessToken: !!this.credentials.access_token,
            hasRefreshToken: !!this.credentials.refresh_token,
          });
        }
      } catch (error) {
        logger.warn(
          'Failed to load credentials when checking connection status',
          { error }
        );
      }
    }

    // If we still don't have credentials but have biometric service,
    // wait a moment and retry - biometric service might still be initializing
    if (!this.credentials && this.biometricService) {
      logger.info(
        '🔄 Retrying credential loading after short delay for biometric service...'
      );
      await new Promise((resolve) => setTimeout(resolve, 100));
      try {
        await this.loadStoredCredentials();
        if (this.credentials) {
          logger.info(
            '✅ Successfully loaded credentials from storage on retry',
            {
              userEmail: this.userEmail,
              hasAccessToken: !!this.credentials.access_token,
              hasRefreshToken: !!this.credentials.refresh_token,
            }
          );
        }
      } catch (error) {
        logger.warn('Failed to load credentials on retry', { error });
      }
    }

    const isConnected = this.isConnected();

    logger.info('🔍 Building connection status', {
      isConnected,
      userEmail: this.userEmail,
      hasCredentials: !!this.credentials,
      credentialsKeys: this.credentials ? Object.keys(this.credentials) : [],
      hasBiometricService: !!this.biometricService,
      hasOAuth2Client: !!this.oauth2Client,
    });

    const status: any = {
      isConnected,
      userEmail: this.userEmail || undefined,
    };

    if (this.credentials) {
      if (this.credentials.expiry_date) {
        status.tokenExpiry = new Date(this.credentials.expiry_date);
      }

      // Try to get last connected date from stored metadata
      try {
        const storedData = await this.secureStorage.getItem(
          'gmail-connection-info'
        );
        if (storedData) {
          const connectionInfo = JSON.parse(storedData);
          if (connectionInfo.lastConnected) {
            status.lastConnected = new Date(connectionInfo.lastConnected);
          }
        }
      } catch (error) {
        logger.warn('Failed to read connection info', { error });
      }
    }

    logger.info('📤 Final connection status being returned:', status);
    return status;
  }

  /**
   * Force reload credentials from storage - useful after biometric setup
   */
  async forceReloadCredentials(): Promise<void> {
    logger.info('🔄 Force reloading Gmail credentials from storage...');
    // Clear current credentials to force reload
    this.credentials = null;
    this.userEmail = null;

    // Try to load from storage
    await this.loadStoredCredentials();

    if (this.credentials) {
      logger.info('✅ Successfully force-reloaded credentials', {
        userEmail: this.userEmail,
        hasAccessToken: !!this.credentials.access_token,
        hasRefreshToken: !!this.credentials.refresh_token,
      });
    } else {
      logger.warn('❌ No credentials found during force reload');
    }
  }

  /**
   * Check if currently connected and authenticated
   */
  isConnected(): boolean {
    const hasOAuth2Client = !!this.oauth2Client;
    const hasCredentials = !!this.credentials;
    const hasAccessToken = !!(
      this.credentials && this.credentials.access_token
    );
    const isConnected = hasOAuth2Client && hasCredentials && hasAccessToken;

    logger.info('Gmail connection status check', {
      hasOAuth2Client,
      hasCredentials,
      hasAccessToken,
      isConnected,
      userEmail: this.userEmail,
    });

    return isConnected;
  }

  /**
   * Disconnect and clear stored credentials
   */
  async disconnect(): Promise<void> {
    try {
      // Revoke token if possible
      if (this.oauth2Client && this.credentials?.access_token) {
        try {
          await this.oauth2Client.revokeCredentials();
        } catch (error) {
          logger.warn('Failed to revoke OAuth token', { error });
        }
      }

      // Clear in-memory state
      this.credentials = null;
      this.userEmail = null;
      if (this.oauth2Client) {
        this.oauth2Client.setCredentials({});
      }

      // Clear stored credentials
      await this.clearStoredCredentials();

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
    return this.userEmail;
  }

  /**
   * Get current access token
   */
  getAccessToken(): string | null {
    return this.credentials?.access_token || null;
  }

  /**
   * Check if token needs refresh
   */
  needsTokenRefresh(): boolean {
    if (!this.credentials?.expiry_date) return false;

    const expiryTime = new Date(this.credentials.expiry_date);
    const now = new Date();
    const fiveMinutesFromNow = new Date(now.getTime() + 5 * 60 * 1000);

    return expiryTime <= fiveMinutesFromNow;
  }

  /**
   * Refresh access token if needed
   */
  async refreshTokenIfNeeded(): Promise<boolean> {
    if (!this.needsTokenRefresh()) {
      return true;
    }

    if (!this.oauth2Client || !this.credentials?.refresh_token) {
      logger.warn(
        'Cannot refresh token - missing OAuth client or refresh token'
      );
      return false;
    }

    try {
      const { credentials } = await this.oauth2Client.refreshAccessToken();
      this.credentials = { ...this.credentials, ...credentials };
      this.oauth2Client.setCredentials(this.credentials);

      await this.storeCredentials(this.credentials);

      logger.info('Access token refreshed successfully');
      return true;
    } catch (error) {
      logger.error('Failed to refresh access token', { error });
      return false;
    }
  }

  /**
   * Set biometric service for enhanced security
   */
  setBiometricService(biometricService: any): void {
    this.biometricService = biometricService;

    // Also configure the secure storage with biometric authentication
    if (this.secureStorage && biometricService) {
      this.secureStorage.setBiometricService(biometricService);
      logger.info(
        'Biometric service configured for Gmail authentication and secure storage'
      );

      // Always try to load stored credentials when biometric service is set
      // This ensures we can access credentials that were stored before biometric was available
      logger.info(
        'Attempting to load credentials with biometric service available'
      );
      this.loadStoredCredentials()
        .then(() => {
          logger.info(
            'Successfully loaded credentials after setting biometric service',
            {
              hasCredentials: !!this.credentials,
              userEmail: this.userEmail,
            }
          );

          // If we loaded credentials and they exist, ensure they're also in biometric storage
          if (this.credentials) {
            this.migrateToBiometricStorage();
          }
        })
        .catch((error) => {
          logger.warn(
            'Failed to load credentials after setting biometric service',
            { error }
          );
        });
    } else {
      logger.info('Biometric service configured for Gmail authentication');
    }
  }

  /**
   * Migrate existing credentials to biometric storage
   */
  private async migrateToBiometricStorage(): Promise<void> {
    if (!this.biometricService || !this.credentials) {
      return;
    }

    try {
      const credentialsToStore = {
        access_token: this.credentials.access_token,
        refresh_token: this.credentials.refresh_token,
        scope: this.credentials.scope,
        token_type: this.credentials.token_type,
        expiry_date: this.credentials.expiry_date,
        userEmail: this.userEmail,
      };

      await this.biometricService.storeCredentials('gmail', credentialsToStore);
      logger.info(
        'Successfully migrated Gmail credentials to biometric storage'
      );
    } catch (error) {
      logger.warn('Failed to migrate credentials to biometric storage', {
        error,
      });
    }
  }

  /**
   * Fetch user profile information
   */
  private async fetchUserProfile(): Promise<void> {
    if (!this.oauth2Client) {
      throw new Error('OAuth client not initialized');
    }

    try {
      const gmail = google.gmail({ version: 'v1', auth: this.oauth2Client });
      const profile = await gmail.users.getProfile({ userId: 'me' });
      this.userEmail = profile.data.emailAddress || null;

      logger.info('User profile fetched', {
        emailAddress: this.userEmail,
      });
    } catch (error) {
      logger.error('Failed to fetch user profile', { error });
      // Don't throw - this is not critical for authentication
    }
  }

  /**
   * Store credentials securely
   */
  private async storeCredentials(tokens: GmailTokens): Promise<void> {
    try {
      const credentialsToStore = {
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        scope: tokens.scope,
        token_type: tokens.token_type,
        expiry_date: tokens.expiry_date,
        userEmail: this.userEmail,
      };

      logger.info('Attempting to store credentials...', {
        hasSecureStorage: !!this.secureStorage,
        credentialsKeys: Object.keys(credentialsToStore),
      });

      // Store credentials - prefer biometric storage when available
      let credentialsStored = false;

      // Try biometric storage first if available
      if (this.biometricService) {
        try {
          await this.biometricService.storeCredentials(
            'gmail',
            credentialsToStore
          );
          logger.info('Credentials stored with biometric protection');
          credentialsStored = true;
        } catch (error) {
          logger.warn('Failed to store credentials with biometric protection', {
            error,
          });
        }
      }

      // Fall back to regular secure storage if biometric failed or unavailable
      if (!credentialsStored) {
        try {
          await this.secureStorage.setItem(
            'gmail-credentials',
            JSON.stringify(credentialsToStore)
          );
          logger.info('Credentials stored in secure storage successfully');
        } catch (storageError) {
          logger.error('Failed to store credentials in secure storage', {
            error:
              storageError instanceof Error
                ? storageError.message
                : String(storageError),
            stack:
              storageError instanceof Error ? storageError.stack : undefined,
          });
          throw storageError;
        }
      }

      // Store connection metadata (always in regular storage as it's not sensitive)
      const connectionInfo = {
        lastConnected: new Date().toISOString(),
        userEmail: this.userEmail,
      };

      try {
        await this.secureStorage.setItem(
          'gmail-connection-info',
          JSON.stringify(connectionInfo)
        );
        logger.info('Connection info stored successfully');
      } catch (infoError) {
        logger.warn('Failed to store connection info', { error: infoError });
        // Don't throw for connection info failure
      }

      logger.info('Gmail credentials stored securely');
    } catch (error) {
      logger.error('Failed to store Gmail credentials', {
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      throw new Error(
        `Failed to store authentication credentials: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  /**
   * Load stored credentials
   */
  private async loadStoredCredentials(): Promise<void> {
    try {
      logger.info('Starting to load stored Gmail credentials', {
        hasBiometricService: !!this.biometricService,
        hasSecureStorage: !!this.secureStorage,
        hasOAuth2Client: !!this.oauth2Client,
      });

      // Try biometric storage first if available
      if (this.biometricService) {
        try {
          logger.info('Attempting to load credentials from biometric storage');
          const biometricCreds =
            await this.biometricService.getCredentials('gmail');
          if (biometricCreds) {
            this.credentials = biometricCreds;
            this.userEmail = biometricCreds.userEmail || null;

            if (this.oauth2Client) {
              this.oauth2Client.setCredentials(this.credentials);
            }

            logger.info(
              '✅ Successfully loaded credentials from biometric storage',
              {
                userEmail: this.userEmail,
                hasAccessToken: !!biometricCreds.access_token,
                hasRefreshToken: !!biometricCreds.refresh_token,
              }
            );
            return;
          } else {
            logger.info('No credentials found in biometric storage');
          }
        } catch (error) {
          logger.warn('Failed to load credentials from biometric storage', {
            error,
          });
        }
      }

      // Fall back to regular secure storage
      logger.info('Attempting to load credentials from regular secure storage');
      const storedCredentials =
        await this.secureStorage.getItem('gmail-credentials');
      if (storedCredentials) {
        const credentials = JSON.parse(storedCredentials);
        this.credentials = credentials;
        this.userEmail = credentials.userEmail || null;

        if (this.oauth2Client) {
          this.oauth2Client.setCredentials(this.credentials);
        }

        logger.info(
          '✅ Successfully loaded credentials from regular secure storage',
          {
            userEmail: this.userEmail,
            hasAccessToken: !!this.credentials?.access_token,
            hasRefreshToken: !!this.credentials?.refresh_token,
          }
        );
      } else {
        logger.info('No credentials found in regular secure storage');
      }
    } catch (error) {
      logger.warn('Failed to load stored credentials', { error });
      // Continue without stored credentials
    }
  }

  /**
   * Clear all stored credentials
   */
  private async clearStoredCredentials(): Promise<void> {
    try {
      await this.secureStorage.removeItem('gmail-credentials');
      await this.secureStorage.removeItem('gmail-connection-info');

      if (this.biometricService) {
        try {
          await this.biometricService.removeCredentials('gmail');
        } catch (error) {
          logger.warn('Failed to clear biometric credentials', { error });
        }
      }

      logger.info('Cleared stored Gmail credentials');
    } catch (error) {
      logger.error('Failed to clear stored credentials', { error });
      // Don't throw - we want disconnect to succeed even if cleanup fails
    }
  }

  /**
   * Validate current credentials
   */
  async validateCredentials(): Promise<boolean> {
    if (!this.isConnected()) {
      return false;
    }

    try {
      // Try to make a simple API call to validate credentials
      const gmail = google.gmail({ version: 'v1', auth: this.oauth2Client });
      await gmail.users.getProfile({ userId: 'me' });
      return true;
    } catch (error) {
      logger.warn('Credential validation failed', { error });

      // Try to refresh if possible
      if (this.credentials?.refresh_token) {
        return await this.refreshTokenIfNeeded();
      }

      return false;
    }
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
   * Start callback server to handle OAuth redirect
   */
  private async startCallbackServer(): Promise<void> {
    if (this.callbackServer) {
      return; // Server already running
    }

    return new Promise((resolve, reject) => {
      this.callbackServer = http.createServer(async (req, res) => {
        if (!req.url) {
          res.writeHead(400, { 'Content-Type': 'text/html' });
          res.end('<html><body><h1>Invalid request</h1></body></html>');
          return;
        }

        const parsedUrl = url.parse(req.url, true);

        if (parsedUrl.pathname === '/auth/google/callback') {
          const { code, error, state } = parsedUrl.query;

          // Validate callback parameters
          const validationError = this.validateCallbackRequest(
            req.url,
            parsedUrl
          );
          if (validationError) {
            logger.error('OAuth callback validation failed', {
              error: validationError,
            });
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body>
                  <h1>Invalid OAuth Callback</h1>
                  <p>Error: ${validationError}</p>
                  <p>You can close this window and try again.</p>
                </body>
              </html>
            `);
            this.stopCallbackServer();
            return;
          }

          if (error) {
            logger.error('OAuth error received', { error });
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body>
                  <h1>Authorization Failed</h1>
                  <p>Error: ${error}</p>
                  <p>You can close this window and try again.</p>
                </body>
              </html>
            `);
            this.stopCallbackServer();
            return;
          }

          // Validate state parameter for CSRF protection
          if (
            !state ||
            typeof state !== 'string' ||
            !this.validateOAuthState(state)
          ) {
            logger.error('OAuth state validation failed', {
              hasState: !!state,
              stateType: typeof state,
            });
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body>
                  <h1>Security Validation Failed</h1>
                  <p>Invalid or missing security parameters. This may indicate a potential security issue.</p>
                  <p>Please try authorizing again.</p>
                </body>
              </html>
            `);
            this.stopCallbackServer();
            return;
          }

          if (code && typeof code === 'string') {
            try {
              // Handle the OAuth callback
              await this.handleOAuthCallback(code);

              res.writeHead(200, { 'Content-Type': 'text/html' });
              res.end(`
                <html>
                  <body>
                    <h1>Gmail Connected Successfully!</h1>
                    <p>You can close this window and return to PersonalFlow.</p>
                    <script>
                      setTimeout(() => {
                        window.close();
                      }, 2000);
                    </script>
                  </body>
                </html>
              `);

              logger.info(
                'OAuth flow completed successfully via callback server'
              );

              // Stop the server after successful authentication
              setTimeout(() => {
                this.stopCallbackServer();
              }, 1000);
            } catch (error) {
              logger.error('Failed to process OAuth callback', { error });
              res.writeHead(500, { 'Content-Type': 'text/html' });
              res.end(`
                <html>
                  <body>
                    <h1>Authentication Error</h1>
                    <p>Failed to complete Gmail connection. Please try again.</p>
                    <p>You can close this window.</p>
                  </body>
                </html>
              `);
              this.stopCallbackServer();
            }
          } else {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body>
                  <h1>Invalid Authorization Code</h1>
                  <p>No authorization code received. Please try again.</p>
                </body>
              </html>
            `);
            this.stopCallbackServer();
          }
        } else {
          res.writeHead(404, { 'Content-Type': 'text/html' });
          res.end('<html><body><h1>Not Found</h1></body></html>');
        }
      });

      this.callbackServer.on('error', (error) => {
        logger.error('Callback server error', { error });
        reject(error);
      });

      this.callbackServer.listen(8080, '127.0.0.1', () => {
        logger.info('OAuth callback server started on http://localhost:8080');
        resolve();
      });
    });
  }

  /**
   * Stop the callback server
   */
  private stopCallbackServer(): void {
    if (this.callbackServer) {
      this.callbackServer.close(() => {
        logger.info('OAuth callback server stopped');
      });
      this.callbackServer = null;
    }
  }

  /**
   * Clean up pending OAuth state (call if OAuth flow is cancelled)
   */
  private clearPendingOAuthState(): void {
    if (this.pendingOAuthState) {
      logger.info('Clearing pending OAuth state');
      this.pendingOAuthState = null;
    }
  }

  /**
   * Cleanup method to stop callback server
   */
  async cleanup(): Promise<void> {
    this.stopCallbackServer();
    this.clearPendingOAuthState();
  }
}
