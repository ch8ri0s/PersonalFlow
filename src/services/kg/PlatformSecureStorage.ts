/**
 * Platform Secure Storage Service for PersonalFlow CRM
 * Uses platform-native secure storage (Keychain on macOS, Credential Manager on Windows)
 * via the keytar library for storing OAuth tokens and sensitive credentials.
 *
 * SECURITY BENEFITS vs Database Storage:
 * - Credentials never stored in filesystem (no database file theft risk)
 * - Operating system manages access control and encryption
 * - No risk of credentials in database backups
 * - Better integration with OS security features
 * - Per-user credential isolation at OS level
 */

import * as keytar from 'keytar';
import { logger } from '../../utils/logger.js';
import type { ServiceResult } from '../../types/services';

export interface OAuthConfig {
  provider: string;
  client_id: string;
  client_secret: string;
  redirect_uri: string;
  scopes: string[];
}

export interface IntegrationTokens {
  access_token?: string;
  refresh_token?: string;
  expires_at?: string;
  scope?: string;
}

export class PlatformSecureStorage {
  private readonly serviceName = 'PersonalFlow-CRM';
  private cache: Map<string, any> = new Map();

  constructor() {
    logger.info('PlatformSecureStorage initialized', {
      serviceName: this.serviceName,
      platform: process.platform,
    });
  }

  /**
   * Store OAuth configuration in platform keystore
   */
  async storeOAuthConfig(
    provider: string,
    config: OAuthConfig
  ): Promise<ServiceResult<void>> {
    try {
      const account = `oauth_${provider}`;
      const value = JSON.stringify(config);

      await keytar.setPassword(this.serviceName, account, value);

      // Clear cache to force reload
      this.cache.delete(account);

      logger.info('OAuth config stored in platform keystore', {
        provider,
        platform: process.platform,
      });

      return { success: true };
    } catch (error) {
      logger.error('Failed to store OAuth config in keystore', {
        provider,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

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
   * Get OAuth configuration from platform keystore
   */
  async getOAuthConfig(provider: string): Promise<ServiceResult<OAuthConfig>> {
    try {
      const account = `oauth_${provider}`;

      // Check cache first
      if (this.cache.has(account)) {
        logger.debug('OAuth config retrieved from cache', { provider });
        return { success: true, data: this.cache.get(account) };
      }

      const value = await keytar.getPassword(this.serviceName, account);

      if (!value) {
        return {
          success: false,
          error: `OAuth config not found for ${provider}`,
        };
      }

      const config = JSON.parse(value) as OAuthConfig;
      this.cache.set(account, config);

      logger.debug('OAuth config retrieved from keystore', {
        provider,
        platform: process.platform,
      });

      return { success: true, data: config };
    } catch (error) {
      logger.error('Failed to get OAuth config from keystore', {
        provider,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      return {
        success: false,
        error:
          error instanceof Error ? error.message : 'Failed to get OAuth config',
      };
    }
  }

  /**
   * Delete OAuth configuration from platform keystore
   */
  async deleteOAuthConfig(provider: string): Promise<ServiceResult<void>> {
    try {
      const account = `oauth_${provider}`;

      const deleted = await keytar.deletePassword(this.serviceName, account);

      if (!deleted) {
        logger.warn('OAuth config not found for deletion', { provider });
        return {
          success: false,
          error: `OAuth config not found for ${provider}`,
        };
      }

      this.cache.delete(account);

      logger.info('OAuth config deleted from keystore', {
        provider,
        platform: process.platform,
      });

      return { success: true };
    } catch (error) {
      logger.error('Failed to delete OAuth config from keystore', {
        provider,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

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
   * Store integration tokens (OAuth access/refresh tokens) in platform keystore
   */
  async storeIntegrationTokens(
    integrationId: string,
    tokens: IntegrationTokens
  ): Promise<ServiceResult<void>> {
    try {
      const account = `integration_tokens_${integrationId}`;
      const value = JSON.stringify(tokens);

      await keytar.setPassword(this.serviceName, account, value);

      // Clear cache to force reload
      this.cache.delete(account);

      logger.info('Integration tokens stored in keystore', {
        integrationId,
        platform: process.platform,
      });

      return { success: true };
    } catch (error) {
      logger.error('Failed to store integration tokens', {
        integrationId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to store integration tokens',
      };
    }
  }

  /**
   * Get integration tokens from platform keystore
   */
  async getIntegrationTokens(
    integrationId: string
  ): Promise<IntegrationTokens | null> {
    try {
      const account = `integration_tokens_${integrationId}`;

      // Check cache first
      if (this.cache.has(account)) {
        logger.debug('Integration tokens retrieved from cache', {
          integrationId,
        });
        return this.cache.get(account);
      }

      const value = await keytar.getPassword(this.serviceName, account);

      if (!value) {
        logger.debug('Integration tokens not found', { integrationId });
        return null;
      }

      const tokens = JSON.parse(value) as IntegrationTokens;
      this.cache.set(account, tokens);

      logger.debug('Integration tokens retrieved from keystore', {
        integrationId,
        platform: process.platform,
      });

      return tokens;
    } catch (error) {
      logger.error('Failed to get integration tokens', {
        integrationId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return null;
    }
  }

  /**
   * Delete integration tokens from platform keystore
   */
  async deleteIntegrationTokens(
    integrationId: string
  ): Promise<ServiceResult<void>> {
    try {
      const account = `integration_tokens_${integrationId}`;

      const deleted = await keytar.deletePassword(this.serviceName, account);

      if (!deleted) {
        logger.warn('Integration tokens not found for deletion', {
          integrationId,
        });
        return {
          success: false,
          error: `Integration tokens not found for ${integrationId}`,
        };
      }

      this.cache.delete(account);

      logger.info('Integration tokens deleted from keystore', {
        integrationId,
        platform: process.platform,
      });

      return { success: true };
    } catch (error) {
      logger.error('Failed to delete integration tokens', {
        integrationId,
        error: error instanceof Error ? error.message : 'Unknown error',
      });

      return {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : 'Failed to delete integration tokens',
      };
    }
  }

  /**
   * Get all stored credentials (for migration purposes)
   * Returns all account names for this service
   */
  async getAllCredentials(): Promise<string[]> {
    try {
      const credentials = await keytar.findCredentials(this.serviceName);
      return credentials.map((cred) => cred.account);
    } catch (error) {
      logger.error('Failed to list credentials', {
        error: error instanceof Error ? error.message : 'Unknown error',
      });
      return [];
    }
  }

  /**
   * Clear all cached configurations
   */
  clearCache(): void {
    this.cache.clear();
    logger.debug('PlatformSecureStorage cache cleared');
  }

  /**
   * Check if platform keystore is available
   * This is always true for keytar (it abstracts platform differences)
   */
  isAvailable(): boolean {
    return true;
  }
}
