import { DatabaseService } from '../../types/services';
import { logger } from '../../utils/logger';

export interface SettingsEncryptionInterface {
  encrypt(value: string): string;
  decrypt(value: string): string;
  shouldEncrypt(key: string): boolean;
}

/**
 * Handles encryption and decryption of sensitive settings
 */
export class SettingsEncryption implements SettingsEncryptionInterface {
  private db: DatabaseService;
  private sensitiveKeys = new Set([
    'openaiApiKey',
    'gmailEmail',
    'emailPassword',
    'databasePassword',
    'syncPassword',
    'anthropicApiKey',
    'mistralApiKey',
    'googleApiKey',
    'linkedinApiKey',
    'syncCredentials',
  ]);

  constructor(db: DatabaseService) {
    this.db = db;
  }

  encrypt(value: string): string {
    try {
      // Check if encrypt method exists on database service
      if (typeof (this.db as any).encrypt === 'function') {
        return (this.db as any).encrypt(value);
      } else {
        logger.warn(
          'Encryption method not available, returning unencrypted value'
        );
        return value;
      }
    } catch (error) {
      logger.error('Failed to encrypt setting value', { error });
      return value; // Fallback to unencrypted
    }
  }

  decrypt(value: string): string {
    try {
      // Check if decrypt method exists on database service
      if (typeof (this.db as any).decrypt === 'function') {
        return (this.db as any).decrypt(value);
      } else {
        logger.warn('Decryption method not available, returning value as-is');
        return value;
      }
    } catch (error) {
      logger.error('Failed to decrypt setting value', { error });
      return value; // Return as-is if decryption fails
    }
  }

  shouldEncrypt(key: string): boolean {
    return this.sensitiveKeys.has(key);
  }

  /**
   * Add a key that should be encrypted
   */
  addSensitiveKey(key: string): void {
    this.sensitiveKeys.add(key);
  }

  /**
   * Remove a key from encryption (use with caution)
   */
  removeSensitiveKey(key: string): void {
    this.sensitiveKeys.delete(key);
  }

  /**
   * Get list of all sensitive keys
   */
  getSensitiveKeys(): string[] {
    return Array.from(this.sensitiveKeys);
  }
}
