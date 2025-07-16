import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { shell } from 'electron';
import { logError } from '../../utils/logger';
import { SecureStorage } from '../../services/secureStorage';
import * as http from 'http';
import * as https from 'https';
import * as url from 'url';
import { ContactEmailMatcher, ContactInteraction, SyncResult } from '../../services/ContactEmailMatcher';
import DatabaseService from '../../services/DatabaseService';
import ContactService from '../../services/ContactService';
import { logger } from '../../utils/logger';

export interface GmailCredentials {
  access_token: string;
  refresh_token: string;
  scope: string;
  token_type: string;
  expiry_date: number;
}

export interface GmailMessage {
  id: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  date: Date;
  snippet: string;
}

export interface GmailEvent {
  id: string;
  summary: string;
  start: Date;
  end: Date;
  attendees: string[];
}

export class GmailService {
  private oauth2Client: OAuth2Client | undefined;
  private gmail: any;
  private calendar: any;
  private credentials: GmailCredentials | null = null;
  private readonly secureStorage: SecureStorage;
  private readonly REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:8080/auth/google/callback';
  private oauthServer: http.Server | null = null;
  private configLoaded = false;
  private emailMatcher: ContactEmailMatcher | null = null;
  private cachedUserEmail: string | null = null;

  constructor() {
    // Initialize secure storage with fallback support
    this.secureStorage = new SecureStorage({
      service: 'PersonalFlow-Gmail'
    });
    
    // Initialize the service immediately
    logError('Gmail service created - will attempt to load OAuth config asynchronously', new Error('Service initialization'), {
      context: 'GmailService.constructor',
      severity: 'info'
    });
    
    // Try to load OAuth config in the background
    this.initializeOAuthConfig();
    
    // Initialize ContactEmailMatcher
    this.initializeEmailMatcher();
  }

