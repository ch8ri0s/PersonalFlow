import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { shell } from 'electron';
import { logger } from '../../utils/logger';
import * as keytar from 'keytar';
import * as http from 'http';
import * as url from 'url';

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
  private readonly KEYCHAIN_SERVICE = 'PersonalFlow-Gmail';
  private readonly KEYCHAIN_ACCOUNT = 'oauth-tokens';
  private readonly REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:8080/auth/google/callback';
  private oauthServer: http.Server | null = null;
  private configLoaded = false;

  constructor() {
    // Initialize the service immediately
    logger.info('Gmail service created - will attempt to load OAuth config asynchronously');
    
    // Try to load OAuth config in the background
    this.initializeOAuthConfig();
  }

  private async initializeOAuthConfig(): Promise<void> {
    try {
      const config = await this.loadOAuthConfig();
      this.oauth2Client = new google.auth.OAuth2(
        config.client_id,
        config.client_secret,
        this.REDIRECT_URI
      );
      
      this.gmail = google.gmail({ version: 'v1', auth: this.oauth2Client });
      this.calendar = google.calendar({ version: 'v3', auth: this.oauth2Client });
      
      // Load any existing credentials
      this.loadCredentials().catch((error) => {
        logger.warn('Failed to load existing credentials:', { error: error instanceof Error ? error.message : String(error) });
      });
      
      logger.info('Gmail service OAuth configuration loaded successfully');
      this.configLoaded = true;
    } catch (error) {
      logger.warn('Gmail OAuth configuration not found or invalid:', { 
        error: error instanceof Error ? error.message : String(error),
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

      logger.info('Loaded OAuth config from environment variables');
      return config;
    } catch (error) {
      logger.error('Failed to load OAuth config from environment variables:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
      throw error;
    }
  }

  private async loadCredentials(): Promise<void> {
    try {
      const credentialsJson = await keytar.getPassword(this.KEYCHAIN_SERVICE, this.KEYCHAIN_ACCOUNT);
      if (credentialsJson && this.oauth2Client) {
        try {
          this.credentials = JSON.parse(credentialsJson);
          if (this.credentials) {
            this.oauth2Client.setCredentials(this.credentials);
            logger.info('Gmail credentials loaded from keychain');
          }
        } catch (parseError) {
          logger.warn('Failed to parse stored Gmail credentials:', { 
            error: parseError instanceof Error ? parseError.message : String(parseError) 
          });
          // Clear invalid credentials
          await keytar.deletePassword(this.KEYCHAIN_SERVICE, this.KEYCHAIN_ACCOUNT);
          this.credentials = null;
        }
      }
    } catch (error) {
      logger.warn('No existing Gmail credentials found or failed to load:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }

  private async saveCredentials(credentials: GmailCredentials): Promise<void> {
    try {
      await keytar.setPassword(
        this.KEYCHAIN_SERVICE,
        this.KEYCHAIN_ACCOUNT,
        JSON.stringify(credentials)
      );
      this.credentials = credentials;
      logger.info('Gmail credentials saved to keychain');
    } catch (error) {
      logger.error('Failed to save credentials:', { error: error instanceof Error ? error.message : String(error) });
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

    logger.info('Generated OAuth URL', {
      redirectUri: this.REDIRECT_URI,
      scopes: ['gmail.readonly', 'calendar.readonly'],
      accessType: 'offline',
      timestamp: new Date().toISOString()
    });

    return new Promise((resolve, reject) => {
      // Create HTTP server to handle OAuth callback
      this.oauthServer = http.createServer((req, res) => {
        const parsedUrl = url.parse(req.url || '', true);
        
        if (parsedUrl.pathname === '/auth/google/callback') {
          const code = parsedUrl.query.code as string;
          const error = parsedUrl.query.error as string;
          
          if (code) {
            // Handle successful authorization
            this.handleOAuthCallback(code)
              .then(() => {
                res.writeHead(200, { 'Content-Type': 'text/html' });
                res.end(`
                  <html>
                    <body>
                      <h1>Authorization Successful!</h1>
                      <p>You can close this window.</p>
                    </body>
                  </html>
                `);
                this.oauthServer?.close();
                resolve('OAuth authorization successful');
              })
              .catch((err) => {
                res.writeHead(500, { 'Content-Type': 'text/html' });
                res.end(`
                  <html>
                    <body>
                      <h1>Authorization Failed</h1>
                      <p>Error: ${err.message}</p>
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
      this.oauthServer.listen(8080, '127.0.0.1', () => {
        logger.info('OAuth callback server started on http://127.0.0.1:8080');
        
        // Open the authorization URL in the default browser
        shell.openExternal(authUrl).catch((error) => {
          logger.error('Failed to open browser:', { error: error instanceof Error ? error.message : String(error) });
          this.oauthServer?.close();
          reject(new Error('Failed to open browser for authorization'));
        });
      });

      this.oauthServer.on('error', (error) => {
        logger.error('OAuth server error:', { error: error instanceof Error ? error.message : String(error) });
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
      logger.info('Starting OAuth token exchange', { 
        codePrefix: code.substring(0, 20) + '...', 
        timestamp: new Date().toISOString(),
        systemTime: Date.now()
      });

      const { tokens } = await this.oauth2Client.getToken(code);
      
      logger.info('OAuth token exchange successful', { 
        hasAccessToken: !!tokens.access_token,
        hasRefreshToken: !!tokens.refresh_token,
        expiryDate: tokens.expiry_date,
        scopes: tokens.scope
      });

      const credentials: GmailCredentials = {
        access_token: tokens.access_token!,
        refresh_token: tokens.refresh_token!,
        scope: tokens.scope!,
        token_type: tokens.token_type!,
        expiry_date: tokens.expiry_date!
      };

      // Set credentials in OAuth client
      this.oauth2Client.setCredentials(tokens);
      
      // Save credentials securely
      await this.saveCredentials(credentials);
      this.credentials = credentials;
      
      logger.info('Gmail OAuth credentials saved successfully');
    } catch (error) {
      logger.error('OAuth token exchange failed', { 
        error: error instanceof Error ? error.message : String(error),
        errorCode: error instanceof Error && 'code' in error ? (error as any).code : 'unknown',
        timestamp: new Date().toISOString(),
        systemTime: Date.now(),
        suggestion: error instanceof Error && error.message.includes('invalid_grant') 
          ? 'This is often caused by system clock drift. Try: sudo sntp -sS time.apple.com'
          : 'Check Google Cloud Console configuration'
      });
      throw error;
    }
  }

  public async getConnectionStatus(): Promise<{ connected: boolean; email?: string }> {
    await this.ensureConfigLoaded();
    
    if (!this.oauth2Client) {
      logger.warn('Gmail OAuth client not initialized - service not properly configured');
      return { connected: false };
    }
    
    if (!this.credentials) {
      return { connected: false };
    }

    try {
      // Check if token is still valid by making a simple API call
      const response = await this.gmail.users.getProfile({ userId: 'me' });
      return { 
        connected: true, 
        email: response.data.emailAddress 
      };
    } catch (error) {
      logger.warn('Gmail connection check failed:', { error: error instanceof Error ? error.message : String(error) });
      return { connected: false };
    }
  }

  public async disconnect(): Promise<void> {
    await this.ensureConfigLoaded();
    
    try {
      // Revoke the token
      if (this.oauth2Client && this.credentials?.access_token) {
        await this.oauth2Client.revokeToken(this.credentials.access_token);
      }
      
      // Clear stored credentials
      await keytar.deletePassword(this.KEYCHAIN_SERVICE, this.KEYCHAIN_ACCOUNT);
      this.credentials = null;
      
      if (this.oauth2Client) {
        this.oauth2Client.setCredentials({});
      }
      
      logger.info('Gmail disconnected successfully');
    } catch (error) {
      logger.error('Error disconnecting Gmail:', { error: error instanceof Error ? error.message : String(error) });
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
          logger.warn(`Failed to get details for message ${message.id}:`, { error: error instanceof Error ? error.message : String(error) });
        }
      }

      return detailedMessages;
    } catch (error) {
      logger.error('Error fetching Gmail messages:', { error: error instanceof Error ? error.message : String(error) });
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
      logger.error('Error fetching calendar events:', { error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  }

  public async syncContactInteractions(): Promise<void> {
    await this.ensureConfigLoaded();
    
    if (!this.oauth2Client || !this.credentials) {
      throw new Error('Not authenticated with Gmail');
    }

    // This would implement syncing email/calendar interactions with contacts
    // For now, just log that it's not implemented
    logger.info('Contact interaction syncing not yet implemented');
  }

  public async shutdown(): Promise<void> {
    try {
      // Close any open HTTP servers
      if (this.oauthServer) {
        this.oauthServer.close();
        this.oauthServer = null;
      }
      
      logger.info('Gmail service shut down');
    } catch (error) {
      logger.error('Error shutting down Gmail service:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }
} 