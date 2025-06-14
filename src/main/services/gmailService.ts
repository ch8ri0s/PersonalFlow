import { google } from 'googleapis';
import { OAuth2Client } from 'google-auth-library';
import { shell } from 'electron';
import { logger } from '../../utils/logger';
import keytar from 'keytar';
import * as http from 'http';
import * as https from 'https';
import * as url from 'url';
import { ContactEmailMatcher, ContactInteraction, SyncResult } from '../../services/ContactEmailMatcher';
import DatabaseService from '../../services/DatabaseService';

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
  private emailMatcher: ContactEmailMatcher | null = null;

  constructor() {
    // Initialize the service immediately
    logger.info('Gmail service created - will attempt to load OAuth config asynchronously');
    
    // Try to load OAuth config in the background
    this.initializeOAuthConfig();
    
    // Initialize ContactEmailMatcher
    this.initializeEmailMatcher();
  }

  private async initializeEmailMatcher(): Promise<void> {
    try {
      const dbService = DatabaseService.getInstance();
      this.emailMatcher = new ContactEmailMatcher(dbService);
      await this.emailMatcher.initialize();
      logger.info('ContactEmailMatcher initialized for Gmail service');
    } catch (error) {
      logger.warn('Failed to initialize ContactEmailMatcher:', { 
        error: error instanceof Error ? error.message : String(error),
        message: 'Email contact matching will not be available'
      });
      this.emailMatcher = null;
    }
  }

  private async initializeOAuthConfig(): Promise<void> {
    try {
      const config = await this.loadOAuthConfig();
      
      logger.info('Initializing OAuth2 client', {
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
      // Try keytar first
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
            try {
              await keytar.deletePassword(this.KEYCHAIN_SERVICE, this.KEYCHAIN_ACCOUNT);
            } catch (deleteError) {
              logger.warn('Failed to delete invalid credentials', { 
                error: deleteError instanceof Error ? deleteError.message : String(deleteError) 
              });
            }
            this.credentials = null;
          }
        }
      } catch (keytarError) {
        logger.warn('Keytar access failed during credential loading', {
          keytarError: keytarError instanceof Error ? keytarError.message : String(keytarError)
        });
      }
    } catch (error) {
      logger.warn('No existing Gmail credentials found or failed to load:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }

  private async saveCredentials(credentials: GmailCredentials): Promise<void> {
    try {
      // Try keytar first
      try {
        await keytar.setPassword(
          this.KEYCHAIN_SERVICE,
          this.KEYCHAIN_ACCOUNT,
          JSON.stringify(credentials)
        );
        this.credentials = credentials;
        logger.info('Gmail credentials saved to keychain via keytar');
        return;
      } catch (keytarError) {
        logger.warn('Keytar failed, using fallback credential storage', {
          keytarError: keytarError instanceof Error ? keytarError.message : String(keytarError)
        });
      }
      
      // Fallback: store credentials in memory only for this session
      this.credentials = credentials;
      logger.info('Gmail credentials stored in memory (session only)');
      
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
        
        logger.info('OAuth callback received', {
          method: req.method,
          url: req.url,
          pathname: parsedUrl.pathname,
          query: parsedUrl.query,
          timestamp: new Date().toISOString()
        });
        
        if (parsedUrl.pathname === '/auth/google/callback') {
          const code = parsedUrl.query.code as string;
          const error = parsedUrl.query.error as string;
          
          logger.info('Processing OAuth callback', {
            hasCode: !!code,
            codeLength: code?.length,
            hasError: !!error,
            error: error,
            allQueryParams: parsedUrl.query
          });
          
          if (code) {
            // Handle successful authorization
            logger.info('Starting OAuth callback handling', {
              codeReceived: true,
              timestamp: new Date().toISOString(),
              serverUptime: Date.now()
            });
            
            this.handleOAuthCallback(code)
              .then(() => {
                logger.info('OAuth callback handled successfully');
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
                logger.error('OAuth callback handling failed', {
                  error: err.message,
                  errorCode: err.code || 'unknown',
                  timestamp: new Date().toISOString()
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
        logger.info('OAuth callback server started on http://localhost:8080');
        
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
        systemTime: Date.now(),
        redirectUri: this.REDIRECT_URI,
        clientIdPrefix: process.env.GOOGLE_CLIENT_ID?.substring(0, 20) + '...'
      });

      // Try native getToken() first with stable google-auth-library@10.1.0
      let tokens: any;
      try {
        logger.info('Attempting native OAuth token exchange with stable library');
        const result = await this.oauth2Client.getToken(code);
        tokens = result.tokens;
        logger.info('Native token exchange successful - stable library working correctly');
      } catch (nativeError) {
        logger.warn('Native token exchange failed, falling back to manual exchange', {
          error: nativeError instanceof Error ? nativeError.message : String(nativeError)
        });
        tokens = await this.manualTokenExchange(code);
      }
      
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
      // Try to revoke the token, but don't fail if it's already invalid
      if (this.oauth2Client && this.credentials?.access_token) {
        try {
          await this.oauth2Client.revokeToken(this.credentials.access_token);
          logger.info('OAuth token revoked successfully');
        } catch (revokeError) {
          logger.warn('Failed to revoke OAuth token (may already be invalid)', { 
            error: revokeError instanceof Error ? revokeError.message : String(revokeError) 
          });
          // Continue with disconnect even if revocation fails
        }
      }
      
      // Clear stored credentials with keytar fallback handling
      try {
        await keytar.deletePassword(this.KEYCHAIN_SERVICE, this.KEYCHAIN_ACCOUNT);
        logger.info('Credentials removed from keychain');
      } catch (keytarError) {
        logger.warn('Failed to delete credentials from keychain (may not exist)', { 
          error: keytarError instanceof Error ? keytarError.message : String(keytarError) 
        });
        // Continue with disconnect even if keytar fails
      }
      
      // Clear in-memory credentials
      this.credentials = null;
      
      // Reset OAuth client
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

  public async syncContactInteractions(): Promise<SyncResult> {
    await this.ensureConfigLoaded();
    
    if (!this.oauth2Client || !this.credentials) {
      throw new Error('Not authenticated with Gmail');
    }

    if (!this.emailMatcher) {
      throw new Error('ContactEmailMatcher not available - cannot sync interactions');
    }

    const result: SyncResult = {
      success: false,
      contactsUpdated: 0,
      interactionsCreated: 0,
      errors: []
    };

    try {
      logger.info('Starting Gmail contact interaction sync');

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
      
      logger.info('Gmail contact interaction sync completed successfully', {
        contactsUpdated: result.contactsUpdated,
        interactionsCreated: result.interactionsCreated,
        errors: result.errors.length
      });

      return result;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      result.errors.push(errorMessage);
      result.message = `Sync failed: ${errorMessage}`;
      
      logger.error('Gmail contact interaction sync failed:', { 
        error: errorMessage,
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
      logger.debug('Retrieved messages for sync:', { count: messages.length });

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
          logger.warn(errorMsg);
        }
      }

      result.contactsUpdated = processedContacts.size;
      result.success = true;
      
      logger.debug('Email interaction sync completed:', {
        messagesProcessed: messages.length,
        contactsUpdated: result.contactsUpdated,
        interactionsCreated: result.interactionsCreated
      });

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      result.errors.push(`Email sync failed: ${errorMessage}`);
      logger.error('Email interaction sync failed:', { error: errorMessage });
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
      logger.debug('Retrieved calendar events for sync:', { count: events.length });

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
          logger.warn(errorMsg);
        }
      }

      result.contactsUpdated = processedContacts.size;
      result.success = true;
      
      logger.debug('Calendar interaction sync completed:', {
        eventsProcessed: events.length,
        contactsUpdated: result.contactsUpdated,
        interactionsCreated: result.interactionsCreated
      });

    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      result.errors.push(`Calendar sync failed: ${errorMessage}`);
      logger.error('Calendar interaction sync failed:', { error: errorMessage });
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

      logger.info('Manual token exchange request', {
        url: 'https://oauth2.googleapis.com/token',
        clientIdPrefix: process.env.GOOGLE_CLIENT_ID?.substring(0, 20) + '...',
        redirectUri: this.REDIRECT_URI,
        codeLength: code.length,
        postDataLength: postData.length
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

        logger.info('Token exchange response started', {
          statusCode: res.statusCode,
          headers: res.headers
        });

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          try {
            const response = JSON.parse(data);
            
            if (res.statusCode === 200) {
              logger.info('Manual token exchange successful', {
                hasAccessToken: !!response.access_token,
                hasRefreshToken: !!response.refresh_token,
                expiresIn: response.expires_in,
                scope: response.scope
              });
              
              resolve({
                access_token: response.access_token,
                refresh_token: response.refresh_token,
                scope: response.scope,
                token_type: response.token_type || 'Bearer',
                expiry_date: Date.now() + (response.expires_in * 1000)
              });
            } else {
              logger.error('Manual token exchange failed', {
                statusCode: res.statusCode,
                error: response.error,
                errorDescription: response.error_description,
                responseBody: data
              });
              
              const error = new Error(response.error || 'Token exchange failed');
              (error as any).code = res.statusCode;
              reject(error);
            }
          } catch (parseError) {
            logger.error('Failed to parse token exchange response', {
              parseError: parseError instanceof Error ? parseError.message : String(parseError),
              responseBody: data,
              statusCode: res.statusCode
            });
            reject(new Error('Invalid response from Google OAuth'));
          }
        });
      });

      req.on('error', (error) => {
        logger.error('Token exchange request failed', {
          error: error.message,
          code: (error as any).code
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
      logger.warn('Failed to get user email for sync:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
      return null;
    }
  }

  public async shutdown(): Promise<void> {
    try {
      // Close any open HTTP servers
      if (this.oauthServer) {
        this.oauthServer.close();
        this.oauthServer = null;
      }
      
      // Shutdown email matcher
      if (this.emailMatcher) {
        await this.emailMatcher.shutdown();
        this.emailMatcher = null;
      }
      
      logger.info('Gmail service shut down');
    } catch (error) {
      logger.error('Error shutting down Gmail service:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
    }
  }
} 