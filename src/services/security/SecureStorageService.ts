/**
 * Secure Storage Service for Database Encryption Keys
 * Uses OS keychain/secure storage to store encryption keys securely
 */
import { safeStorage, app } from 'electron';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { ServiceResultBuilder } from '../../utils/ServiceResultBuilder';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

export interface SecureStorageInterface {
  getEncryptionKey(keyId: string): Promise<ServiceResult<Buffer | null>>;
  setEncryptionKey(keyId: string, key: Buffer): Promise<ServiceResult<void>>;
  deleteEncryptionKey(keyId: string): Promise<ServiceResult<boolean>>;
  generateEncryptionKey(keyId: string): Promise<ServiceResult<Buffer>>;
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
    // Initialize storage directory lazily to avoid calling app.getPath before app is ready
    this.storageDir = '';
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
   * Get the storage directory path, initializing it if needed
   */
  private getStorageDir(): string {
    if (!this.storageDir) {
      this.storageDir = path.join(app.getPath('userData'), 'secure-keys');
      this.ensureStorageDir();
    }
    return this.storageDir;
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
  async generateEncryptionKey(keyId: string): Promise<ServiceResult<Buffer>> {
    try {
      const key = crypto.randomBytes(32); // 256-bit key
      const setResult = await this.setEncryptionKey(keyId, key);
      if (!setResult.success) {
        return ServiceResultBuilder.error(setResult.error || 'Failed to store generated key');
      }
      
      logger.info('New encryption key generated and stored securely', { keyId });
      return ServiceResultBuilder.success(key);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to generate encryption key:', { error: errorMessage, keyId });
      return ServiceResultBuilder.error(`Failed to generate encryption key: ${errorMessage}`);
    }
  }

  /**
   * Store an encryption key securely
   */
  async setEncryptionKey(keyId: string, key: Buffer): Promise<ServiceResult<void>> {
    try {
      const filePath = this.getStorageFilePath(keyId);

      if (!this.isAvailable()) {
        const errorMessage = 'Secure storage (safeStorage) is not available. Cannot store encryption keys securely.';
        logger.error(errorMessage, { keyId });
        return ServiceResultBuilder.error(errorMessage);
      }

      // Use Electron's secure storage only - no fallback
      const encryptedBuffer = safeStorage.encryptString(key.toString('base64'));
      // Write the encrypted buffer directly to avoid double encoding
      fs.writeFileSync(filePath, encryptedBuffer, { mode: 0o600 });
      logger.info('Encryption key stored securely using safeStorage', { keyId });

      return ServiceResultBuilder.success(undefined);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to store encryption key:', { error: errorMessage, keyId });
      return ServiceResultBuilder.error(`Failed to store encryption key: ${errorMessage}`);
    }
  }

  /**
   * Retrieve an encryption key from secure storage
   */
  async getEncryptionKey(keyId: string): Promise<ServiceResult<Buffer | null>> {
    try {
      const filePath = this.getStorageFilePath(keyId);

      if (!fs.existsSync(filePath)) {
        logger.debug('Encryption key file not found', { keyId, filePath });
        return ServiceResultBuilder.success(null);
      }

      if (!this.isAvailable()) {
        const errorMessage = 'Secure storage (safeStorage) is not available. Cannot retrieve encryption keys securely.';
        logger.error(errorMessage, { keyId });
        return ServiceResultBuilder.error(errorMessage);
      }

      // Only use encrypted format - no fallback
      const encryptedData = fs.readFileSync(filePath);
      if (!encryptedData || encryptedData.length === 0) {
        return ServiceResultBuilder.success(null);
      }

      // Decrypt the buffer directly
      const decryptedString = safeStorage.decryptString(encryptedData);
      const key = Buffer.from(decryptedString, 'base64');
      logger.info('Encryption key retrieved from secure storage', { keyId });
      return ServiceResultBuilder.success(key);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Error retrieving encryption key:', { error: errorMessage, keyId });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  /**
   * Delete an encryption key from secure storage
   */
  async deleteEncryptionKey(keyId: string): Promise<ServiceResult<boolean>> {
    try {
      const filePath = this.getStorageFilePath(keyId);
      const existed = fs.existsSync(filePath);
      
      if (existed) {
        fs.unlinkSync(filePath);
        logger.info('Encryption key deleted from secure storage', { keyId });
      }
      
      return ServiceResultBuilder.success(existed);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Error deleting encryption key:', { error: errorMessage, keyId });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  /**
   * Migrate an existing key file to secure storage
   */
  async migrateKeyToSecureStorage(keyId: string, oldKeyPath: string): Promise<ServiceResult<Buffer | null>> {
    try {
      if (!fs.existsSync(oldKeyPath)) {
        logger.debug('Old key file not found, nothing to migrate', { keyId, oldKeyPath });
        return ServiceResultBuilder.success(null);
      }

      // Read the old key
      const oldKey = fs.readFileSync(oldKeyPath);
      
      // Store it in secure storage
      const setResult = await this.setEncryptionKey(keyId, oldKey);
      if (!setResult.success) {
        return ServiceResultBuilder.error(setResult.error || 'Failed to store migrated key');
      }
      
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
      
      return ServiceResultBuilder.success(oldKey);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Failed to migrate encryption key:', { 
        error: errorMessage, 
        keyId, 
        oldKeyPath 
      });
      return ServiceResultBuilder.error(`Failed to migrate encryption key: ${errorMessage}`);
    }
  }

  /**
   * List all stored encryption keys
   */
  async listStoredKeys(): Promise<ServiceResult<string[]>> {
    try {
      const storageDir = this.getStorageDir();
      if (!fs.existsSync(storageDir)) {
        return ServiceResultBuilder.success([]);
      }

      const files = fs.readdirSync(storageDir);
      const keys = files
        .filter(file => file.endsWith('.dat'))
        .map(file => {
          const base64Name = file.replace('.dat', '');
          try {
            return Buffer.from(base64Name.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString();
          } catch {
            return base64Name; // Return as-is if decode fails
          }
        });
      
      return ServiceResultBuilder.success(keys);
    } catch (error: any) {
      const errorMessage = error.message || String(error);
      logger.error('Error listing stored keys:', { error: errorMessage });
      return ServiceResultBuilder.error(errorMessage);
    }
  }

  /**
   * Get storage status and diagnostics
   */
  async getStorageStatus(): Promise<ServiceResult<{
    available: boolean;
    method: 'safeStorage';
    storageDir: string;
    keysCount: number;
  }>> {
    const keysResult = await this.listStoredKeys();
    if (!keysResult.success) {
      return ServiceResultBuilder.error(keysResult.error || 'Failed to list stored keys');
    }

    const status = {
      available: this.isAvailable(),
      method: 'safeStorage' as const,
      storageDir: this.getStorageDir(),
      keysCount: keysResult.data!.length
    };

    return ServiceResultBuilder.success(status);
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
    return path.join(this.getStorageDir(), `${filename}.dat`);
  }
}

// Export singleton instance
export const secureStorage = SecureStorageService.getInstance(); 