// SPDX-License-Identifier: EUPL-1.2
/**
 * Secure Configuration Service for PersonalFlow CRM
 * Handles secure storage of sensitive configuration like OAuth credentials
 * Uses platform-native keystore (Keychain on macOS, Credential Manager on Windows)
 * via PlatformSecureStorage for true secure storage
 *
 * SECURITY IMPROVEMENT: Migrated from database + safeStorage encryption to platform keystore
 * - OAuth tokens stored in OS keystore, not database
 * - No risk of credentials in database backups
 * - Better OS-level access control
 */

import { logger } from '../../utils/logger.js';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import { BaseService } from '../BaseService.js';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { PlatformSecureStorage } from './PlatformSecureStorage.js';
import type { OAuthConfig } from './PlatformSecureStorage.js';

// Re-export OAuthConfig for backward compatibility
export type { OAuthConfig };

/**
 * Canonical LinkedIn *identity* OAuth scopes — "Sign In with LinkedIn using
 * OpenID Connect". This array is the SINGLE definition for the LinkedIn
 * identity flow; `LinkedInService.getOAuthConfig()` reads it back through
 * `getOAuthCredential('linkedin', 'scopes')` rather than declaring a second
 * array of its own.
 *
 * The legacy set (`r_liteprofile`, `r_emailaddress`, `w_member_social`) is
 * deprecated by LinkedIn and must NOT be reintroduced here.
 *
 * NOTE: the DMA connector (`r_dma_portability_3rd_party`) is a deliberately
 * separate OAuth identity and does NOT source its scopes from here — see
 * `src/plugins/linkedin/dma/LinkedInDmaService.ts`.
 */
export const LINKEDIN_OIDC_SCOPES: readonly string[] = [
  'openid',
  'profile',
  'email',
];

export class SecureConfigService extends BaseService {
  private readonly cache: Map<string, any> = new Map();
  private readonly platformStorage: PlatformSecureStorage;

  constructor(db: IDatabaseAccess) {
    super('SecureConfigService', db as any);
    this.platformStorage = new PlatformSecureStorage();
  }

  protected async initializeService(): Promise<void> {
    // SECURITY: Platform keystore is always available via safeStorage
    if (!this.platformStorage.isAvailable()) {
      const error =
        'Platform secure storage is not available. PersonalFLOW requires secure storage for sensitive data.';
      logger.error(error);
      throw new Error(error);
    }
    logger.info('Platform secure storage verified as available');
  }

  /**
   * Check if platform secure storage is available
   */
  isEncryptionAvailable(): boolean {
    return this.platformStorage.isAvailable();
  }

