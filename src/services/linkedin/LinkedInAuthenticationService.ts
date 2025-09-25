/**
 * LinkedIn Authentication Service
 *
 * Manages LinkedIn OAuth 2.0 authentication flow using browser-based login,
 * following the same pattern as GmailAuthenticationService.
 */

import { shell, net } from 'electron';
import { logger } from '../../utils/logger';
import { BaseService } from '../BaseService';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import { LinkedInCredentialManager } from './credentials/LinkedInCredentialManager';
import { OAuthCallbackServer } from '../oauth/shared/OAuthCallbackServer';
import { OAuthSecurityValidator } from '../oauth/shared/OAuthSecurityValidator';
import { pkceManager } from '../oauth/shared/OAuthPKCEManager';

// Helper to make HTTP requests using Electron's net module
async function makeRequest(url: string, options: {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ ok: boolean; status: number; json: () => Promise<any>; text: () => Promise<string> }> {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const port = urlObj.port ? parseInt(urlObj.port) : (urlObj.protocol === 'https:' ? 443 : 80);
    const request = net.request({
      method: options.method || 'GET',
      protocol: urlObj.protocol as 'http:' | 'https:',
      hostname: urlObj.hostname,
      port: port,
      path: urlObj.pathname + urlObj.search,
      headers: options.headers || {}
    });

    let responseData = '';

    request.on('response', (response) => {
      response.on('data', (chunk) => {
        responseData += chunk;
      });

      response.on('end', () => {
        resolve({
          ok: response.statusCode >= 200 && response.statusCode < 300,
          status: response.statusCode,
          json: async () => JSON.parse(responseData),
          text: async () => responseData
        });
      });
    });

    request.on('error', reject);

    if (options.body) {
      request.write(options.body);
    }

    request.end();
  });
}

export interface LinkedInAuthConfig {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
}

export interface LinkedInTokens {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  expiry_date?: number;
}

export interface LinkedInConnectionStatus {
  isConnected: boolean;
  userEmail?: string;
  userName?: string;
  lastConnected?: Date;
  tokenExpiry?: Date;
}

/**
 * Service for handling LinkedIn OAuth 2.0 authentication
 */
export class LinkedInAuthenticationService extends BaseService {
  private clientId: string | null = null;
  private clientSecret: string | null = null;
  private redirectUri: string;
  private credentialManager: LinkedInCredentialManager;
  private callbackServer: OAuthCallbackServer;
  private securityValidator: OAuthSecurityValidator;
  private currentTokens: LinkedInTokens | null = null;

  // LinkedIn OAuth 2.0 endpoints
  private readonly authorizationBaseUrl = 'https://www.linkedin.com/oauth/v2/authorization';
  private readonly tokenUrl = 'https://www.linkedin.com/oauth/v2/accessToken';

  // Minimal scopes for profile and email access
  private readonly scopes = [
    'r_liteprofile',    // Basic profile information
    'r_emailaddress',   // Email address
    'w_member_social'   // Optional: for sharing capabilities
  ];

  constructor() {
    super('LinkedInAuthenticationService');
    this.redirectUri = process.env.LINKEDIN_REDIRECT_URI || 'http://localhost:8080/auth/linkedin/callback';
    this.credentialManager = new LinkedInCredentialManager();
    this.securityValidator = new OAuthSecurityValidator();
    this.callbackServer = new OAuthCallbackServer(this.securityValidator);
  }

