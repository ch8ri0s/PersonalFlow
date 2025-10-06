/**
 * Secure Configuration Service for PersonalFlow CRM
 * Handles secure storage of sensitive configuration like OAuth credentials
 * Uses Electron's safeStorage API to encrypt sensitive data
 */

import { safeStorage } from 'electron';
import { logger } from '../../utils/logger';
import type { ServiceResult } from '../../types/services';
import { BaseService } from '../BaseService';
import type { DatabaseService } from '../../types/services';

export interface OAuthConfig {
  provider: string;
  client_id: string;
  client_secret: string;
  redirect_uri: string;
  scopes: string[];
}

export class SecureConfigService extends BaseService {
  private cache: Map<string, any> = new Map();

  constructor(db: DatabaseService) {
    super('SecureConfigService', db);
  }

  protected async initializeService(): Promise<void> {
    // SECURITY: Encryption is REQUIRED for PersonalFlow
    if (!safeStorage.isEncryptionAvailable()) {
      const error =
        'System encryption is not available. PersonalFlow requires encryption for storing sensitive data. Please ensure your system supports encryption.';
      logger.error(error);
      throw new Error(error);
    }
    logger.info('System encryption verified as available');
  }

  /**
   * Check if system encryption is available
   */
  isEncryptionAvailable(): boolean {
    return safeStorage.isEncryptionAvailable();
  }

  /**
   * Get OAuth configuration securely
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

      // Try to get from secure storage (database)
      const stmt = (this.db as any).db.prepare(`
        SELECT * FROM secure_config
        WHERE key = ? AND is_current = 1
      `);

      const row = stmt.get(`oauth_${provider}`) as any;

      if (row && row.encrypted_value) {
        // SECURITY: Always require encryption for decryption
        if (!safeStorage.isEncryptionAvailable()) {
          throw new Error(
            'Encryption not available - cannot decrypt stored credentials'
          );
        }

        const decrypted = safeStorage.decryptString(
          Buffer.from(row.encrypted_value)
        );
        const config = JSON.parse(decrypted) as OAuthConfig;
        this.cache.set(cacheKey, config);
        return { success: true, data: config };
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

      // Store in secure storage for future use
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
   * Store OAuth configuration securely
   */
  async storeOAuthConfig(
    provider: string,
    config: OAuthConfig
  ): Promise<ServiceResult<void>> {
    try {
      const key = `oauth_${provider}`;
      const value = JSON.stringify(config);

      // SECURITY: Always require encryption
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error(
          'Encryption not available - cannot store credentials securely'
        );
      }

      const encrypted = safeStorage.encryptString(value);

      // Create table if it doesn't exist
      (this.db as any).db.exec(`
        CREATE TABLE IF NOT EXISTS secure_config (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          key TEXT NOT NULL,
          encrypted_value BLOB NOT NULL,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
          is_current BOOLEAN DEFAULT 1
        )
      `);

      // Mark old config as not current
      const updateStmt = (this.db as any).db.prepare(`
        UPDATE secure_config
        SET is_current = 0, updated_at = CURRENT_TIMESTAMP
        WHERE key = ?
      `);
      updateStmt.run(key);

      // Insert new config
      const insertStmt = (this.db as any).db.prepare(`
        INSERT INTO secure_config (key, encrypted_value)
        VALUES (?, ?)
      `);
      insertStmt.run(key, encrypted);

      // Clear cache to force reload
      this.cache.delete(key);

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
          redirect_uri:
            process.env.GOOGLE_REDIRECT_URI ||
            'http://localhost:3003/auth/google/callback',
          scopes: [
            'https://www.googleapis.com/auth/gmail.readonly',
            'https://www.googleapis.com/auth/gmail.modify',
            'https://www.googleapis.com/auth/userinfo.email',
            'https://www.googleapis.com/auth/userinfo.profile',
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
          scopes: ['openid', 'profile', 'email'],
        };

      default:
        throw new Error(`Unknown OAuth provider: ${provider}`);
    }
  }

  /**
   * Get OAuth credential by key (for backward compatibility)
   */
  async getOAuthCredential(
    provider: string,
    key: 'client_id' | 'client_secret' | 'api_key' | 'endpoint' | 'host'
  ): Promise<string | null> {
    try {
      // Handle standard OAuth providers (google, linkedin)
      if (provider === 'google' || provider === 'linkedin') {
        return this.getStandardOAuthCredential(provider, key);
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
   * Get integration credentials (OAuth tokens) from secure storage
   * Used by InitializationManager to validate tokens
   */
  async getIntegrationCredentials(integrationId: string): Promise<{
    access_token?: string;
    refresh_token?: string;
    expires_at?: string;
    scope?: string;
  } | null> {
    try {
      // Check secure_config table for stored tokens
      const stmt = (this.db as any).db.prepare(`
        SELECT * FROM secure_config
        WHERE key = ? AND is_current = 1
      `);

      const row = stmt.get(`integration_tokens_${integrationId}`) as any;

      if (!row || !row.encrypted_value) {
        return null;
      }

      // SECURITY: Always require encryption for decryption
      if (!safeStorage.isEncryptionAvailable()) {
        throw new Error(
          'Encryption not available - cannot decrypt stored credentials'
        );
      }

      const decrypted = safeStorage.decryptString(
        Buffer.from(row.encrypted_value)
      );
      return JSON.parse(decrypted);
    } catch (error) {
      logger.error(
        `Failed to get integration credentials for ${integrationId}:`,
        error as Error
      );
      return null;
    }
  }

  /**
   * Clear all cached configurations
   */
  clearCache(): void {
    this.cache.clear();
  }

  /**
   * Delete OAuth configuration
   */
  async deleteOAuthConfig(provider: string): Promise<ServiceResult<void>> {
    try {
      const key = `oauth_${provider}`;

      const stmt = (this.db as any).db.prepare(`
        DELETE FROM secure_config WHERE key = ?
      `);
      stmt.run(key);

      this.cache.delete(key);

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
}