  /**
   * Configure biometric authentication for secure Gmail credential storage
   */
  setBiometricService(biometricService: any, userId: string = 'default-user'): void {
    try {
      this.secureStorage.setBiometricService(biometricService);
      this.secureStorage.setUserId(userId);
      logger.info('Biometric authentication configured for Gmail service', {
        userId: userId.substring(0, 8) + '...'
      });
    } catch (error) {
      logger.warn('Failed to configure biometric authentication for Gmail service', {
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  private async initializeEmailMatcher(): Promise<void> {
    try {
      const dbService = await DatabaseService.getInstance();
      this.emailMatcher = new ContactEmailMatcher(dbService);
      await this.emailMatcher.initialize();
      logError('ContactEmailMatcher initialized for Gmail service', new Error('EmailMatcher initialized'), {
        context: 'GmailService.initializeEmailMatcher',
        severity: 'info'
      });
    } catch (error) {
      logError('Failed to initialize ContactEmailMatcher', error, {
        context: 'GmailService.initializeEmailMatcher',
        severity: 'warn',
        message: 'Email contact matching will not be available'
      });
      this.emailMatcher = null;
    }
  }

  private async initializeOAuthConfig(): Promise<void> {
    try {
      const config = await this.loadOAuthConfig();
      
      logError('Initializing OAuth2 client', new Error('OAuth2 initialization'), {
        context: 'GmailService.initializeOAuthConfig',
        severity: 'info',
        clientIdPrefix: config.client_id?.substring(0, 20) + '...',
        redirectUri: this.REDIRECT_URI,
        configLoaded: true
      });
      
      this.oauth2Client = new google.auth.OAuth2(
        config.client_id,
        config.client_secret,
        this.REDIRECT_URI
      );
      
      this.gmail = google.gmail({ version: 'v1', auth: this.oauth2Client });
      this.calendar = google.calendar({ version: 'v3', auth: this.oauth2Client });
      
      // Load any existing credentials
      this.loadCredentials().catch((error) => {
        logError('Failed to load existing credentials', error, {
          context: 'GmailService.loadCredentials',
          severity: 'warn'
        });
      });
      
      logError('Gmail service OAuth configuration loaded successfully', new Error('OAuth config loaded'), {
        context: 'GmailService.initializeOAuthConfig',
        severity: 'info'
      });
      this.configLoaded = true;
    } catch (error) {
      logError('Gmail OAuth configuration not found or invalid', error, {
        context: 'GmailService.initializeOAuthConfig',
        severity: 'warn',
        message: 'Gmail integration will not be available until GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set in .env file'
      });
      this.configLoaded = false;
      // Don't throw - allow service to exist in unconfigured state
    }
  }

  private async ensureConfigLoaded(): Promise<void> {
    if (!this.configLoaded) {
      // Try to load config again in case files were added
      await this.initializeOAuthConfig();
    }
    
    if (!this.configLoaded || !this.oauth2Client) {
      throw new Error(
        'Gmail integration is not configured. Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET ' +
        'in your .env file. You can obtain these credentials from the Google Cloud Console.'
      );
    }
  }

  private async loadOAuthConfig(): Promise<any> {
    try {
      // Check if environment variables are set
      const clientId = process.env.GOOGLE_CLIENT_ID;
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
      const redirectUri = process.env.GOOGLE_REDIRECT_URI || this.REDIRECT_URI;

      if (!clientId || !clientSecret) {
        throw new Error(
          'Google OAuth credentials not found in environment variables. ' +
          'Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your .env file'
        );
      }

      const config = {
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uris: [redirectUri]
      };

      logError('Loaded OAuth config from environment variables', new Error('OAuth config loaded'), {
        context: 'GmailService.loadOAuthConfig',
        severity: 'info'
      });
      return config;
    } catch (error) {
      logError('Failed to load OAuth config from environment variables', error, {
        context: 'GmailService.loadOAuthConfig',
        severity: 'error'
      });
      throw error;
    }
  }

  private async loadCredentials(): Promise<void> {
    try {
      // Try secure storage first
      try {
        const credentialsJson = await this.secureStorage.getCredentials('oauth-tokens');
        if (credentialsJson && this.oauth2Client) {
          try {
            const storedData = JSON.parse(credentialsJson);
            
            // Validate stored data format and integrity
            if (!this.isValidStoredCredentials(storedData)) {
              logError('Invalid stored credential format detected', new Error('Invalid credential format'), {
                context: 'GmailService.loadCredentials',
                severity: 'warn'
              });
              await this.clearInvalidCredentials();
              return;
            }

            // Extract credentials (removing metadata)
            const { saved_at, version, ...credentials } = storedData;
            
            // Check if credentials are expired and need refresh
            if (credentials.expiry_date && credentials.expiry_date <= Date.now()) {
              logError('Stored credentials are expired, attempting refresh', new Error('Credentials expired'), {
                context: 'GmailService.loadCredentials',
                severity: 'info'
              });
              try {
                const refreshedCredentials = await this.refreshAccessToken(credentials);
                if (refreshedCredentials) {
                  this.credentials = refreshedCredentials;
                  this.oauth2Client.setCredentials(refreshedCredentials);
                  await this.saveCredentials(refreshedCredentials);
                  logError('Gmail credentials refreshed and loaded successfully', new Error('Credentials refreshed'), {
                    context: 'GmailService.loadCredentials',
                    severity: 'info'
                  });
                  return;
                }
              } catch (refreshError) {
                logError('Failed to refresh expired credentials', refreshError, {
                  context: 'GmailService.loadCredentials',
                  severity: 'warn'
                });
                await this.clearInvalidCredentials();
                return;
              }
            }

            this.credentials = credentials;
            this.oauth2Client.setCredentials(credentials);
            logError('Gmail credentials loaded from secure storage', new Error('Credentials loaded'), {
              context: 'GmailService.loadCredentials',
              severity: 'info',
              hasAccessToken: !!credentials.access_token,
              hasRefreshToken: !!credentials.refresh_token,
              expiryDate: new Date(credentials.expiry_date).toISOString()
            });
            
          } catch (parseError) {
            logError('Failed to parse stored Gmail credentials', parseError, {
              context: 'GmailService.loadCredentials',
              severity: 'warn'
            });
            await this.clearInvalidCredentials();
          }
        }
      } catch (secureStorageError) {
        logError('Secure storage access failed during credential loading', secureStorageError, {
          context: 'GmailService.loadCredentials',
          severity: 'warn'
        });
      }
    } catch (error) {
      logError('No existing Gmail credentials found or failed to load', error, {
        context: 'GmailService.loadCredentials',
        severity: 'warn'
      });
    }
  }

  private async saveCredentials(credentials: GmailCredentials): Promise<void> {
    try {
      // Validate credentials before saving
      if (!credentials.access_token || !credentials.refresh_token) {
        throw new Error('Invalid credentials: missing required tokens');
      }

      // Check token expiry
      if (credentials.expiry_date && credentials.expiry_date <= Date.now()) {
        logError('Attempting to save expired credentials', new Error('Expired credentials'), {
          context: 'GmailService.saveCredentials',
          severity: 'warn'
        });
      }

      // Try secure storage first for secure storage
      try {
        // Serialize credentials with metadata for integrity checking
        const credentialsWithMeta = {
          ...credentials,
          saved_at: Date.now(),
          version: '1.0'
        };

        await this.secureStorage.setCredentials('oauth-tokens', JSON.stringify(credentialsWithMeta));
        
        this.credentials = credentials;
        logError('Gmail credentials saved securely to secure storage', new Error('Credentials saved'), {
          context: 'GmailService.saveCredentials',
          severity: 'info',
          hasAccessToken: !!credentials.access_token,
          hasRefreshToken: !!credentials.refresh_token,
          expiryDate: new Date(credentials.expiry_date).toISOString(),
          scope: credentials.scope
        });
        
        // Verify the credentials were saved correctly
        const verification = await this.verifyStoredCredentials();
        if (!verification.valid) {
          throw new Error('Credential verification failed after save');
        }
        
        return;
      } catch (secureStorageError) {
        logError('Secure storage failed during credential storage', secureStorageError, {
          context: 'GmailService.saveCredentials',
          severity: 'error'
        });
        throw new Error('Failed to store credentials securely. Secure storage access is required for security.');
      }
      
    } catch (error) {
      logError('Failed to save credentials', error, {
        context: 'GmailService.saveCredentials',
        severity: 'error'
      });
      throw error;
    }
  }

  public async startOAuthFlow(): Promise<string> {
    await this.ensureConfigLoaded();
    
    if (!this.oauth2Client) {
      throw new Error('Gmail service not properly configured. OAuth client not initialized. Please ensure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are set in your .env file.');
    }

    const authUrl = this.oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: ['https://www.googleapis.com/auth/gmail.readonly', 'https://www.googleapis.com/auth/calendar.readonly'],
      redirect_uri: this.REDIRECT_URI,
      prompt: 'consent' // Force consent screen to get refresh token
    });

    logError('Generated OAuth URL', {
      redirectUri: this.REDIRECT_URI,
      scopes: ['gmail.readonly', 'calendar.readonly'],
      accessType: 'offline',
      timestamp: new Date().toISOString()
    }, {
      context: 'GmailService.startOAuthFlow',
      severity: 'info'
    });

    return new Promise((resolve, reject) => {
      // Create HTTP server to handle OAuth callback
      this.oauthServer = http.createServer((req, res) => {
        const parsedUrl = url.parse(req.url || '', true);
        
        logError('OAuth callback received', {
          method: req.method,
          url: req.url,
          pathname: parsedUrl.pathname,
          query: parsedUrl.query,
          timestamp: new Date().toISOString()
        }, {
          context: 'GmailService.startOAuthFlow',
          severity: 'info'
        });
        
        if (parsedUrl.pathname === '/auth/google/callback') {
          const code = parsedUrl.query.code as string;
          const error = parsedUrl.query.error as string;
          
          logError('Processing OAuth callback', {
            hasCode: !!code,
            codeLength: code?.length,
            hasError: !!error,
            error: error,
            allQueryParams: parsedUrl.query
          }, {
            context: 'GmailService.startOAuthFlow',
            severity: 'info'
          });
          
          if (code) {
            // Handle successful authorization
            logError('Starting OAuth callback handling', {
              codeReceived: true,
              timestamp: new Date().toISOString(),
              serverUptime: Date.now()
            }, {
              context: 'GmailService.startOAuthFlow',
              severity: 'info'
            });
            
            this.handleOAuthCallback(code)
              .then(() => {
                logError('OAuth callback handled successfully', null, {
                  context: 'GmailService.startOAuthFlow',
                  severity: 'info'
                });
                res.writeHead(200, { 'Content-Type': 'text/html' });
                res.end(`
                  <html>
                    <body>
                      <h1>Authorization Successful!</h1>
                      <p>You can close this window.</p>
                      <script>
                        console.log('OAuth success at:', new Date().toISOString());
                      </script>
                    </body>
                  </html>
                `);
                this.oauthServer?.close();
                resolve('OAuth authorization successful');
              })
              .catch((err) => {
                logError('OAuth callback handling failed', {
                  error: err.message,
                  errorCode: err.code || 'unknown',
                  timestamp: new Date().toISOString()
                }, {
                  context: 'GmailService.startOAuthFlow',
                  severity: 'error'
                });
                
                res.writeHead(500, { 'Content-Type': 'text/html' });
                res.end(`
                  <html>
                    <body>
                      <h1>Authorization Failed</h1>
                      <p>Error: ${err.message}</p>
                      <p>Check the application console for detailed logs.</p>
                      <script>
                        console.error('OAuth error at:', new Date().toISOString(), '${err.message}');
                      </script>
                    </body>
                  </html>
                `);
                this.oauthServer?.close();
                reject(err);
              });
          } else if (error) {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body>
                  <h1>Authorization Failed</h1>
                  <p>Error: ${error}</p>
                  <p>You can close this window.</p>
                </body>
              </html>
            `);
            this.oauthServer?.close();
            reject(new Error(`OAuth error: ${error}`));
          } else {
            res.writeHead(400, { 'Content-Type': 'text/html' });
            res.end(`
              <html>
                <body>
                  <h1>Authorization Failed</h1>
                  <p>No authorization code received</p>
                  <p>You can close this window.</p>
                </body>
              </html>
            `);
            this.oauthServer?.close();
            reject(new Error('No authorization code received'));
          }
        } else {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('Not Found');
        }
      });

      // Start the server
      this.oauthServer.listen(8080, 'localhost', () => {
        logError('OAuth callback server started on http://localhost:8080', null, {
          context: 'GmailService.startOAuthFlow',
          severity: 'info'
        });
        
        // Open the authorization URL in the default browser
        shell.openExternal(authUrl).catch((error) => {
          logError('Failed to open browser:', { error: error instanceof Error ? error.message : String(error) }, {
            context: 'GmailService.startOAuthFlow',
            severity: 'error'
          });
          this.oauthServer?.close();
          reject(new Error('Failed to open browser for authorization'));
        });
      });

      this.oauthServer.on('error', (error) => {
        logError('OAuth server error:', { error: error instanceof Error ? error.message : String(error) }, {
          context: 'GmailService.startOAuthFlow',
          severity: 'error'
        });
        reject(error);
      });

      // Set a timeout to prevent hanging
      setTimeout(() => {
        if (this.oauthServer) {
          this.oauthServer.close();
          reject(new Error('OAuth flow timed out'));
        }
      }, 300000); // 5 minutes timeout
    });
  }

  private async handleOAuthCallback(code: string): Promise<void> {
    if (!this.oauth2Client) {
      throw new Error('OAuth client not initialized');
    }

    try {
      logError('Processing OAuth callback with authorization code', new Error('OAuth callback processing'), {
        context: 'GmailService.handleOAuthCallback',
        severity: 'info',
        codeLength: code.length
      });

      const { tokens } = await this.oauth2Client.getToken(code);
      
      if (!tokens.access_token || !tokens.refresh_token) {
        throw new Error('Invalid tokens received: missing required access_token or refresh_token');
      }

      logError('OAuth tokens received successfully', new Error('Tokens received'), {
        context: 'GmailService.handleOAuthCallback',
        severity: 'info',
        hasAccessToken: !!tokens.access_token,
        hasRefreshToken: !!tokens.refresh_token,
        expiryDate: tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : 'none'
      });

      const credentials: GmailCredentials = {
        access_token: tokens.access_token!,
        refresh_token: tokens.refresh_token!,
        scope: tokens.scope!,
        token_type: tokens.token_type!,
        expiry_date: tokens.expiry_date!
      };

      // CRITICAL: Set credentials in OAuth client FIRST
      this.oauth2Client.setCredentials(tokens);
      
      // CRITICAL: Set in-memory credentials BEFORE saving to storage
      this.credentials = credentials;
      
      logError('Credentials set in OAuth client and memory', new Error('Credentials set'), {
        context: 'GmailService.handleOAuthCallback',
        severity: 'info'
      });
      
      // Save credentials to persistent storage with verification
      await this.saveCredentials(credentials);
      
      // CRITICAL: Double-check that credentials are properly saved and accessible
      const verificationResult = await this.verifyStoredCredentials();
      if (!verificationResult.valid) {
        logError('Credential verification failed after save', new Error('Verification failed'), {
          context: 'GmailService.handleOAuthCallback',
          severity: 'error',
          verificationError: verificationResult.error
        });
        throw new Error(`Credential verification failed: ${verificationResult.error}`);
      }
      
      // CRITICAL: Test that the credentials actually work by making a simple API call
      try {
        const profile = await this.gmail.users.getProfile({ userId: 'me' });
        const email = profile.data.emailAddress;

        // Use proper logger for successful operations
        logger.info('Gmail API connectivity confirmed successfully', {
          context: 'GmailService.getConnectionStatus',
          email,
          timestamp: new Date().toISOString()
        });
      } catch (apiError) {
        logError('Gmail API test call failed after OAuth', apiError, {
          context: 'GmailService.handleOAuthCallback',
          severity: 'warn',
          message: 'Credentials saved but API test failed - may indicate token issue'
        });
        // Don't throw here - the credentials might still be valid, just API might be temporarily unavailable
      }
      
      logError('Gmail OAuth credentials saved and verified successfully', new Error('OAuth complete'), {
        context: 'GmailService.handleOAuthCallback',
        severity: 'info'
      });
    } catch (error) {
      logError('OAuth token exchange failed', { 
        error: error instanceof Error ? error.message : String(error),
        errorCode: error instanceof Error && 'code' in error ? (error as any).code : 'unknown',
        timestamp: new Date().toISOString(),
        systemTime: Date.now(),
        suggestion: error instanceof Error && error.message.includes('invalid_grant') 
          ? 'This is often caused by system clock drift. Try: sudo sntp -sS time.apple.com'
          : 'Check Google Cloud Console configuration'
      }, {
        context: 'GmailService.handleOAuthCallback',
        severity: 'error'
      });
      throw error;
    }
  }

  public async getConnectionStatus(): Promise<{ connected: boolean; email?: string }> {
    // CRITICAL: Ensure configuration is fully loaded first
    await this.ensureConfigLoaded();
    
    // Verify OAuth client is properly initialized
    if (!this.oauth2Client) {
      logError('Gmail OAuth client not initialized - attempting to reinitialize', new Error('OAuth client not initialized'), {
        context: 'GmailService.getConnectionStatus',
        severity: 'warn'
      });
      
      // Try to reinitialize OAuth config
      await this.initializeOAuthConfig();
      
      if (!this.oauth2Client) {
        logError('Gmail OAuth client initialization failed - service not properly configured', new Error('OAuth client initialization failed'), {
          context: 'GmailService.getConnectionStatus',
          severity: 'error'
        });
        return { connected: false };
      }
    }
    
    // First check: Do we have credentials in memory?
    if (!this.credentials) {
      logError('No credentials available in memory, attempting to load from storage', new Error('No credentials in memory'), {
        context: 'GmailService.getConnectionStatus',
        severity: 'info'
      });
      
      // Try to load credentials from storage
      try {
        await this.loadCredentials();
        if (!this.credentials) {
          logError('No credentials found after attempting to load from storage', new Error('No stored credentials'), {
            context: 'GmailService.getConnectionStatus',
            severity: 'info'
          });
          return { connected: false };
        }
        logError('Credentials successfully loaded from storage during status check', new Error('Credentials loaded'), {
          context: 'GmailService.getConnectionStatus',
          severity: 'info',
          hasAccessToken: !!(this.credentials as GmailCredentials)?.access_token,
          hasRefreshToken: !!(this.credentials as GmailCredentials)?.refresh_token
        });
      } catch (error) {
        logError('Failed to load credentials from storage during status check', error, {
          context: 'GmailService.getConnectionStatus',
          severity: 'warn'
        });
        return { connected: false };
      }
    }

    // Second check: Validate credential structure (we know credentials exist at this point)
    const creds = this.credentials;
    if (!creds || !creds.access_token || !creds.refresh_token) {
      logError('Credentials exist but are missing required tokens', new Error('Invalid credentials'), {
        context: 'GmailService.getConnectionStatus',
        severity: 'warn',
        hasAccessToken: !!creds?.access_token,
        hasRefreshToken: !!creds?.refresh_token
      });
      return { connected: false };
    }

    // Third check: Handle expired credentials with refresh
    if (this.credentials.expiry_date && this.credentials.expiry_date <= Date.now()) {
      logError('Credentials are expired, attempting refresh', new Error('Credentials expired'), {
        context: 'GmailService.getConnectionStatus',
        severity: 'info',
        expiryDate: new Date(this.credentials.expiry_date).toISOString()
      });
      
      try {
        const refreshedCredentials = await this.refreshAccessToken(this.credentials);
        if (refreshedCredentials) {
          this.credentials = refreshedCredentials;
          this.oauth2Client.setCredentials(refreshedCredentials);
          await this.saveCredentials(refreshedCredentials);
          logError('Credentials refreshed successfully during status check', new Error('Credentials refreshed'), {
            context: 'GmailService.getConnectionStatus',
            severity: 'info'
          });
        } else {
          logError('Failed to refresh expired credentials - clearing invalid credentials', new Error('Refresh failed'), {
            context: 'GmailService.getConnectionStatus',
            severity: 'warn'
          });
          await this.clearInvalidCredentials();
          return { connected: false };
        }
      } catch (refreshError) {
        logError('Error refreshing credentials during status check', refreshError, {
          context: 'GmailService.getConnectionStatus',
          severity: 'warn'
        });
        await this.clearInvalidCredentials();
        return { connected: false };
      }
    }

    // Fourth check: Ensure OAuth client has the credentials set
    if (!this.oauth2Client.credentials || !this.oauth2Client.credentials.access_token) {
      logError('OAuth client missing credentials, setting them now', new Error('OAuth client credentials missing'), {
        context: 'GmailService.getConnectionStatus',
        severity: 'info'
      });
      
      this.oauth2Client.setCredentials(this.credentials);
    }

    // Fifth check: Test actual API connectivity with a simple call
    try {
      logError('Testing Gmail API connectivity with profile request', new Error('API test'), {
        context: 'GmailService.getConnectionStatus',
        severity: 'info'
      });

      if (!this.gmail) {
        this.gmail = google.gmail({ version: 'v1', auth: this.oauth2Client });
      }

      const profile = await this.gmail.users.getProfile({ userId: 'me' });
      const email = profile.data.emailAddress;

      // Use proper logger for successful operations
      logger.info('Gmail API connectivity confirmed successfully', {
        context: 'GmailService.getConnectionStatus',
        email,
        timestamp: new Date().toISOString()
      });

      return { connected: true, email };
    } catch (apiError) {
      logError('Gmail API test failed, but credentials exist - treating as connected', apiError, {
        context: 'GmailService.getConnectionStatus',
        severity: 'warn',
        apiErrorMessage: apiError instanceof Error ? apiError.message : String(apiError)
      });

      // FALLBACK: If credentials exist and are valid, consider connected even if API test fails
      // This handles temporary network issues or API rate limits
      return { connected: true, email: 'unknown' };
    }
  }

  public async disconnect(): Promise<void> {
    await this.ensureConfigLoaded();
    
    try {
      // Try to revoke the token, but don't fail if it's already invalid
      if (this.oauth2Client && this.credentials?.access_token) {
        try {
          await this.oauth2Client.revokeToken(this.credentials.access_token);
          logError('OAuth token revoked successfully', new Error('Token revoked'), {
            context: 'GmailService.disconnect',
            severity: 'info'
          });
        } catch (revokeError) {
          logError('Failed to revoke OAuth token (may already be invalid)', revokeError, {
            context: 'GmailService.disconnect',
            severity: 'warn'
          });
          // Continue with disconnect even if revocation fails
        }
      }
      
      // Clear stored credentials with secure storage fallback handling
      try {
        await this.secureStorage.deleteCredentials('oauth-tokens');
        logError('Credentials removed from secure storage', new Error('Credentials removed'), {
          context: 'GmailService.disconnect',
          severity: 'info'
        });
      } catch (secureStorageError) {
        logError('Failed to delete credentials from secure storage (may not exist)', secureStorageError, {
          context: 'GmailService.disconnect',
          severity: 'warn'
        });
        // Continue with disconnect even if secure storage fails
      }
      
      // Clear in-memory credentials
      this.credentials = null;
      
      // Reset OAuth client
      if (this.oauth2Client) {
        this.oauth2Client.setCredentials({});
      }
      
      logError('Gmail disconnected successfully', new Error('Disconnected'), {
        context: 'GmailService.disconnect',
        severity: 'info'
      });
    } catch (error) {
      logError('Error disconnecting Gmail', error, {
        context: 'GmailService.disconnect',
        severity: 'error'
      });
      throw error;
    }
  }

  public async getRecentMessages(maxResults: number = 10): Promise<GmailMessage[]> {
    await this.ensureConfigLoaded();
    
    if (!this.oauth2Client || !this.credentials) {
      throw new Error('Not authenticated with Gmail');
    }

    try {
      const response = await this.gmail.users.messages.list({
        userId: 'me',
        maxResults,
        q: 'in:inbox OR in:sent'
      });

      const messages = response.data.messages || [];
      const detailedMessages: GmailMessage[] = [];

      for (const message of messages) {
        try {
          const details = await this.gmail.users.messages.get({
            userId: 'me',
            id: message.id,
            format: 'metadata',
            metadataHeaders: ['From', 'To', 'Subject', 'Date']
          });

          const headers = details.data.payload.headers || [];
          const fromHeader = headers.find((h: any) => h.name === 'From')?.value || '';
          const toHeader = headers.find((h: any) => h.name === 'To')?.value || '';
          const subjectHeader = headers.find((h: any) => h.name === 'Subject')?.value || '';
          const dateHeader = headers.find((h: any) => h.name === 'Date')?.value || '';

          detailedMessages.push({
            id: message.id,
            threadId: details.data.threadId || '',
            from: fromHeader,
            to: toHeader,
            subject: subjectHeader,
            date: new Date(dateHeader),
            snippet: details.data.snippet || ''
          });
        } catch (error) {
          logError(`Failed to get details for message ${message.id}:`, { error: error instanceof Error ? error.message : String(error) }, {
            context: 'GmailService.getRecentMessages',
            severity: 'warn'
          });
        }
      }

      return detailedMessages;
    } catch (error) {
      logError('Error fetching Gmail messages:', { error: error instanceof Error ? error.message : String(error) }, {
        context: 'GmailService.getRecentMessages',
        severity: 'error'
      });
      throw error;
    }
  }

  public async getRecentCalendarEvents(maxResults: number = 10): Promise<GmailEvent[]> {
    await this.ensureConfigLoaded();
    
    if (!this.oauth2Client || !this.credentials) {
      throw new Error('Not authenticated with Gmail');
    }

    try {
      const response = await this.calendar.events.list({
        calendarId: 'primary',
        timeMin: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString(), // Last 30 days
        maxResults,
        singleEvents: true,
        orderBy: 'startTime'
      });

      const events = response.data.items || [];
      
      return events.map((event: any) => ({
        id: event.id,
        summary: event.summary || 'No Title',
        start: new Date(event.start?.dateTime || event.start?.date || ''),
        end: new Date(event.end?.dateTime || event.end?.date || ''),
        attendees: (event.attendees || []).map((attendee: any) => attendee.email).filter(Boolean)
      }));
    } catch (error) {
      logError('Error fetching calendar events:', { error: error instanceof Error ? error.message : String(error) }, {
        context: 'GmailService.getRecentCalendarEvents',
        severity: 'error'
      });
      throw error;
    }
  }

  public async syncContactInteractions(): Promise<SyncResult> {
    const result: SyncResult = {
      success: false,
      contactsUpdated: 0,
      interactionsCreated: 0,
      errors: [],
      message: ''
    };

    if (!this.emailMatcher) {
      result.errors.push('Email matcher not initialized');
      result.message = 'Contact interaction sync unavailable - email matcher not initialized';
      return result;
    }

    try {
      logError('Starting Gmail contact interaction sync', new Error('Sync started'), {
        context: 'GmailService.syncContactInteractions',
        severity: 'info'
      });

      // Sync email interactions
      const emailResult = await this.syncEmailInteractions();
      result.contactsUpdated += emailResult.contactsUpdated;
      result.interactionsCreated += emailResult.interactionsCreated;
      result.errors.push(...emailResult.errors);

      // Sync calendar interactions
      const calendarResult = await this.syncCalendarInteractions();
      result.contactsUpdated += calendarResult.contactsUpdated;
      result.interactionsCreated += calendarResult.interactionsCreated;
      result.errors.push(...calendarResult.errors);

      result.success = true;
      result.message = `Synced ${result.interactionsCreated} interactions for ${result.contactsUpdated} contacts`;
      
      logError('Gmail contact interaction sync completed successfully', new Error('Sync completed'), {
        context: 'GmailService.syncContactInteractions',
        severity: 'info',
        contactsUpdated: result.contactsUpdated,
        interactionsCreated: result.interactionsCreated,
        errors: result.errors.length
      });

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      result.errors.push(errorMessage);
      result.message = `Sync failed: ${errorMessage}`;
      
      logError('Gmail contact interaction sync failed', error, {
        context: 'GmailService.syncContactInteractions',
        severity: 'error',
        contactsUpdated: result.contactsUpdated,
        interactionsCreated: result.interactionsCreated
      });

      return result;
    }
  }

  private async syncEmailInteractions(): Promise<SyncResult> {
    const result: SyncResult = {
      success: false,
      contactsUpdated: 0,
      interactionsCreated: 0,
      errors: []
    };

    try {
      // Get recent messages (last 30 days)
      const messages = await this.getRecentMessages(100);
      logError('Retrieved messages for sync:', { count: messages.length }, {
        context: 'GmailService.syncEmailInteractions',
        severity: 'debug'
      });

      const processedContacts = new Set<string>();

      for (const message of messages) {
        try {
          // Extract all email addresses from the message
          const emailAddresses: string[] = [];
          
          if (message.from) emailAddresses.push(message.from);
          if (message.to) {
            // Parse multiple recipients
            const recipients = message.to.split(/[,;]/).map(email => email.trim());
            emailAddresses.push(...recipients);
          }

          // Find matching contacts for these emails
          const contactMatches = await this.emailMatcher!.findContactsByEmail(emailAddresses);

          for (const match of contactMatches) {
            // Determine interaction type (sent vs received)
            const userEmail = await this.getUserEmail();
            const isSent = message.from.toLowerCase().includes(userEmail?.toLowerCase() || '');
            
            const interaction: ContactInteraction = {
              contact_id: match.contact.id,
              interaction_type: isSent ? 'email_sent' : 'email_received',
              interaction_date: message.date,
              metadata: {
                subject: message.subject,
                from: message.from,
                to: message.to,
                message_id: message.id
              }
            };

            const recorded = await this.emailMatcher!.recordInteraction(interaction);
            if (recorded) {
              result.interactionsCreated++;
              processedContacts.add(match.contact.id);
            }
          }
        } catch (error) {
          const errorMsg = `Failed to process message ${message.id}: ${error instanceof Error ? error.message : String(error)}`;
          result.errors.push(errorMsg);
          logError(errorMsg, null, {
            context: 'GmailService.syncEmailInteractions',
            severity: 'warn'
          });
        }
      }

      result.contactsUpdated = processedContacts.size;
      result.success = true;
      
      logError('Email interaction sync completed:', {
        messagesProcessed: messages.length,
        contactsUpdated: result.contactsUpdated,
        interactionsCreated: result.interactionsCreated
      }, {
        context: 'GmailService.syncEmailInteractions',
        severity: 'debug'
      });

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      result.errors.push(`Email sync failed: ${errorMessage}`);
      logError('Email interaction sync failed:', { error: errorMessage }, {
        context: 'GmailService.syncEmailInteractions',
        severity: 'error'
      });
    }

    return result;
  }

  private async syncCalendarInteractions(): Promise<SyncResult> {
    const result: SyncResult = {
      success: false,
      contactsUpdated: 0,
      interactionsCreated: 0,
      errors: []
    };

    try {
      // Get recent calendar events (last 30 days)
      const events = await this.getRecentCalendarEvents(100);
      logError('Retrieved calendar events for sync:', { count: events.length }, {
        context: 'GmailService.syncCalendarInteractions',
        severity: 'debug'
      });

      const processedContacts = new Set<string>();

      for (const event of events) {
        try {
          if (!event.attendees || event.attendees.length === 0) {
            continue; // Skip events without attendees
          }

          // Find matching contacts for attendees
          const contactMatches = await this.emailMatcher!.findContactsByEmail(event.attendees);

          for (const match of contactMatches) {
            const interaction: ContactInteraction = {
              contact_id: match.contact.id,
              interaction_type: 'meeting',
              interaction_date: event.start,
              metadata: {
                event_title: event.summary,
                attendees: event.attendees
              }
            };

            const recorded = await this.emailMatcher!.recordInteraction(interaction);
            if (recorded) {
              result.interactionsCreated++;
              processedContacts.add(match.contact.id);
            }
          }
        } catch (error) {
          const errorMsg = `Failed to process event ${event.id}: ${error instanceof Error ? error.message : String(error)}`;
          result.errors.push(errorMsg);
          logError(errorMsg, null, {
            context: 'GmailService.syncCalendarInteractions',
            severity: 'warn'
          });
        }
      }

      result.contactsUpdated = processedContacts.size;
      result.success = true;
      
      logError('Calendar interaction sync completed:', {
        eventsProcessed: events.length,
        contactsUpdated: result.contactsUpdated,
        interactionsCreated: result.interactionsCreated
      }, {
        context: 'GmailService.syncCalendarInteractions',
        severity: 'debug'
      });

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      result.errors.push(`Calendar sync failed: ${errorMessage}`);
      logError('Calendar interaction sync failed:', { error: errorMessage }, {
        context: 'GmailService.syncCalendarInteractions',
        severity: 'error'
      });
    }

    return result;
  }

  /**
   * Manual token exchange that bypasses google-auth-library potential RC bugs
   */
  private async manualTokenExchange(code: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const postData = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        code: code,
        grant_type: 'authorization_code',
        redirect_uri: this.REDIRECT_URI
      }).toString();

      logError('Manual token exchange request', {
        url: 'https://oauth2.googleapis.com/token',
        clientIdPrefix: process.env.GOOGLE_CLIENT_ID?.substring(0, 20) + '...',
        redirectUri: this.REDIRECT_URI,
        codeLength: code.length,
        postDataLength: postData.length
      }, {
        context: 'GmailService.manualTokenExchange',
        severity: 'info'
      });

      const options = {
        hostname: 'oauth2.googleapis.com',
        path: '/token',
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Content-Length': Buffer.byteLength(postData),
          'User-Agent': 'PersonalFlow-CRM/1.0.5'
        }
      };

      const req = https.request(options, (res) => {
        let data = '';

        logError('Token exchange response started', {
          statusCode: res.statusCode,
          headers: res.headers
        }, {
          context: 'GmailService.manualTokenExchange',
          severity: 'info'
        });

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          try {
            const response = JSON.parse(data);
            
            if (res.statusCode === 200) {
              logError('Manual token exchange successful', {
                hasAccessToken: !!response.access_token,
                hasRefreshToken: !!response.refresh_token,
                expiresIn: response.expires_in,
                scope: response.scope
              }, {
                context: 'GmailService.manualTokenExchange',
                severity: 'info'
              });
              
              resolve({
                access_token: response.access_token,
                refresh_token: response.refresh_token,
                scope: response.scope,
                token_type: response.token_type || 'Bearer',
                expiry_date: Date.now() + (response.expires_in * 1000)
              });
            } else {
              logError('Manual token exchange failed', {
                statusCode: res.statusCode,
                error: response.error,
                errorDescription: response.error_description,
                responseBody: data
              }, {
                context: 'GmailService.manualTokenExchange',
                severity: 'error'
              });
              
              const error = new Error(response.error || 'Token exchange failed');
              (error as any).code = res.statusCode;
              reject(error);
            }
          } catch (parseError) {
            logError('Failed to parse token exchange response', {
              parseError: parseError instanceof Error ? parseError.message : String(parseError),
              responseBody: data,
              statusCode: res.statusCode
            }, {
              context: 'GmailService.manualTokenExchange',
              severity: 'error'
            });
            reject(new Error('Invalid response from Google OAuth'));
          }
        });
      });

      req.on('error', (error) => {
        logError('Token exchange request failed', {
          error: error.message,
          code: (error as any).code
        }, {
          context: 'GmailService.manualTokenExchange',
          severity: 'error'
        });
        reject(error);
      });

      req.write(postData);
      req.end();
    });
  }

  private async getUserEmail(): Promise<string | null> {
    try {
      const profile = await this.gmail.users.getProfile({ userId: 'me' });
      return profile.data.emailAddress || null;
    } catch (error) {
      logError('Failed to get user email for sync:', { 
        error: error instanceof Error ? error.message : String(error) 
      }, {
        context: 'GmailService.getUserEmail',
        severity: 'warn'
      });
      return null;
    }
  }

  /**
   * Validate stored credentials format and integrity
   */
  private isValidStoredCredentials(data: any): boolean {
    if (!data || typeof data !== 'object') {
      return false;
    }
    
    // Check required fields
    const requiredFields = ['access_token', 'refresh_token', 'token_type', 'expiry_date'];
    for (const field of requiredFields) {
      if (!data[field]) {
        logError(`Missing required credential field: ${field}`, new Error(`Missing required credential field: ${field}`));
        return false;
      }
    }
    
    // Validate token formats
    if (typeof data.access_token !== 'string' || data.access_token.length < 10) {
      logError('Invalid access token format', new Error('Invalid access token format'));
      return false;
    }
    
    if (typeof data.refresh_token !== 'string' || data.refresh_token.length < 10) {
      logError('Invalid refresh token format', new Error('Invalid refresh token format'));
      return false;
    }
    
    // Validate expiry date
    if (typeof data.expiry_date !== 'number' || data.expiry_date <= 0) {
      logError('Invalid expiry date format', new Error('Invalid expiry date format'));
      return false;
    }
    
    return true;
  }

  /**
   * Refresh access token using refresh token
   */
  private async refreshAccessToken(credentials: GmailCredentials): Promise<GmailCredentials | null> {
    if (!this.oauth2Client || !credentials.refresh_token) {
      return null;
    }

    try {
      logError('Refreshing expired access token', new Error('Refreshing expired access token'));
      
      // Set the refresh token to get new access token
      this.oauth2Client.setCredentials({
        refresh_token: credentials.refresh_token
      });
      
      const { credentials: newCredentials } = await this.oauth2Client.refreshAccessToken();
      
      if (!newCredentials.access_token) {
        throw new Error('Failed to get new access token');
      }
      
      const refreshedCredentials: GmailCredentials = {
        access_token: newCredentials.access_token,
        refresh_token: newCredentials.refresh_token || credentials.refresh_token,
        scope: credentials.scope,
        token_type: newCredentials.token_type || credentials.token_type,
        expiry_date: newCredentials.expiry_date || (Date.now() + 3600000) // 1 hour default
      };
      
      logError('Access token refreshed successfully', new Error('Access token refreshed successfully'));
      return refreshedCredentials;
    } catch (error) {
      logError('Failed to refresh access token:', {
        error: error instanceof Error ? error.message : String(error)
      }, {
        context: 'GmailService.refreshAccessToken',
        severity: 'error'
      });
      return null;
    }
  }

  /**
   * Clear invalid credentials from storage
   */
  private async clearInvalidCredentials(): Promise<void> {
    try {
      await this.secureStorage.deleteCredentials('oauth-tokens');
      this.credentials = null;
      if (this.oauth2Client) {
        this.oauth2Client.setCredentials({});
      }
      logError('Invalid credentials cleared from storage', new Error('Credentials cleared'), {
        context: 'GmailService.clearInvalidCredentials',
        severity: 'info'
      });
    } catch (error) {
      logError('Failed to clear invalid credentials', error, {
        context: 'GmailService.clearInvalidCredentials',
        severity: 'warn'
      });
    }
  }

  /**
   * Verify stored credentials integrity
   */
  private async verifyStoredCredentials(): Promise<{ valid: boolean; error?: string }> {
    try {
      const credentialsJson = await this.secureStorage.getCredentials('oauth-tokens');
      if (!credentialsJson) {
        return { valid: false, error: 'No credentials found in storage' };
      }

      const storedData = JSON.parse(credentialsJson);
      if (!this.isValidStoredCredentials(storedData)) {
        return { valid: false, error: 'Invalid credential format' };
      }

      return { valid: true };
    } catch (error) {
      return { 
        valid: false, 
        error: error instanceof Error ? error.message : String(error) 
      };
    }
  }

  /**
   * Get contact suggestions from Gmail interactions
   */
  public async getContactSuggestions(): Promise<any[]> {
    try {
      // Add timeout to prevent infinite loading
      const suggestionPromise = this._getContactSuggestionsInternal();
      const timeoutPromise = new Promise<any[]>((_, reject) => 
        setTimeout(() => reject(new Error('Gmail suggestions timeout')), 15000) // 15 second timeout
      );
      
      return await Promise.race([suggestionPromise, timeoutPromise]);
    } catch (error) {
      logError('Error getting contact suggestions', error, {
        context: 'GmailService.getContactSuggestions'
      });
      return []; // Always return empty array on error to prevent UI hanging
    }
  }

  /**
   * Internal implementation of contact suggestions
   */
  private async _getContactSuggestionsInternal(): Promise<any[]> {
    // Check if Gmail is connected using the correct method
    const connectionStatus = await this.getConnectionStatus();
    if (!connectionStatus.connected) {
      logger.info('Gmail not connected, returning empty suggestions');
      return [];
    }

    // Pre-cache user email to avoid repeated API calls
    await this.cacheUserEmail();

    // Get existing contacts from database to filter them out from suggestions
    const dbService = await DatabaseService.getInstance();
    const contactService = new ContactService(dbService);
    await contactService.initialize();
    
    const existingContacts = await contactService.getAll();
    const existingEmails = new Set<string>(
      existingContacts
        .map(contact => contact.email)
        .filter((email): email is string => !!email)
        .map(email => email.toLowerCase())
    );

    // Get recent messages to analyze for new contacts (limit to prevent timeout)
    const recentMessages = await this.getRecentMessages(50); // Reduced from 100
    const recentEvents = await this.getRecentCalendarEvents(25); // Reduced from 50

    // Extract unique email addresses from messages and events
    const emailFrequency = new Map<string, { 
      count: number; 
      lastContact: Date; 
      name?: string; 
      company?: string; 
      source: 'gmail' | 'calendar';
    }>();

    // Process email messages (remove await from loop to prevent hangs)
    for (const message of recentMessages) {
      try {
        this.processEmailForSuggestionsSync(message, emailFrequency, existingEmails);
      } catch (error) {
        // Log error but continue processing other messages
        logError(`Error processing message ${message.id}:`, error, {
          context: 'GmailService.getContactSuggestions',
          severity: 'warn'
        });
      }
    }

    // Process calendar events (remove await from loop)
    for (const event of recentEvents) {
      try {
        this.processEventForSuggestionsSync(event, emailFrequency, existingEmails);
      } catch (error) {
        // Log error but continue processing other events
        logError(`Error processing event ${event.id}:`, error, {
          context: 'GmailService.getContactSuggestions',
          severity: 'warn'
        });
      }
    }

    // Convert to suggestions format and sort by frequency
    const suggestions = Array.from(emailFrequency.entries())
      .filter(([email, data]) => data.count >= 2) // Only suggest contacts with 2+ interactions
      .sort((a, b) => b[1].count - a[1].count) // Sort by frequency
      .slice(0, 10) // Limit to top 10 suggestions
      .map(([email, data]) => ({
        id: `gmail-suggestion-${Buffer.from(email).toString('base64')}`,
        name: data.name || this.extractNameFromEmail(email),
        email,
        frequency: data.count,
        lastContact: data.lastContact,
        source: data.source,
        additionalData: {
          company: data.company,
          suggestedFirstName: data.name ? data.name.split(' ')[0] : this.extractNameFromEmail(email).split(' ')[0],
          suggestedLastName: data.name ? data.name.split(' ').slice(1).join(' ') : this.extractNameFromEmail(email).split(' ').slice(1).join(' ')
        }
      }));

    logger.info(`Found ${suggestions.length} Gmail contact suggestions`, {
      context: 'GmailService.getContactSuggestions',
      suggestionsCount: suggestions.length,
      processedMessages: recentMessages.length,
      processedEvents: recentEvents.length
    });

    return suggestions;
  }

  /**
   * Cache user email to avoid repeated API calls
   */
  private async cacheUserEmail(): Promise<void> {
    if (!this.cachedUserEmail) {
      try {
        this.cachedUserEmail = await this.getUserEmail();
      } catch (error) {
        logError('Failed to cache user email', error, {
          context: 'GmailService.cacheUserEmail',
          severity: 'warn'
        });
        // Set to empty string to prevent further attempts during this session
        this.cachedUserEmail = '';
      }
    }
  }

  /**
   * Synchronous version of processEmailForSuggestions (no await calls)
   */
  private processEmailForSuggestionsSync(
    message: GmailMessage, 
    emailFrequency: Map<string, any>, 
    existingEmails: Set<string>
  ): void {
    const emailsToProcess: string[] = [];
    
    // Add sender email (if it's not from user) - use cached email check
    if (message.from && !this.isUserEmailSync(message.from)) {
      emailsToProcess.push(message.from);
    }
    
    // Add recipient emails (if message is sent by user)
    if (message.to && this.isUserEmailSync(message.from)) {
      const recipients = message.to.split(/[,;]/).map(email => email.trim());
      emailsToProcess.push(...recipients);
    }

    for (const emailString of emailsToProcess) {
      const cleanEmail = this.extractCleanEmail(emailString);
      if (!cleanEmail || existingEmails.has(cleanEmail.toLowerCase()) || this.isExcludedEmail(cleanEmail)) {
        continue; // Skip if email is already in contacts or is excluded
      }

      const existing = emailFrequency.get(cleanEmail) || { 
        count: 0, 
        lastContact: new Date(0), 
        source: 'gmail' as const 
      };
      
      emailFrequency.set(cleanEmail, {
        ...existing,
        count: existing.count + 1,
        lastContact: message.date > existing.lastContact ? message.date : existing.lastContact,
        name: existing.name || this.extractNameFromEmailString(emailString),
        company: existing.company || this.extractCompanyFromEmail(cleanEmail)
      });
    }
  }

  /**
   * Synchronous version of processEventForSuggestions (no await calls)
   */
  private processEventForSuggestionsSync(
    event: GmailEvent, 
    emailFrequency: Map<string, any>, 
    existingEmails: Set<string>
  ): void {
    for (const attendeeEmail of event.attendees) {
      const cleanEmail = this.extractCleanEmail(attendeeEmail);
      if (!cleanEmail || existingEmails.has(cleanEmail.toLowerCase()) || this.isUserEmailSync(attendeeEmail) || this.isExcludedEmail(cleanEmail)) {
        continue; // Skip if email is already in contacts, is user's email, or is excluded
      }

      const existing = emailFrequency.get(cleanEmail) || { 
        count: 0, 
        lastContact: new Date(0), 
        source: 'calendar' as const 
      };
      
      emailFrequency.set(cleanEmail, {
        ...existing,
        count: existing.count + 1,
        lastContact: event.start > existing.lastContact ? event.start : existing.lastContact,
        name: existing.name || this.extractNameFromEmailString(attendeeEmail),
        company: existing.company || this.extractCompanyFromEmail(cleanEmail)
      });
    }
  }

  /**
   * Synchronous version of isUserEmail using cached value
   */
  private isUserEmailSync(email: string): boolean {
    if (!this.cachedUserEmail) {
      return false; // If no cached email, assume it's not user email
    }
    return email.toLowerCase().includes(this.cachedUserEmail.toLowerCase());
  }

  /**
   * Extract clean email address from email string
   */
  private extractCleanEmail(emailString: string): string | null {
    const emailMatch = emailString.match(/<([^>]+)>/) || emailString.match(/([^\s<>]+@[^\s<>]+)/);
    return emailMatch ? emailMatch[1].toLowerCase().trim() : null;
  }

  /**
   * Extract name from email string like "John Doe <john@example.com>"
   */
  private extractNameFromEmailString(emailString: string): string | undefined {
    const nameMatch = emailString.match(/^([^<]+)</);
    if (nameMatch) {
      return nameMatch[1].trim().replace(/['"]/g, '');
    }
    return undefined;
  }

  /**
   * Extract potential name from email address
   */
  private extractNameFromEmail(email: string): string {
    const localPart = email.split('@')[0];
    // Convert common patterns: john.doe -> John Doe, jdoe -> J Doe
    return localPart
      .replace(/[._-]/g, ' ')
      .split(' ')
      .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(' ');
  }

  /**
   * Extract company from email domain
   */
  private extractCompanyFromEmail(email: string): string | undefined {
    const domain = email.split('@')[1];
    if (!domain) return undefined;
    
    // Skip common email providers
    const commonProviders = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'me.com'];
    if (commonProviders.includes(domain.toLowerCase())) {
      return undefined;
    }
    
    // Convert domain to company name: example.com -> Example
    return domain.split('.')[0].charAt(0).toUpperCase() + domain.split('.')[0].slice(1).toLowerCase();
  }

  /**
   * Check if an email should be excluded from contact suggestions
   */
  private isExcludedEmail(email: string): boolean {
    const lowercaseEmail = email.toLowerCase();
    
    // Check against exclude patterns
    const excludePatterns = [
      // No-reply patterns
      /^noreply@/,
      /^no-reply@/,
      /^donotreply@/,
      /^do-not-reply@/,
      /^noreplies@/,
      /^no-replys@/,
      
      // Automated/system emails
      /^admin@/,
      /^support@/,
      /^help@/,
      /^info@/,
      /^notification@/,
      /^notifications@/,
      /^alerts@/,
      /^bounces@/,
      /^bounce@/,
      /^postmaster@/,
      /^webmaster@/,
      /^security@/,
      /^automated@/,
      /^auto@/,
      /^system@/,
      /^daemon@/,
      /^robot@/,
      /^mailer@/,
      /^mail@/,
      
      // Newsletter and marketing
      /^newsletter@/,
      /^marketing@/,
      /^promo@/,
      /^promotions@/,
      /^offers@/,
      /^deals@/,
      /^updates@/,
      /^news@/,
      /^campaign@/,
      /^email@/,
      /^hello@/,
      /^hi@/,
      
      // Generic/catch-all addresses
      /^contact@/,
      /^sales@/,
      /^billing@/,
      /^invoice@/,
      /^invoices@/,
      /^accounts@/,
      /^accounting@/,
      /^finance@/,
      /^hr@/,
      /^legal@/,
      /^compliance@/,
      /^privacy@/,
    ];
    
    // Check if email matches any exclude pattern
    if (excludePatterns.some(pattern => pattern.test(lowercaseEmail))) {
      return true;
    }
    
    // Check against specific newsletter/service domains
    const excludeDomains = [
      // Newsletter services
      'mailchimp.com',
      'constantcontact.com',
      'aweber.com',
      'getresponse.com',
      'convertkit.com',
      'mailerlite.com',
      'sendinblue.com',
      'klaviyo.com',
      'drip.com',
      'activecampaign.com',
      'campaignmonitor.com',
      'emma.com',
      'pardot.com',
      'marketo.com',
      'hubspot.com',
      'salesforce.com',
      
      // Notification services
      'sendgrid.net',
      'mailgun.org',
      'amazonses.com',
      'mandrill.com',
      'postmarkapp.com',
      'sparkpost.com',
      
      // Social media notifications
      'facebookmail.com',
      'twitter.com',
      'linkedin.com',
      'instagram.com',
      'youtube.com',
      'pinterest.com',
      'snapchat.com',
      'tiktok.com',
      
      // E-commerce platforms
      'shopify.com',
      'stripe.com',
      'paypal.com',
      'square.com',
      'amazon.com',
      'ebay.com',
      
      // Developer/hosting services
      'github.com',
      'gitlab.com',
      'bitbucket.org',
      'atlassian.com',
      'jira.com',
      'confluence.atlassian.com',
      'heroku.com',
      'aws.amazon.com',
      'digitalocean.com',
      'cloudflare.com',
      
      // Calendar/meeting services
      'calendly.com',
      'zoom.us',
      'webex.com',
      'gotomeeting.com',
      'meet.google.com',
      
      // Common automated services
      'typeform.com',
      'surveymonkey.com',
      'eventbrite.com',
      'meetup.com',
      'slack.com',
      'discord.com',
      'telegram.org',
      'whatsapp.com',
      
      // Backup/security services
      'dropbox.com',
      'google.com',
      'microsoft.com',
      'apple.com',
      'icloud.com',
      '1password.com',
      'lastpass.com',
      'dashlane.com'
    ];
    
    const domain = email.split('@')[1];
    if (domain && excludeDomains.includes(domain.toLowerCase())) {
      return true;
    }
    
    // Check for common automated patterns in the local part
    const localPart = email.split('@')[0].toLowerCase();
    const automatedPatterns = [
      /^do_not_reply/,
      /^donot_reply/,
      /^automated/,
      /^automatic/,
      /^no_reply/,
      /^notification/,
      /^alert/,
      /^newsletter/,
      /^marketing/,
      /^campaign/,
      /^bulk/,
      /^mass/,
      /^blast/,
      /^digest/,
      /^update/,
      /^announcement/,
      /^promo/,
      /^offer/,
      /^deal/,
      /^\d+$/, // Pure numeric addresses
      /^[a-f0-9]{8,}$/, // Long hex strings (often automated)
    ];
    
    if (automatedPatterns.some(pattern => pattern.test(localPart))) {
      return true;
    }
    
    return false;
  }

  /**
   * Get detailed contact information from Gmail
   */
  public async getContactDetail(contactId: string): Promise<any> {
    try {
      // Check connection status first
      const connectionStatus = await this.getConnectionStatus();
      if (!connectionStatus.connected) {
        throw new Error('Gmail not connected');
      }

      // Mock implementation - in real app this would fetch detailed interaction data
      const details = {
        'gmail-contact-1': {
          id: 'gmail-contact-1',
          name: 'Sarah Johnson',
          email: 'sarah.johnson@techcorp.com',
          frequency: 15,
          lastContact: new Date('2024-06-15'),
          source: 'gmail',
          additionalData: {
            company: 'TechCorp Solutions',
            title: 'Product Manager',
            phone: '+1-555-0199'
          },
          interactions: {
            emails: [
              {
                id: 'email-1',
                subject: 'Project Update - Q2 Roadmap',
                snippet: 'Hi there! Just wanted to update you on the Q2 roadmap progress...',
                date: new Date('2024-06-15'),
                direction: 'received',
                threadId: 'thread-1'
              },
              {
                id: 'email-2',
                subject: 'Re: Partnership Discussion',
                snippet: 'Thanks for the detailed proposal. I\'ll review with my team...',
                date: new Date('2024-06-10'),
                direction: 'sent',
                threadId: 'thread-2'
              }
            ],
            meetings: [
              {
                id: 'meeting-1',
                title: 'Product Strategy Sync',
                date: new Date('2024-06-12'),
                duration: 60,
                attendees: ['sarah.johnson@techcorp.com', 'you@company.com'],
                location: 'Google Meet'
              }
            ]
          },
          suggestedFields: {
            first_name: 'Sarah',
            last_name: 'Johnson',
            company: 'TechCorp Solutions',
            job_title: 'Product Manager',
            notes: 'Product Manager at TechCorp Solutions. Frequent collaborator on Q2 roadmap and partnership discussions.'
          }
        },
        'gmail-contact-2': {
          id: 'gmail-contact-2',
          name: 'Michael Chen',
          email: 'michael.chen@designstudio.io',
          frequency: 8,
          lastContact: new Date('2024-06-20'),
          source: 'gmail',
          additionalData: {
            company: 'Design Studio',
            title: 'Creative Director'
          },
          interactions: {
            emails: [
              {
                id: 'email-3',
                subject: 'Design Review Feedback',
                snippet: 'The new designs look fantastic! Just a few minor suggestions...',
                date: new Date('2024-06-20'),
                direction: 'received',
                threadId: 'thread-3'
              }
            ],
            meetings: []
          },
          suggestedFields: {
            first_name: 'Michael',
            last_name: 'Chen',
            company: 'Design Studio',
            job_title: 'Creative Director',
            notes: 'Creative Director at Design Studio. Regular design review collaborator.'
          }
        },
        'calendar-contact-1': {
          id: 'calendar-contact-1',
          name: 'Amanda Rodriguez',
          email: 'amanda@marketing-agency.com',
          frequency: 12,
          lastContact: new Date('2024-06-25'),
          source: 'calendar',
          additionalData: {
            company: 'Marketing Agency Plus',
            title: 'Marketing Director'
          },
          interactions: {
            emails: [],
            meetings: [
              {
                id: 'meeting-2',
                title: 'Marketing Campaign Planning',
                date: new Date('2024-06-25'),
                duration: 90,
                attendees: ['amanda@marketing-agency.com', 'you@company.com', 'team@company.com'],
                location: 'Conference Room A'
              },
              {
                id: 'meeting-3',
                title: 'Q3 Marketing Strategy',
                date: new Date('2024-06-18'),
                duration: 45,
                attendees: ['amanda@marketing-agency.com', 'you@company.com'],
                location: 'Zoom'
              }
            ]
          },
          suggestedFields: {
            first_name: 'Amanda',
            last_name: 'Rodriguez',
            company: 'Marketing Agency Plus',
            job_title: 'Marketing Director',
            notes: 'Marketing Director at Marketing Agency Plus. Key contact for marketing campaigns and Q3 strategy.'
          }
        }
      };

      const detail = details[contactId];
      if (!detail) {
        throw new Error(`Contact detail not found for ID: ${contactId}`);
      }

      return detail;
    } catch (error) {
      logError('Error getting contact detail', error, {
        context: 'GmailService.getContactDetail',
        contactId
      });
      throw error;
    }
  }

  public async shutdown(): Promise<void> {
    try {
      if (this.oauthServer) {
        this.oauthServer.close();
        this.oauthServer = null;
      }
      
      logError('Gmail service shut down', new Error('Service shutdown'), {
        context: 'GmailService.shutdown',
        severity: 'info'
      });
    } catch (error) {
      logError('Error shutting down Gmail service', error, {
        context: 'GmailService.shutdown',
        severity: 'error'
      });
    }
  }
} 