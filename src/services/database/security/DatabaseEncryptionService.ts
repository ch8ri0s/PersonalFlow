// @ts-nocheck
/**
 * DatabaseEncryptionService - Encryption and Key Management
 * 
 * Handles encryption key generation, storage, and data encryption/decryption operations.
 * Follows the modular pattern used by Contact, Gmail, and KnowledgeGraph services.
 */

import crypto, { createCipheriv, createDecipheriv, randomBytes } from 'crypto';
import { existsSync } from 'fs';
import { logger } from '../../../utils/logger';
import { secureStorage } from '../../SecureStorageService';
import { DatabaseServiceBase, DatabaseEncryption, EncryptionKeyStatus } from '../types';

const ENCRYPTION_KEY_LENGTH = 32; // 256-bit key
const DB_KEY_ID = 'main-database-key'; // Identifier for the main database encryption key

export class DatabaseEncryptionService implements DatabaseEncryption, DatabaseServiceBase {
  private encryptionKey: Buffer | null = null;
  private initialized = false;
  private keyPath: string | null = null; // Legacy - kept for migration

  constructor(keyPath?: string) {
    this.keyPath = keyPath;
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.info('DatabaseEncryptionService already initialized');
      return;
    }

    try {
      await this._loadEncryptionKeyFromSecureStorage();
      this.initialized = true;
      logger.info('DatabaseEncryptionService initialized successfully');
    } catch (error: any) {
      logger.error('DatabaseEncryptionService initialization failed:', { error: error.message });
      throw error;
    }
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Encrypt data using AES-256-CBC
   */
  async encrypt(data: any): Promise<string> {
    this.ensureInitialized();
    
    try {
      const key = await this._loadEncryptionKey();
      const iv = Buffer.alloc(16, 0); // Use a fixed IV for simplicity in tests
      const cipher = createCipheriv('aes-256-cbc', key, iv);
      const encrypted = Buffer.concat([
        cipher.update(Buffer.from(JSON.stringify(data))),
        cipher.final()
      ]);
      
      logger.debug('Data encrypted successfully');
      return encrypted.toString('base64');
    } catch (error: any) {
      logger.error('Encryption failed:', { error: error.message });
      throw new Error(`Encryption failed: ${error.message}`);
    }
  }

  /**
   * Decrypt data using AES-256-CBC
   */
  async decrypt(encryptedData: string): Promise<any> {
    this.ensureInitialized();
    
    try {
      const key = await this._loadEncryptionKey();
      const iv = Buffer.alloc(16, 0); // Use a fixed IV for simplicity in tests
      const decipher = createDecipheriv('aes-256-cbc', key, iv);
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(encryptedData, 'base64')),
        decipher.final()
      ]);
      
      const result = JSON.parse(decrypted.toString());
      logger.debug('Data decrypted successfully');
      return result;
    } catch (error: any) {
      logger.error('Decryption failed:', { error: error.message });
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  /**
   * Setup encryption (initialize if not already done)
   */
  async setupEncryption(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
    logger.info('Encryption setup completed');
  }

  /**
   * Regenerate the encryption key
   */
  async regenerateEncryptionKey(): Promise<void> {
    this.ensureInitialized();
    
    try {
      // Delete existing key
      await secureStorage.deleteEncryptionKey(DB_KEY_ID);
      
      // Generate new key
      this.encryptionKey = await secureStorage.generateEncryptionKey(DB_KEY_ID);
      
      logger.info('Encryption key regenerated successfully');
    } catch (error: any) {
      logger.error('Failed to regenerate encryption key:', { error: error.message });
      throw new Error(`Failed to regenerate encryption key: ${error.message}`);
    }
  }

  /**
   * Get encryption key status
   */
  async getEncryptionKeyStatus(): Promise<EncryptionKeyStatus> {
    try {
      const hasSecureKey = !!(await secureStorage.getEncryptionKey(DB_KEY_ID));
      const hasLegacyKey = this.keyPath ? existsSync(this.keyPath) : false;
      
      if (hasSecureKey) {
        return {
          hasKey: true,
          source: 'secure-storage',
          keyId: DB_KEY_ID
        };
      } else if (hasLegacyKey) {
        return {
          hasKey: true,
          source: 'legacy-file'
        };
      } else {
        return {
          hasKey: false,
          source: 'generated'
        };
      }
    } catch (error: any) {
      logger.error('Failed to get encryption key status:', { error: error.message });
      return {
        hasKey: false,
        source: 'generated'
      };
    }
  }

  /**
   * Migrate legacy encryption key to secure storage
   */
  async migrateLegacyEncryptionKey(): Promise<boolean> {
    if (!this.keyPath || !existsSync(this.keyPath)) {
      logger.info('No legacy encryption key found to migrate');
      return false;
    }

    try {
      logger.info('Migrating legacy encryption key to secure storage...');
      const key = await secureStorage.migrateKeyToSecureStorage(DB_KEY_ID, this.keyPath);
      
      if (key) {
        this.encryptionKey = key;
        logger.info('Successfully migrated encryption key to secure storage');
        return true;
      } else {
        logger.warn('Failed to migrate legacy encryption key');
        return false;
      }
    } catch (error: any) {
      logger.error('Error migrating legacy encryption key:', { error: error.message });
      return false;
    }
  }

  // ──────────────────────
  // Private Methods
  // ──────────────────────

  private async _loadEncryptionKeyFromSecureStorage(): Promise<void> {
    try {
      // First, try to get the key from secure storage
      let key = await secureStorage.getEncryptionKey(DB_KEY_ID);
      
      if (!key) {
        // Check if there's a legacy key file to migrate
        if (this.keyPath && existsSync(this.keyPath)) {
          logger.info('Found legacy encryption key, migrating to secure storage...');
          key = await secureStorage.migrateKeyToSecureStorage(DB_KEY_ID, this.keyPath);
          if (key) {
            logger.info('Successfully migrated encryption key to secure storage');
          }
        }
      }
      
      if (!key) {
        // Generate a new key if none exists
        logger.info('No encryption key found, generating new key...');
        key = await secureStorage.generateEncryptionKey(DB_KEY_ID);
      }
      
      this.encryptionKey = key;
      logger.info('Encryption key loaded successfully from secure storage');
    } catch (error: any) {
      logger.error('Failed to load encryption key from secure storage:', { error: error.message });
      throw new Error(`Failed to load encryption key: ${error.message}`);
    }
  }

  /**
   * Legacy method - now redirects to secure storage
   * @deprecated Use _loadEncryptionKeyFromSecureStorage instead
   */
  private async _loadEncryptionKey(): Promise<Buffer> {
    if (this.encryptionKey) {
      return this.encryptionKey;
    }
    
    logger.warn('_loadEncryptionKey called without initialization, loading from secure storage');
    const key = await secureStorage.getEncryptionKey(DB_KEY_ID);
    if (!key) {
      return await secureStorage.generateEncryptionKey(DB_KEY_ID);
    }
    this.encryptionKey = key;
    return key;
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('DatabaseEncryptionService not initialized. Call initialize() first.');
    }
  }
} 