  /**
   * Get OAuth configuration securely from platform keystore
   * Falls back to environment variables if not in secure storage
   */
  async getOAuthConfig(
    provider: 'google' | 'linkedin'
  ): Promise<ServiceResult<OAuthConfig>> {
    try {
      const cacheKey = `oauth_${provider}`;

      // Check cache first
      if (this.cache.has(cacheKey)) {
        return { success: true, data: this.cache.get(cacheKey) };
      }

      // Try to get from platform keystore
      const keystoreResult =
        await this.platformStorage.getOAuthConfig(provider);

      if (keystoreResult.success && keystoreResult.data) {
        this.cache.set(cacheKey, keystoreResult.data);
        return keystoreResult;
      }

      // Fall back to environment variables (but NO hardcoded values)
      const config = this.getOAuthFromEnv(provider);

      if (!config.client_id || !config.client_secret) {
        throw new Error(
          `OAuth credentials not configured for ${provider}. Please set environment variables.`
        );
      }

      // Cache the config
      this.cache.set(cacheKey, config);

      // Store in platform keystore for future use
      await this.storeOAuthConfig(provider, config);

      return { success: true, data: config };
    } catch (error) {
      logger.error(
        `Failed to get OAuth config for ${provider}:`,
        error as Error
      );
      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get OAuth config',
      };
    }
  }

  /**
   * Store OAuth configuration securely in platform keystore
   */
  async storeOAuthConfig(
    provider: string,
    config: OAuthConfig
  ): Promise<ServiceResult<void>> {
    try {
      // Store in platform keystore
      const result = await this.platformStorage.storeOAuthConfig(
        provider,
        config
      );

      if (!result.success) {
        throw new Error(result.error || 'Failed to store OAuth config');
      }

      // Clear cache to force reload
      this.cache.delete(`oauth_${provider}`);

      return { success: true };
    } catch (error) {
      logger.error(
        `Failed to store OAuth config for ${provider}:`,
        error as Error
      );
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to store OAuth config',
      };
    }
  }

  /**
   * Get OAuth config from environment variables
   * NO HARDCODED FALLBACKS - security first!
   */
  private getOAuthFromEnv(provider: 'google' | 'linkedin'): OAuthConfig {
    switch (provider) {
      case 'google':
        return {
          provider: 'google',
          client_id: process.env.GOOGLE_CLIENT_ID || '',
          client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
          redirect_uri: process.env.GOOGLE_REDIRECT_URI || '', // Dynamic loopback URI set at runtime (RFC 8252)
          // Hand-duplicated from GMAIL_OAUTH_SCOPES in
          // `src/plugins/gmail/services/oauth/gmailOAuthHelpers.ts` (see there
          // for why each scope is required). Change both together.
          scopes: [
            'https://www.googleapis.com/auth/gmail.metadata',
            'https://www.googleapis.com/auth/contacts.readonly',
            'https://www.googleapis.com/auth/calendar.events.readonly',
            'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
            'https://www.googleapis.com/auth/userinfo.email',
          ],
        };

      case 'linkedin':
        return {
          provider: 'linkedin',
          client_id: process.env.LINKEDIN_CLIENT_ID || '',
          client_secret: process.env.LINKEDIN_CLIENT_SECRET || '',
          redirect_uri:
            process.env.LINKEDIN_REDIRECT_URI ||
            'http://localhost:3003/auth/linkedin/callback',
          scopes: [...LINKEDIN_OIDC_SCOPES],
        };

      default:
        throw new Error(`Unknown OAuth provider: ${provider}`);
    }
  }

  /**
   * Get OAuth credential by key (for backward compatibility)
   *
   * `'scopes'` is not a secret — it is a protocol constant — but it is served
   * through the same accessor because that is the only surface plugins get
   * (`PluginContext.secureConfig`). Returned comma-separated, matching the
   * array-join convention of `getStandardOAuthCredential`.
   */
  async getOAuthCredential(
    provider: string,
    key:
      | 'client_id'
      | 'client_secret'
      | 'api_key'
      | 'endpoint'
      | 'host'
      | 'scopes'
      | 'tenant'
  ): Promise<string | null> {
    try {
      // Handle standard OAuth providers (google, linkedin)
      if (provider === 'google' || provider === 'linkedin') {
        // Scopes are resolved from the canonical env-backed definition rather
        // than the keystore: a keystore entry written by an older build can
        // hold a stale scope set (e.g. LinkedIn's deprecated pre-OIDC scopes),
        // and serving that would silently resurrect a broken authorization
        // request. They are also not secret, so no keystore round-trip is
        // warranted — and unlike client_id/client_secret they must resolve
        // even when credentials are not configured yet.
        if (key === 'scopes') {
          return this.getOAuthFromEnv(provider).scopes.join(',');
        }
        return this.getStandardOAuthCredential(provider, key);
      }

      // Microsoft identity platform (Outlook/Graph calendar). Public desktop
      // client — client_id from env; no client_secret (PKCE). Absent env =>
      // null, so the Calendar plugin simply does not register the Microsoft
      // connector (no inert capability).
      if (provider === 'microsoft') {
        return this.getMicrosoftCredential(key);
      }

      // Handle special service providers (opik, posthog)
      return this.getServiceProviderCredential(provider, key);
    } catch (error) {
      logger.error(
        `Failed to get OAuth credential ${key} for ${provider}:`,
        error as Error
      );
      return null;
    }
  }

  /**
   * Get credential from standard OAuth providers (google, linkedin)
   */
  private async getStandardOAuthCredential(
    provider: 'google' | 'linkedin',
    key: string
  ): Promise<string | null> {
    const config = await this.getOAuthConfig(provider);
    if (!config.success || !config.data) {
      return null;
    }

    const value = config.data[key as keyof OAuthConfig];
    return Array.isArray(value) ? value.join(',') : value || null;
  }

  /**
   * Get credential from service providers (opik, posthog)
   */
  private getServiceProviderCredential(
    provider: string,
    key: string
  ): string | null {
    if (provider === 'opik') {
      return this.getOpikCredential(key);
    }

    if (provider === 'posthog') {
      return this.getPostHogCredential(key);
    }

    return null;
  }

  /**
   * Get Opik service credential from environment
   */
  private getOpikCredential(key: string): string | null {
    if (key === 'api_key') {
      return process.env.OPIK_API_KEY || null;
    }
    if (key === 'endpoint') {
      return process.env.OPIK_ENDPOINT || null;
    }
    return null;
  }

  /**
   * Get Microsoft identity-platform OAuth credential from environment.
   * Public desktop clients use PKCE with no client_secret, so only
   * `client_id` is expected; a missing env var returns null. `tenant` is the
   * identity-platform tenant segment (`common` when unset — the Outlook plugin
   * applies that default and validates the value).
   */
  private getMicrosoftCredential(key: string): string | null {
    if (key === 'client_id') {
      return process.env.MICROSOFT_CLIENT_ID || null;
    }
    if (key === 'tenant') {
      return process.env.MICROSOFT_TENANT || null;
    }
    if (key === 'client_secret') {
      return process.env.MICROSOFT_CLIENT_SECRET || null;
    }
    return null;
  }

  /**
   * Get PostHog service credential from environment
   */
  private getPostHogCredential(key: string): string | null {
    if (key === 'api_key') {
      return process.env.POSTHOG_API_KEY || null;
    }
    if (key === 'host') {
      return process.env.POSTHOG_HOST || null;
    }
    return null;
  }

  /**
   * Get integration credentials (OAuth tokens) from platform keystore
   * Used by InitializationManager to validate tokens
   */
  async getIntegrationCredentials(integrationId: string): Promise<{
    access_token?: string;
    refresh_token?: string;
    expires_at?: string;
    scope?: string;
  } | null> {
    try {
      // Get from platform keystore
      return await this.platformStorage.getIntegrationTokens(integrationId);
    } catch (error) {
      logger.error(
        `Failed to get integration credentials for ${integrationId}:`,
        error as Error
      );
      return null;
    }
  }

  /**
   * Store integration credentials (OAuth tokens) in platform keystore
   */
  async storeIntegrationCredentials(
    integrationId: string,
    tokens: {
      access_token?: string;
      refresh_token?: string;
      expires_at?: string;
      scope?: string;
    }
  ): Promise<ServiceResult<void>> {
    try {
      return await this.platformStorage.storeIntegrationTokens(
        integrationId,
        tokens
      );
    } catch (error) {
      logger.error(
        `Failed to store integration credentials for ${integrationId}:`,
        error as Error
      );
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to store integration credentials',
      };
    }
  }

  /**
   * Clear all cached configurations
   */
  clearCache(): void {
    this.cache.clear();
    this.platformStorage.clearCache();
  }

  /**
   * Delete OAuth configuration from platform keystore
   */
  async deleteOAuthConfig(provider: string): Promise<ServiceResult<void>> {
    try {
      const result = await this.platformStorage.deleteOAuthConfig(provider);

      if (!result.success) {
        throw new Error(result.error || 'Failed to delete OAuth config');
      }

      this.cache.delete(`oauth_${provider}`);

      return { success: true };
    } catch (error) {
      logger.error(
        `Failed to delete OAuth config for ${provider}:`,
        error as Error
      );
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to delete OAuth config',
      };
    }
  }

  /**
   * Delete integration credentials from platform keystore
   */
  async deleteIntegrationCredentials(
    integrationId: string
  ): Promise<ServiceResult<void>> {
    try {
      return await this.platformStorage.deleteIntegrationTokens(integrationId);
    } catch (error) {
      logger.error(
        `Failed to delete integration credentials for ${integrationId}:`,
        error as Error
      );
      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to delete integration credentials',
      };
    }
  }
}
