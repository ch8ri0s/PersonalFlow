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
import { secureStorage } from '../../security/SecureStorageService';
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
   * Encrypt data using AES-256-GCM with random IV and authentication tag
   */
  async encrypt(data: any): Promise<string> {
    this.ensureInitialized();
    
    try {
      const key = await this._loadEncryptionKey();
      const iv = randomBytes(16); // Generate random 128-bit IV
      const cipher = createCipheriv('aes-256-gcm', key, iv);
      
      const jsonData = JSON.stringify(data);
      const encrypted = Buffer.concat([
        cipher.update(Buffer.from(jsonData, 'utf8')),
        cipher.final()
      ]);
      
      const authTag = cipher.getAuthTag(); // Get the 128-bit authentication tag
      
      // Combine IV + authTag + encrypted data
      const combined = Buffer.concat([iv, authTag, encrypted]);
      
      logger.debug('Data encrypted successfully with AES-256-GCM');
      return combined.toString('base64');
    } catch (error: any) {
      logger.error('Encryption failed:', { error: error.message });
      throw new Error(`Encryption failed: ${error.message}`);
    }
  }

  /**
   * Decrypt data using AES-256-GCM with IV and authentication tag verification
   */
  async decrypt(encryptedData: string): Promise<any> {
    this.ensureInitialized();
    
    try {
      const key = await this._loadEncryptionKey();
      const combined = Buffer.from(encryptedData, 'base64');
      
      // Extract IV (first 16 bytes), authTag (next 16 bytes), and encrypted data
      const iv = combined.slice(0, 16);
      const authTag = combined.slice(16, 32);
      const encrypted = combined.slice(32);
      
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(authTag); // Set the authentication tag for verification
      
      const decrypted = Buffer.concat([
        decipher.update(encrypted),
        decipher.final()
      ]);
      
      const result = JSON.parse(decrypted.toString('utf8'));
      logger.debug('Data decrypted successfully with AES-256-GCM');
      return result;
    } catch (error: any) {
      // Handle legacy AES-256-CBC encrypted data for backward compatibility
      if (error.message.includes('Unsupported state') || error.message.includes('bad decrypt')) {
        logger.warn('Attempting legacy AES-256-CBC decryption for backward compatibility');
        return this.decryptLegacy(encryptedData);
      }
      logger.error('Decryption failed:', { error: error.message });
      throw new Error(`Decryption failed: ${error.message}`);
    }
  }

  /**
   * Legacy decryption method for backward compatibility with AES-256-CBC
   * @deprecated Will be removed in future versions
   */
  private async decryptLegacy(encryptedData: string): Promise<any> {
    try {
      const key = await this._loadEncryptionKey();
      const iv = Buffer.alloc(16, 0); // Legacy fixed IV
      const decipher = createDecipheriv('aes-256-cbc', key, iv);
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(encryptedData, 'base64')),
        decipher.final()
      ]);
      
      const result = JSON.parse(decrypted.toString());
      logger.info('Successfully decrypted legacy AES-256-CBC data - consider re-encrypting with AES-256-GCM');
      return result;
    } catch (error: any) {
      logger.error('Legacy decryption also failed:', { error: error.message });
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
      const generateResult = await secureStorage.generateEncryptionKey(DB_KEY_ID);
      if (generateResult.success && generateResult.data) {
        this.encryptionKey = generateResult.data;
        logger.info('Encryption key regenerated successfully');
      } else {
        throw new Error(`Failed to generate encryption key: ${generateResult.error}`);
      }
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
      const keyResult = await secureStorage.getEncryptionKey(DB_KEY_ID);
      const hasSecureKey = keyResult.success && !!keyResult.data;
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
      const migrateResult = await secureStorage.migrateKeyToSecureStorage(DB_KEY_ID, this.keyPath);

      if (migrateResult.success && migrateResult.data) {
        this.encryptionKey = migrateResult.data;
        logger.info('Successfully migrated encryption key to secure storage');
        return true;
      } else {
        logger.warn('Failed to migrate legacy encryption key:', migrateResult.error);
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
      const keyResult = await secureStorage.getEncryptionKey(DB_KEY_ID);
      let key = keyResult.success ? keyResult.data : null;

      if (!key) {
        // Check if there's a legacy key file to migrate
        if (this.keyPath && existsSync(this.keyPath)) {
          logger.info('Found legacy encryption key, migrating to secure storage...');
          const migrateResult = await secureStorage.migrateKeyToSecureStorage(DB_KEY_ID, this.keyPath);
          if (migrateResult.success && migrateResult.data) {
            key = migrateResult.data;
            logger.info('Successfully migrated encryption key to secure storage');
          }
        }
      }

      if (!key) {
        // Generate a new key if none exists
        logger.info('No encryption key found, generating new key...');
        const generateResult = await secureStorage.generateEncryptionKey(DB_KEY_ID);
        if (generateResult.success && generateResult.data) {
          key = generateResult.data;
        } else {
          throw new Error(`Failed to generate encryption key: ${generateResult.error}`);
        }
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
    const keyResult = await secureStorage.getEncryptionKey(DB_KEY_ID);
    if (!keyResult.success || !keyResult.data) {
      const generateResult = await secureStorage.generateEncryptionKey(DB_KEY_ID);
      if (generateResult.success && generateResult.data) {
        this.encryptionKey = generateResult.data;
        return generateResult.data;
      } else {
        throw new Error(`Failed to generate encryption key: ${generateResult.error}`);
      }
    }
    this.encryptionKey = keyResult.data;
    return keyResult.data;
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('DatabaseEncryptionService not initialized. Call initialize() first.');
    }
  }
} 