  /**
   * Initialize the service
   */
  protected async initializeService(): Promise<void> {
    try {
      // Load OAuth credentials from environment
      this.clientId = process.env.LINKEDIN_CLIENT_ID || null;
      this.clientSecret = process.env.LINKEDIN_CLIENT_SECRET || null;

      if (!this.clientId || !this.clientSecret) {
        logger.warn('LinkedIn OAuth credentials not configured', {
          hasClientId: !!this.clientId,
          hasClientSecret: !!this.clientSecret
        });
        logger.info('LinkedIn service will operate in limited mode without authentication');
        return;
      }

      // Validate redirect URI
      if (!this.securityValidator.validateRedirectUri(this.redirectUri)) {
        logger.error('Invalid LinkedIn redirect URI', { redirectUri: this.redirectUri });
        throw new Error(`Invalid redirect URI: ${this.redirectUri}`);
      }

      // Load stored credentials if available
      await this.credentialManager.loadStoredCredentials();
      const credentials = this.credentialManager.getCredentials();

      if (credentials) {
        this.currentTokens = credentials;
        logger.info('LinkedIn authentication service initialized with stored credentials');
      } else {
        logger.info('LinkedIn authentication service initialized without credentials');
      }
    } catch (error) {
      logger.error('Failed to initialize LinkedIn authentication service', { error });
      // Don't throw - allow service to run in degraded mode
    }
  }

  /**
   * Start OAuth flow and open authorization URL in browser
   */
  async startOAuthFlow(): Promise<ServiceResult<string>> {
    try {
      if (!this.clientId || !this.clientSecret) {
        return ServiceResultBuilder.error(
          'LinkedIn integration is not configured. Please check your environment variables.'
        );
      }

      // Start callback server to handle OAuth response
      await this.callbackServer.start(this.handleOAuthCallback.bind(this));

      // Generate state for CSRF protection
      const state = this.securityValidator.generateOAuthState();

      // Generate PKCE challenge for enhanced security
      const pkceChallenge = pkceManager.generatePKCEChallenge();
      const pkceParams = pkceManager.getAuthorizationParams(pkceChallenge);

      // Store PKCE verifier with state for later retrieval
      pkceManager.storePendingVerifier(state, pkceChallenge.verifier);

      // Build authorization URL with PKCE parameters
      const params = new URLSearchParams({
        response_type: 'code',
        client_id: this.clientId,
        redirect_uri: this.redirectUri,
        state: state,
        scope: this.scopes.join(' '),
        ...pkceParams // Add PKCE parameters
      });

      const authUrl = `${this.authorizationBaseUrl}?${params.toString()}`;

      // Open in default browser
      try {
        await shell.openExternal(authUrl);
        logger.info('LinkedIn OAuth URL opened in browser');
        return ServiceResultBuilder.success(authUrl);
      } catch (error) {
        logger.error('Failed to open LinkedIn OAuth URL', { error });
        return ServiceResultBuilder.error('Failed to open authorization page in browser');
      }
    } catch (error) {
      logger.error('Failed to start LinkedIn OAuth flow', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to start LinkedIn OAuth flow');
    }
  }

  /**
   * Handle OAuth callback with authorization code
   */
  async handleOAuthCallback(code: string, state?: string): Promise<void> {
    logger.info('Handling LinkedIn OAuth callback');

    try {
      // Exchange authorization code for access token (with PKCE if state provided)
      const tokens = await this.exchangeCodeForToken(code, state);

      // Store tokens securely
      this.currentTokens = tokens;

      // Fetch user profile for identification
      const profile = await this.fetchUserProfile(tokens.access_token);

      // Store credentials with user info
      await this.credentialManager.storeLinkedInCredentials(tokens, profile.email, profile.name);

      logger.info('LinkedIn OAuth callback handled successfully', {
        userEmail: profile.email,
        userName: profile.name
      });
    } catch (error) {
      logger.error('Failed to handle LinkedIn OAuth callback', { error });
      throw error;
    }
  }

  /**
   * Exchange authorization code for access token
   */
  private async exchangeCodeForToken(code: string, state?: string): Promise<LinkedInTokens> {
    const params = new URLSearchParams({
      grant_type: 'authorization_code',
      code: code,
      redirect_uri: this.redirectUri,
      client_id: this.clientId!,
      client_secret: this.clientSecret!
    });

    // Add PKCE verifier if state is provided
    if (state) {
      const pkceParams = pkceManager.getTokenExchangeParams(state);
      if (pkceParams) {
        Object.entries(pkceParams).forEach(([key, value]) => {
          params.append(key, value);
        });
        logger.info('Added PKCE verifier to token exchange');
      }
    }

    const response = await makeRequest(this.tokenUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params.toString()
    });

    if (!response.ok) {
      const error = await response.text();
      throw new Error(`Failed to exchange code for token: ${error}`);
    }

    const data = await response.json();

    // Calculate expiry date
    const tokens: LinkedInTokens = {
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_in: data.expires_in,
      expiry_date: Date.now() + (data.expires_in * 1000)
    };

    return tokens;
  }

