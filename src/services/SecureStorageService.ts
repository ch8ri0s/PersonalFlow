/**
 * Secure Storage Service for Database Encryption Keys
 * Uses OS keychain/secure storage to store encryption keys securely
 */
import { safeStorage, app } from 'electron';
import { logger } from '../utils/logger';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

export interface SecureStorageInterface {
  getEncryptionKey(keyId: string): Promise<Buffer | null>;
  setEncryptionKey(keyId: string, key: Buffer): Promise<void>;
  deleteEncryptionKey(keyId: string): Promise<boolean>;
  generateEncryptionKey(keyId: string): Promise<Buffer>;
  isAvailable(): boolean;
}

/**
 * SecureStorageService - Manages encryption keys using OS secure storage
 */
export class SecureStorageService implements SecureStorageInterface {
  private static instance: SecureStorageService | null = null;
  private storageDir: string;
  private readonly SERVICE_NAME = 'PersonalFlow-Database';

  private constructor() {
    this.storageDir = path.join(app.getPath('userData'), 'secure-keys');
    this.ensureStorageDir();
  }

  /**
   * Get singleton instance
   */
  static getInstance(): SecureStorageService {
    if (!SecureStorageService.instance) {
      SecureStorageService.instance = new SecureStorageService();
    }
    return SecureStorageService.instance;
  }

  /**
   * Check if secure storage is available
   */
  isAvailable(): boolean {
    return safeStorage.isEncryptionAvailable();
  }

  /**
   * Generate a new encryption key and store it securely
   */
  async generateEncryptionKey(keyId: string): Promise<Buffer> {
    try {
      const key = crypto.randomBytes(32); // 256-bit key
      await this.setEncryptionKey(keyId, key);
      logger.info('New encryption key generated and stored securely', { keyId });
      return key;
    } catch (error: any) {
      logger.error('Failed to generate encryption key:', { error: error.message, keyId });
      throw new Error(`Failed to generate encryption key: ${error.message}`);
    }
  }

  /**
   * Store an encryption key securely
   */
  async setEncryptionKey(keyId: string, key: Buffer): Promise<void> {
    try {
      const filePath = this.getStorageFilePath(keyId);
      
      if (this.isAvailable()) {
        // Use Electron's secure storage
        const encryptedBuffer = safeStorage.encryptString(key.toString('base64'));
        const encryptedString = encryptedBuffer.toString('base64');
        fs.writeFileSync(filePath, encryptedString, { mode: 0o600 });
        logger.info('Encryption key stored securely using safeStorage', { keyId });
      } else {
        // Fallback for development or when encryption is not available
        logger.warn('SafeStorage encryption not available, using fallback storage', { keyId });
        const keyData = {
          key: key.toString('base64'),
          timestamp: Date.now(),
          version: '1.0',
          fallback: true
        };
        fs.writeFileSync(filePath, JSON.stringify(keyData), { mode: 0o600 });
      }
    } catch (error: any) {
      logger.error('Failed to store encryption key:', { error: error.message, keyId });
      throw new Error(`Failed to store encryption key: ${error.message}`);
    }
  }

  /**
   * Retrieve an encryption key from secure storage
   */
  async getEncryptionKey(keyId: string): Promise<Buffer | null> {
    try {
      const filePath = this.getStorageFilePath(keyId);
      
      if (!fs.existsSync(filePath)) {
        logger.debug('Encryption key file not found', { keyId, filePath });
        return null;
      }

      if (this.isAvailable()) {
        try {
          // Try to read as encrypted data
          const encryptedData = fs.readFileSync(filePath, 'utf8');
          if (encryptedData) {
            const decryptedBuffer = safeStorage.decryptString(Buffer.from(encryptedData, 'base64'));
            const key = Buffer.from(decryptedBuffer, 'base64');
            logger.info('Encryption key retrieved from secure storage', { keyId });
            return key;
          }
          return null;
        } catch (decryptError: any) {
          logger.warn('Failed to decrypt key, trying fallback format', { 
            error: decryptError.message, 
            keyId 
          });
          
          // Try to read as fallback JSON format
          try {
            const data = fs.readFileSync(filePath, 'utf8');
            const keyData = JSON.parse(data);
            if (keyData.key && keyData.fallback) {
              const key = Buffer.from(keyData.key, 'base64');
              logger.info('Encryption key retrieved from fallback storage', { keyId });
              return key;
            }
          } catch (fallbackError: any) {
            logger.error('Failed to read fallback key format:', { 
              error: fallbackError.message, 
              keyId 
            });
          }
          return null;
        }
      } else {
        // Fallback mode - read JSON format
        logger.warn('SafeStorage encryption not available, using fallback storage', { keyId });
        try {
          const data = fs.readFileSync(filePath, 'utf8');
          const keyData = JSON.parse(data);
          if (keyData.key) {
            const key = Buffer.from(keyData.key, 'base64');
            return key;
          }
        } catch (error: any) {
          logger.error('Failed to read fallback encryption key:', { 
            error: error.message, 
            keyId 
          });
        }
        return null;
      }
    } catch (error: any) {
      logger.error('Error retrieving encryption key:', { error: error.message, keyId });
      return null;
    }
  }

