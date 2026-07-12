// SPDX-License-Identifier: EUPL-1.2
/**
 * oauth-core — generic keychain-bound OAuth token store.
 *
 * Serialize on write, parse on read, delete on disconnect — all against a
 * single keychain service name passed at construction. `GmailOAuthTokenStore`
 * is now a thin subclass binding the `personalflow-gmail-oauth` service name,
 * so the Gmail token blob and any provider that reuses that grant (Google
 * Calendar) share one implementation.
 */

import { logger } from '../../utils/logger';
import type { SecureStorage } from '../core/types';
import type { OAuthTokens } from './types';

export class OAuthTokenStore {
  constructor(
    private readonly secureStorage: SecureStorage,
    /** Keychain service name under which this provider's tokens are stored. */
    private readonly serviceName: string
  ) {}

  /**
   * Store tokens in the system keychain (macOS Keychain, Windows Credential
   * Vault, etc.) — more secure than SQLite as it uses OS-level encryption.
   */
  async store(integration_id: string, tokens: OAuthTokens): Promise<void> {
    const tokenData = JSON.stringify(tokens);
    await this.secureStorage.setPassword(
      this.serviceName,
      integration_id,
      tokenData
    );
    logger.info('OAuth tokens stored securely in system keychain', {
      integration_id: integration_id.substring(0, 8) + '...',
      service: this.serviceName,
    });
  }

  async get(integration_id: string): Promise<OAuthTokens | null> {
    const tokenData = await this.secureStorage.getPassword(
      this.serviceName,
      integration_id
    );
    if (!tokenData) {
      logger.warn('No tokens in keychain for integration', {
        integration_id: integration_id.substring(0, 8) + '...',
        service: this.serviceName,
      });
      return null;
    }

    try {
      return JSON.parse(tokenData) as OAuthTokens;
    } catch (error) {
      logger.error('Failed to parse tokens from keychain:', error as Error);
      return null;
    }
  }

  async delete(integration_id: string): Promise<void> {
    await this.secureStorage.deletePassword(this.serviceName, integration_id);
    logger.info('OAuth tokens deleted from keychain', {
      integration_id: integration_id.substring(0, 8) + '...',
      service: this.serviceName,
    });
  }
}