  /**
   * Fetch user profile using access token
   */
  private async fetchUserProfile(accessToken: string): Promise<{ email: string; name: string }> {
    // Fetch basic profile
    const profileResponse = await makeRequest('https://api.linkedin.com/v2/me', {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'X-Restli-Protocol-Version': '2.0.0'
      }
    });

    if (!profileResponse.ok) {
      throw new Error('Failed to fetch LinkedIn profile');
    }

    const profile = await profileResponse.json();

    // Fetch email address
    const emailResponse = await makeRequest('https://api.linkedin.com/v2/emailAddress?q=members&projection=(elements*(handle~))', {
      headers: {
        'Authorization': `Bearer ${accessToken}`,
        'X-Restli-Protocol-Version': '2.0.0'
      }
    });

    if (!emailResponse.ok) {
      throw new Error('Failed to fetch LinkedIn email');
    }

    const emailData = await emailResponse.json();

    return {
      email: emailData.elements?.[0]?.['handle~']?.emailAddress || '',
      name: `${profile.localizedFirstName} ${profile.localizedLastName}`
    };
  }

  /**
   * Get current connection status
   */
  async getConnectionStatus(): Promise<ServiceResult<LinkedInConnectionStatus>> {
    try {
      const status = await this.credentialManager.getLinkedInConnectionStatus();

      // Check if token is expired
      if (status.isConnected && this.currentTokens?.expiry_date) {
        const isExpired = Date.now() >= this.currentTokens.expiry_date;
        if (isExpired) {
          logger.warn('LinkedIn token has expired');
          status.isConnected = false;
        }
      }

      return ServiceResultBuilder.success(status);
    } catch (error) {
      logger.error('Failed to get LinkedIn connection status', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to get connection status');
    }
  }

  /**
   * Disconnect LinkedIn and clear credentials
   */
  async disconnect(): Promise<ServiceResult<void>> {
    try {
      await this.credentialManager.clearLinkedInCredentials();
      this.currentTokens = null;
      logger.info('LinkedIn disconnected successfully');
      return ServiceResultBuilder.success(undefined);
    } catch (error) {
      logger.error('Failed to disconnect LinkedIn', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to disconnect LinkedIn');
    }
  }

  /**
   * Get current access token if available
   */
  getAccessToken(): string | null {
    if (!this.currentTokens) {
      return null;
    }

    // Check if token is expired
    if (this.currentTokens.expiry_date && Date.now() >= this.currentTokens.expiry_date) {
      logger.warn('LinkedIn token has expired');
      return null;
    }

    return this.currentTokens.access_token;
  }

  /**
   * Refresh access token if needed
   */
  async refreshTokenIfNeeded(): Promise<ServiceResult<boolean>> {
    try {
      if (!this.currentTokens) {
        return ServiceResultBuilder.success(false);
      }

      // Check if token needs refresh (expires in less than 5 minutes)
      if (this.currentTokens.expiry_date && (this.currentTokens.expiry_date - Date.now()) > 300000) {
        return ServiceResultBuilder.success(true); // Token still valid
      }

      // LinkedIn doesn't provide refresh tokens by default
      // User needs to re-authenticate
      logger.warn('LinkedIn token expired and refresh not available - re-authentication required');
      return ServiceResultBuilder.success(false);
    } catch (error) {
      logger.error('Failed to refresh token', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to refresh token');
    }
  }

  /**
   * Shutdown the service
   */
  async shutdown(): Promise<void> {
    await this.callbackServer.stop();
    logger.info('LinkedIn authentication service shut down');
  }
}