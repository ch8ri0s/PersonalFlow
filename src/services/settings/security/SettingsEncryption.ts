import { SENSITIVE_KEYS } from '../core/SettingsTypes';
import { logger, logError } from '../../../utils/logger';

/**
 * Handles encryption and decryption of sensitive settings
 */
export class SettingsEncryption {
  private encryptionKey?: string;
  private encryptFunction?: (value: string) => string | Promise<string>;
  private decryptFunction?: (value: string) => string | Promise<string>;

  constructor(
    encryptionKey?: string,
    customEncrypt?: (value: string) => string | Promise<string>,
    customDecrypt?: (value: string) => string | Promise<string>
  ) {
    this.encryptionKey = encryptionKey;
    this.encryptFunction = customEncrypt;
    this.decryptFunction = customDecrypt;
  }

  /**
   * Check if a setting key should be encrypted
   */
  shouldEncrypt(key: string): boolean {
    return SENSITIVE_KEYS.includes(key) || this.isLikelySensitive(key);
  }

  /**
   * Check if a key is likely sensitive based on patterns
   */
  private isLikelySensitive(key: string): boolean {
    const sensitivePatterns = [
      /password/i,
      /secret/i,
      /token/i,
      /apikey/i,
      /api_key/i,
      /credential/i,
      /private/i,
      /auth/i,
    ];

    return sensitivePatterns.some(pattern => pattern.test(key));
  }

  /**
   * Encrypt a value
   */
  async encrypt(value: string, key?: string): Promise<string> {
    try {
      // Use custom encrypt function if provided
      if (this.encryptFunction) {
        const result = await this.encryptFunction(value);
        return result;
      }

      // Simple XOR encryption as fallback (not secure, for demonstration)
      if (this.encryptionKey) {
        return this.xorEncrypt(value, this.encryptionKey);
      }

      // No encryption available
      logger.warn(`No encryption available for key: ${key}`);
      return value;
      
    } catch (error) {
      logError(`Encryption failed for key ${key}:`, error);
      throw error;
    }
  }

  /**
   * Decrypt a value
   */
  async decrypt(value: string, key?: string): Promise<string> {
    try {
      // Use custom decrypt function if provided
      if (this.decryptFunction) {
        const result = await this.decryptFunction(value);
        return result;
      }

      // Simple XOR decryption as fallback
      if (this.encryptionKey) {
        return this.xorDecrypt(value, this.encryptionKey);
      }

      // No decryption available
      logger.warn(`No decryption available for key: ${key}`);
      return value;
      
    } catch (error) {
      logError(`Decryption failed for key ${key}:`, error);
      // Return original value on decryption failure
      return value;
    }
  }

  /**
   * Simple XOR encryption (not secure, for demonstration)
   */
  private xorEncrypt(text: string, key: string): string {
    let result = '';
    for (let i = 0; i < text.length; i++) {
      result += String.fromCharCode(
        text.charCodeAt(i) ^ key.charCodeAt(i % key.length)
      );
    }
    return Buffer.from(result).toString('base64');
  }

  /**
   * Simple XOR decryption
   */
  private xorDecrypt(encoded: string, key: string): string {
    const text = Buffer.from(encoded, 'base64').toString();
    let result = '';
    for (let i = 0; i < text.length; i++) {
      result += String.fromCharCode(
        text.charCodeAt(i) ^ key.charCodeAt(i % key.length)
      );
    }
    return result;
  }

  /**
   * Set or update the encryption key
   */
  setEncryptionKey(key: string): void {
    this.encryptionKey = key;
  }

  /**
   * Set custom encryption/decryption functions
   */
  setCustomFunctions(
    encrypt: (value: string) => string | Promise<string>,
    decrypt: (value: string) => string | Promise<string>
  ): void {
    this.encryptFunction = encrypt;
    this.decryptFunction = decrypt;
  }

  /**
   * Check if encryption is available
   */
  isAvailable(): boolean {
    return !!(this.encryptFunction || this.encryptionKey);
  }
}