// SPDX-License-Identifier: EUPL-1.2
/**
 * Keychain Service - Platform-native secure credential storage using Electron safeStorage
 *
 * SECURITY ARCHITECTURE:
 * - Uses Electron's native safeStorage API (macOS Keychain, Windows DPAPI, Linux Secret Service)
 * - Encrypted credentials stored in app data directory (userData/credentials.enc)
 * - Encryption keys managed by OS (macOS Keychain Access, Windows Credential Manager, etc.)
 * - Works in development mode without code signing or entitlements
 * - No native module compilation issues (built into Electron)
 *
 * ADVANTAGES OVER KEYTAR:
 * - ✅ No entitlements configuration needed
 * - ✅ Works in development and production
 * - ✅ Built into Electron (no external dependencies)
 * - ✅ Automatic OS-level encryption
 * - ✅ No native module rebuild issues
 *
 * Used by: GmailService, InitializationManager
 */

import { safeStorage, app } from 'electron';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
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

/**
 * Encrypted credential storage structure
 * Each credential is stored with its encrypted data and metadata
 */
interface CredentialStore {
  [key: string]: {
    data: string; // Base64-encoded credential (store itself is encrypted via safeStorage)
    created_at: string;
    updated_at: string;
  };
}

class KeychainService implements Keychain {
  private readonly storePath: string;
  private storeCache: CredentialStore | null = null;
  /** Serialize all write operations to prevent concurrent read-modify-write races */
  private writeLock: Promise<void> = Promise.resolve();

  constructor() {
    // Store encrypted credentials in app userData directory
    const userDataPath = app.getPath('userData');
    this.storePath = path.join(userDataPath, 'credentials.enc');

    // Don't log safeStorage availability here: the singleton below is built at
    // module import, before app.whenReady(), when isEncryptionAvailable() is
    // always false on macOS. Availability is checked after ready by
    // InitializationManager.verifyKeychainAccess() and on every store access.
    logger.info('KeychainService initialized', { storePath: this.storePath });
  }
  /**
   * Load and decrypt the credential store from disk.
   *
   * Throws when the store cannot be read (encryption unavailable, decrypt or
   * parse failure). Writers call this directly: saving after a failed load
   * would replace every stored credential with the one being written.
   */
  private async readStore(): Promise<CredentialStore> {
    // Return cached store if available
    if (this.storeCache) {
      return this.storeCache;
    }

    // Check if safeStorage is available
    if (!safeStorage.isEncryptionAvailable()) {
      logger.warn('safeStorage encryption not available', {
        platform: process.platform,
        backend: safeStorage.getSelectedStorageBackend?.() || 'unknown',
      });
      throw new Error(
        'Encryption not available. This may occur before app.whenReady() is called.'
      );
    }

    const fileExists = await fs
      .access(this.storePath)
      .then(() => true)
      .catch(() => false);

    if (!fileExists) {
      // Initialize empty store
      this.storeCache = {};
      return this.storeCache;
    }

    const encryptedData = await fs.readFile(this.storePath, 'utf-8');
    const decrypted = safeStorage.decryptString(
      Buffer.from(encryptedData, 'base64')
    );
    const store: CredentialStore = JSON.parse(decrypted);
    this.storeCache = store;

    return store;
  }

  /**
   * Load the credential store for a read. A failed load reads as an empty
   * store, but is not cached, so a later call retries (encryption becomes
   * available once the app is ready).
   */
  private async loadStore(): Promise<CredentialStore> {
    try {
      return await this.readStore();
    } catch (error) {
      logger.error('Error loading credential store:', {
        error: error instanceof Error ? error.message : String(error),
      });
      return {};
    }
  }

  /**
   * Encrypt and save credential store to disk
   */
  private async saveStore(store: CredentialStore): Promise<void> {
    try {
      const plaintext = JSON.stringify(store);
      const encrypted = safeStorage.encryptString(plaintext);
      await fs.writeFile(this.storePath, encrypted.toString('base64'), 'utf-8');
      this.storeCache = store;

      logger.debug('Credential store saved successfully', {
        entries: Object.keys(store).length,
      });
    } catch (error) {
      logger.error('Error saving credential store:', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw new Error('Failed to save credentials');
    }
  }

  /**
   * Serialize async operations to prevent concurrent read-modify-write races
   */
  private async withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.writeLock;
    let releaseLock: () => void;
    this.writeLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    await prev;
    try {
      return await fn();
    } finally {
      releaseLock!();
    }
  }

  /**
   * Generate store key from service and account
   */
  private getStoreKey(service: string, account: string): string {
    return `${service}:${account}`;
  }

  /**
   * Get password from encrypted credential store
   * @param service - Service name (e.g., 'personalflow-gmail-oauth')
   * @param account - Account identifier (e.g., integration ID or user email)
   * @returns Password or null if not found
   */
  async getPassword(service: string, account: string): Promise<string | null> {
    try {
      const store = await this.loadStore();
      const key = this.getStoreKey(service, account);
      const credential = store[key];

      if (!credential) {
        logger.debug('Credential not found in store', {
          service,
          account: '[REDACTED]',
        });
        return null;
      }

      const decrypted = Buffer.from(credential.data, 'base64').toString(
        'utf-8'
      );

      logger.debug('Credential retrieved from store', {
        service,
        account: account.substring(0, 3) + '***',
        platform: process.platform,
      });

      return decrypted;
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
   * Store password in encrypted credential store
   * @param service - Service name (e.g., 'personalflow-gmail-oauth')
   * @param account - Account identifier (e.g., integration ID or user email)
   * @param password - Password/token to store
   */
  async setPassword(
    service: string,
    account: string,
    password: string
  ): Promise<void> {
    return this.withWriteLock(async () => {
      try {
        // Invalidate cache to force fresh read inside lock
        this.storeCache = null;
        const store = await this.readStore();
        const key = this.getStoreKey(service, account);
        const now = new Date().toISOString();

        // Store credential with base64 encoding (safeStorage encrypts the entire store file)
        store[key] = {
          data: Buffer.from(password, 'utf-8').toString('base64'),
          created_at: store[key]?.created_at || now,
          updated_at: now,
        };

        await this.saveStore(store);

        logger.info('Password saved to encrypted store', {
          service,
          account: '[REDACTED]',
          platform: process.platform,
          backend: safeStorage.getSelectedStorageBackend?.() || 'unknown',
        });
      } catch (error) {
        logger.error('Error setting password in keychain:', {
          error: error instanceof Error ? error.message : String(error),
          service,
          account: '[REDACTED]',
        });
        throw new Error('Failed to save password to keychain');
      }
    });
  }

  /**
   * Delete password from encrypted credential store
   * @param service - Service name
   * @param account - Account identifier
   * @returns true if password existed and was deleted, false otherwise
   */
  async deletePassword(service: string, account: string): Promise<boolean> {
    return this.withWriteLock(async () => {
      try {
        // Invalidate cache to force fresh read inside lock
        this.storeCache = null;
        const store = await this.readStore();
        const key = this.getStoreKey(service, account);

        if (!store[key]) {
          logger.debug('Password not found for deletion', {
            service,
            account: '[REDACTED]',
          });
          return false;
        }

        delete store[key];
        await this.saveStore(store);

        logger.info('Password deleted from encrypted store', {
          service,
          account: '[REDACTED]',
          platform: process.platform,
        });

        return true;
      } catch (error) {
        logger.error('Error deleting password from keychain:', {
          error: error instanceof Error ? error.message : String(error),
          service,
          account: '[REDACTED]',
        });
        return false;
      }
    });
  }
}

// Singleton instance
const keychain = new KeychainService();

export default keychain;
