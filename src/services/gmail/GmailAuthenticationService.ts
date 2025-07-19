import { OAuth2Client } from 'google-auth-library';
import { google } from 'googleapis';
import { logger } from '../../utils/logger';
import { SecureStorage } from '../secureStorage';
import type { GmailAuthConfig, GmailTokens } from './types';

/**
 * GmailAuthenticationService - OAuth2 authentication and token management
 */
export class GmailAuthenticationService {
  private oauth2Client: OAuth2Client | null = null;
  private secureStorage: SecureStorage;
  private credentials: GmailTokens | null = null;
  private userEmail: string | null = null;
  private biometricService: any = null;

  private readonly scopes = [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/calendar.readonly'
  ];

  constructor() {
    this.secureStorage = new SecureStorage({
      service: 'PersonalFlow-Gmail'
    });
  }

  /**
   * Initialize OAuth2 client with environment variables
   */
  async initialize(): Promise<void> {
    try {
      this.initializeOAuth();
      await this.loadStoredCredentials();
      logger.info('Gmail authentication service initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize Gmail authentication service', { error });
      throw error;
    }
  }

  /**
   * Set up OAuth2 client configuration
   */
  private initializeOAuth(): void {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const redirectUri = process.env.GOOGLE_REDIRECT_URI || 'http://localhost:8080/auth/google/callback';

    if (!clientId || !clientSecret) {
      logger.warn('Gmail OAuth credentials not configured');
      return;
    }

    this.oauth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    
    // Set up token refresh callback
    this.oauth2Client.on('tokens', (tokens) => {
      if (tokens.refresh_token) {
        this.credentials = { ...this.credentials, ...tokens };
        this.storeCredentials(this.credentials);
      }
    });

    logger.info('OAuth2 client initialized', {
      clientId: clientId.substring(0, 10) + '...',
      redirectUri
    });
  }

  /**
   * Start OAuth flow and return authorization URL
   */
  async startOAuthFlow(): Promise<string> {
    if (!this.oauth2Client) {
      throw new Error('Gmail integration is not configured. Please check your environment variables.');
    }

    const authUrl = this.oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: this.scopes,
      redirect_uri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:8080/auth/google/callback',
      prompt: 'consent'
    });

    logger.info('Generated Gmail OAuth URL');
    return authUrl;
  }

  /**
   * Handle OAuth callback with authorization code
   */
  async handleOAuthCallback(code: string): Promise<void> {
    if (!this.oauth2Client) {
      throw new Error('OAuth client not initialized');
    }

    try {
      const { tokens } = await this.oauth2Client.getToken(code);
      this.oauth2Client.setCredentials(tokens);
      this.credentials = tokens;

      // Get user profile to store email
      await this.fetchUserProfile();

      // Store credentials securely
      await this.storeCredentials(tokens);

      logger.info('OAuth callback handled successfully', {
        userEmail: this.userEmail,
        hasRefreshToken: !!tokens.refresh_token
      });
    } catch (error) {
      logger.error('Failed to handle OAuth callback', { error, code });
      throw new Error('Failed to complete OAuth authorization');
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
    const isConnected = this.isConnected();
    
    const status: any = {
      isConnected,
      userEmail: this.userEmail || undefined
    };

    if (this.credentials) {
      if (this.credentials.expiry_date) {
        status.tokenExpiry = new Date(this.credentials.expiry_date);
      }
      
      // Try to get last connected date from stored metadata
      try {
        const storedData = await this.secureStorage.getItem('gmail-connection-info');
        if (storedData) {
          const connectionInfo = JSON.parse(storedData);
          if (connectionInfo.lastConnected) {
            status.lastConnected = new Date(connectionInfo.lastConnected);
          }
        }
      } catch (error) {
        // Ignore errors reading connection info
      }
    }

    return status;
  }

  /**
   * Check if currently connected and authenticated
   */
  isConnected(): boolean {
    return !!(this.oauth2Client && this.credentials && this.credentials.access_token);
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
      logger.warn('Cannot refresh token - missing OAuth client or refresh token');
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
    logger.info('Biometric service configured for Gmail authentication');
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
        emailAddress: this.userEmail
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
        userEmail: this.userEmail
      };

      // Store main credentials
      await this.secureStorage.setItem('gmail-credentials', JSON.stringify(credentialsToStore));
      
      // Store connection metadata
      const connectionInfo = {
        lastConnected: new Date().toISOString(),
        userEmail: this.userEmail
      };
      await this.secureStorage.setItem('gmail-connection-info', JSON.stringify(connectionInfo));

      // If biometric service is available, use it for additional security
      if (this.biometricService) {
        try {
          await this.biometricService.storeCredentials('gmail', credentialsToStore);
          logger.info('Credentials stored with biometric protection');
        } catch (error) {
          logger.warn('Failed to store credentials with biometric protection', { error });
          // Fall back to regular storage (already done above)
        }
      }

      logger.info('Gmail credentials stored securely');
    } catch (error) {
      logger.error('Failed to store Gmail credentials', { error });
      throw new Error('Failed to store authentication credentials');
    }
  }

  /**
   * Load stored credentials
   */
  private async loadStoredCredentials(): Promise<void> {
    try {
      // Try biometric storage first if available
      if (this.biometricService) {
        try {
          const biometricCreds = await this.biometricService.getCredentials('gmail');
          if (biometricCreds) {
            this.credentials = biometricCreds;
            this.userEmail = biometricCreds.userEmail || null;
            
            if (this.oauth2Client) {
              this.oauth2Client.setCredentials(this.credentials);
            }
            
            logger.info('Loaded credentials from biometric storage');
            return;
          }
        } catch (error) {
          logger.warn('Failed to load credentials from biometric storage', { error });
        }
      }

      // Fall back to regular secure storage
      const storedCredentials = await this.secureStorage.getItem('gmail-credentials');
      if (storedCredentials) {
        const credentials = JSON.parse(storedCredentials);
        this.credentials = credentials;
        this.userEmail = credentials.userEmail || null;
        
        if (this.oauth2Client) {
          this.oauth2Client.setCredentials(this.credentials);
        }
        
        logger.info('Loaded stored Gmail credentials', {
          userEmail: this.userEmail,
          hasRefreshToken: !!this.credentials?.refresh_token
        });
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
      redirectUri: process.env.GOOGLE_REDIRECT_URI || 'http://localhost:8080/auth/google/callback',
      scopes: this.scopes
    };
  }
}