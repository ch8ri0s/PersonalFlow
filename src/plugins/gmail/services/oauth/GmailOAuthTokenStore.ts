// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Gmail OAuth token store — keychain-bound serialization of OAuth tokens.
 *
 * Extracted from {@link GmailOAuthService} (god-file split). Owns the
 * `personalflow-gmail-oauth` keychain blob: serialize on write, parse on
 * read, delete on disconnect. Behavior is byte-identical with the prior
 * inline `storeTokens` / `getTokensFromKeychain` / keychain-delete logic —
 * same service name, same JSON round-trip, same logging.
 */

import { logger } from '../../../../utils/logger.js';
import type { SecureStorage } from '../../../core/types';
import type { OAuthTokens } from './gmailOAuthTypes';

/** Keychain service name under which Gmail OAuth tokens are stored. */
export const GMAIL_OAUTH_KEYCHAIN_SERVICE = 'personalflow-gmail-oauth';

export class GmailOAuthTokenStore {
  constructor(private readonly secureStorage: SecureStorage) {}

  /**
   * Store tokens in the system keychain (macOS Keychain, Windows Credential
   * Vault, etc.) — more secure than SQLite as it uses OS-level encryption.
   */
  async store(integration_id: string, tokens: OAuthTokens): Promise<void> {
    const account = integration_id;
    const tokenData = JSON.stringify(tokens);

    await this.secureStorage.setPassword(
      GMAIL_OAUTH_KEYCHAIN_SERVICE,
      account,
      tokenData
    );
    logger.info('OAuth tokens stored securely in system keychain', {
      integration_id: integration_id.substring(0, 8) + '...',
    });
  }

  async get(integration_id: string): Promise<OAuthTokens | null> {
    const account = integration_id;

    const tokenData = await this.secureStorage.getPassword(
      GMAIL_OAUTH_KEYCHAIN_SERVICE,
      account
    );
    if (!tokenData) {
      logger.warn('No tokens in keychain for integration', {
        integration_id: integration_id.substring(0, 8) + '...',
        service: GMAIL_OAUTH_KEYCHAIN_SERVICE,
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
    const account = integration_id;
    await this.secureStorage.deletePassword(
      GMAIL_OAUTH_KEYCHAIN_SERVICE,
      account
    );
    logger.info('OAuth tokens deleted from keychain', {
      integration_id: integration_id.substring(0, 8) + '...',
    });
  }
}
