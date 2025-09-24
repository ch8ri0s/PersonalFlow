/**
 * OAuth Provider Interface
 * Standard interface for all OAuth providers in PersonalFlow CRM
 */

import { ServiceResult } from '../../../types/services';

/**
 * Common OAuth tokens structure
 */
export interface OAuthTokens {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  expiry_date?: number;
  scope?: string;
  id_token?: string; // For providers that support OpenID Connect
}

/**
 * OAuth connection status
 */
export interface OAuthConnectionStatus {
  isConnected: boolean;
  userEmail?: string;
  userName?: string;
  lastConnected?: Date;
  tokenExpiry?: Date;
  scopes?: string[];
  provider: string;
}

/**
 * OAuth configuration
 */
export interface OAuthConfig {
  clientId?: string;
  clientSecret?: string;
  redirectUri?: string;
  scopes?: string[];
  authorizationBaseUrl?: string;
  tokenUrl?: string;
}

/**
 * PKCE parameters for OAuth flow
 */
export interface PKCEParams {
  codeVerifier?: string;
  codeChallenge?: string;
  codeChallengeMethod?: 'S256' | 'plain';
}

/**
 * Standard interface for OAuth providers
 * All OAuth services should implement this interface
 */
export interface IOAuthProvider {
  /**
   * Get the provider name
   */
  readonly providerName: string;

  /**
   * Initialize the OAuth service
   */
  initialize(): Promise<ServiceResult<void> | void>;

  /**
   * Start the OAuth authentication flow
   * @param options - Optional parameters for the flow
   * @returns Authorization URL or success status
   */
  startOAuthFlow(options?: {
    usePKCE?: boolean;
    state?: string;
    additionalParams?: Record<string, string>;
  }): Promise<ServiceResult<string>>;

  /**
   * Handle OAuth callback from provider
   * @param code - Authorization code from provider
   * @param state - State parameter for CSRF protection
   * @returns Success status
   */
  handleOAuthCallback(code: string, state?: string): Promise<ServiceResult<void>>;

  /**
   * Get current connection status
   * @returns Connection status including user info
   */
  getConnectionStatus(): Promise<ServiceResult<OAuthConnectionStatus>>;

  /**
   * Disconnect from OAuth provider
   * @param options - Optional disconnect parameters
   * @returns Success status
   */
  disconnect(options?: {
    revokeTokens?: boolean;
    clearLocalData?: boolean;
  }): Promise<ServiceResult<void>>;

  /**
   * Get current access token
   * @returns Access token or null if not connected
   */
  getAccessToken(): Promise<string | null>;

  /**
   * Refresh the access token if supported
   * @returns Success status
   */
  refreshToken?(): Promise<ServiceResult<boolean>>;

  /**
   * Shutdown the service
   */
  shutdown(): Promise<void>;
}

/**
 * Extended interface for providers that support additional features
 */
export interface IOAuthProviderExtended extends IOAuthProvider {
  /**
   * Revoke tokens on the provider's server
   * @param token - Token to revoke
   * @returns Success status
   */
  revokeToken?(token: string): Promise<ServiceResult<void>>;

  /**
   * Get user info from provider
   * @returns User information
   */
  getUserInfo?(): Promise<ServiceResult<any>>;

  /**
   * Validate token with provider
   * @param token - Token to validate
   * @returns Validation result
   */
  validateToken?(token: string): Promise<ServiceResult<boolean>>;

  /**
   * Get available scopes from provider
   * @returns List of available scopes
   */
  getAvailableScopes?(): Promise<string[]>;
}

/**
 * Factory function type for creating OAuth providers
 */
export type OAuthProviderFactory = (config: OAuthConfig) => IOAuthProvider;

/**
 * Registry entry for OAuth providers
 */
export interface OAuthProviderRegistryEntry {
  name: string;
  factory: OAuthProviderFactory;
  defaultScopes?: string[];
  authorizationBaseUrl: string;
  tokenUrl: string;
  revokeUrl?: string;
  userInfoUrl?: string;
  supportsPKCE: boolean;
  supportsRefreshToken: boolean;
}