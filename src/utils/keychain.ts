/**
 * Keychain Service - Platform-native secure credential storage
 *
 * SECURITY IMPROVEMENT: Migrated from safeStorage+filesystem to platform keystore
 * - Uses keytar for native OS credential storage (Keychain, Credential Manager)
 * - Credentials never stored in filesystem
 * - OS manages access control and encryption
 * - No credentials in app data directory or backups
 *
 * Used by: GmailService, InitializationManager
 */

import * as keytar from 'keytar';
import { logger } from './logger.js';

interface Keychain {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(
    service: string,
    account: string,
    password: string
  ): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

class KeychainService implements Keychain {
  /**
   * Get password from platform keystore
   * @param service - Service name (e.g., 'PersonalFlow-Gmail')
   * @param account - Account identifier (e.g., user email or token type)
   * @returns Password or null if not found
   */
  async getPassword(service: string, account: string): Promise<string | null> {
    try {
      const password = await keytar.getPassword(service, account);

      if (!password) {
        logger.debug('Credential not found in keystore', {
          service,
          account: account.substring(0, 3) + '***',
        });
        return null;
      }

      logger.debug('Credential retrieved from keystore', {
        service,
        account: account.substring(0, 3) + '***',
        platform: process.platform,
      });

      return password;
    } catch (error) {
      logger.error('Error getting password from keychain:', {
        error: error instanceof Error ? error.message : String(error),
        service,
        account: account.substring(0, 3) + '***',
      });
      return null;
    }
  }

  /**
   * Store password in platform keystore
   * @param service - Service name (e.g., 'PersonalFlow-Gmail')
   * @param account - Account identifier (e.g., user email or token type)
   * @param password - Password/token to store
   */
  async setPassword(
    service: string,
    account: string,
    password: string
  ): Promise<void> {
    try {
      await keytar.setPassword(service, account, password);

      logger.info('Password saved to platform keystore', {
        service,
        account: account.substring(0, 3) + '***',
        platform: process.platform,
      });
    } catch (error) {
      logger.error('Error setting password in keychain:', {
        error: error instanceof Error ? error.message : String(error),
        service,
        account: account.substring(0, 3) + '***',
      });
      throw new Error('Failed to save password to keychain');
    }
  }

  /**
   * Delete password from platform keystore
   * @param service - Service name
   * @param account - Account identifier
   * @returns true if password existed and was deleted, false otherwise
   */
  async deletePassword(service: string, account: string): Promise<boolean> {
    try {
      const deleted = await keytar.deletePassword(service, account);

      if (deleted) {
        logger.info('Password deleted from keychain', {
          service,
          account: account.substring(0, 3) + '***',
          platform: process.platform,
        });
      } else {
        logger.debug('Password not found for deletion', {
          service,
          account: account.substring(0, 3) + '***',
        });
      }

      return deleted;
    } catch (error) {
      logger.error('Error deleting password from keychain:', {
        error: error instanceof Error ? error.message : String(error),
        service,
        account: account.substring(0, 3) + '***',
      });
      return false;
    }
  }
}

// Singleton instance
const keychain = new KeychainService();

export default keychain;