  /**
   * Delete an encryption key from secure storage
   */
  async deleteEncryptionKey(keyId: string): Promise<boolean> {
    try {
      const filePath = this.getStorageFilePath(keyId);
      const existed = fs.existsSync(filePath);
      
      if (existed) {
        fs.unlinkSync(filePath);
        logger.info('Encryption key deleted from secure storage', { keyId });
      }
      
      return existed;
    } catch (error: any) {
      logger.error('Error deleting encryption key:', { error: error.message, keyId });
      return false;
    }
  }

  /**
   * Migrate an existing key file to secure storage
   */
  async migrateKeyToSecureStorage(keyId: string, oldKeyPath: string): Promise<Buffer | null> {
    try {
      if (!fs.existsSync(oldKeyPath)) {
        logger.debug('Old key file not found, nothing to migrate', { keyId, oldKeyPath });
        return null;
      }

      // Read the old key
      const oldKey = fs.readFileSync(oldKeyPath);
      
      // Store it in secure storage
      await this.setEncryptionKey(keyId, oldKey);
      
      // Backup the old key file before deletion
      const backupPath = oldKeyPath + '.backup.' + Date.now();
      fs.copyFileSync(oldKeyPath, backupPath);
      
      // Delete the old key file
      fs.unlinkSync(oldKeyPath);
      
      logger.info('Encryption key migrated to secure storage', { 
        keyId, 
        oldKeyPath, 
        backupPath 
      });
      
      return oldKey;
    } catch (error: any) {
      logger.error('Failed to migrate encryption key:', { 
        error: error.message, 
        keyId, 
        oldKeyPath 
      });
      throw new Error(`Failed to migrate encryption key: ${error.message}`);
    }
  }

  /**
   * List all stored encryption keys
   */
  async listStoredKeys(): Promise<string[]> {
    try {
      if (!fs.existsSync(this.storageDir)) {
        return [];
      }

      const files = fs.readdirSync(this.storageDir);
      return files
        .filter(file => file.endsWith('.dat'))
        .map(file => {
          const base64Name = file.replace('.dat', '');
          try {
            return Buffer.from(base64Name.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
          } catch {
            return base64Name; // Return as-is if decode fails
          }
        });
    } catch (error: any) {
      logger.error('Error listing stored keys:', { error: error.message });
      return [];
    }
  }

  /**
   * Get storage status and diagnostics
   */
  async getStorageStatus(): Promise<{
    available: boolean;
    method: 'safeStorage' | 'fallback';
    storageDir: string;
    keysCount: number;
  }> {
    const keysCount = (await this.listStoredKeys()).length;
    
    return {
      available: this.isAvailable(),
      method: this.isAvailable() ? 'safeStorage' : 'fallback',
      storageDir: this.storageDir,
      keysCount
    };
  }

  // Private helper methods

  private ensureStorageDir(): void {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true, mode: 0o700 });
    }
  }

  private getStorageFilePath(keyId: string): string {
    // Encode keyId to be filesystem-safe
    const filename = Buffer.from(keyId).toString('base64').replace(/[/+=]/g, '-');
    return path.join(this.storageDir, `${filename}.dat`);
  }
}

// Export singleton instance
export const secureStorage = SecureStorageService.getInstance(); 