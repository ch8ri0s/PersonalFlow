import { safeStorage } from 'electron';
import { logger } from './logger';

interface Keychain {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(service: string, account: string, password: string): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

// In-memory storage for encrypted keys when safeStorage is not available
const fallbackStorage = new Map<string, string>();

class KeychainService implements Keychain {
  private storageKey(service: string, account: string): string {
    return `${service}:${account}`;
  }

  async getPassword(service: string, account: string): Promise<string | null> {
    try {
      const key = this.storageKey(service, account);
      
      if (safeStorage.isEncryptionAvailable()) {
        // Use Electron's secure storage
        const encryptedData = fallbackStorage.get(key);
        if (encryptedData) {
          const decryptedBuffer = safeStorage.decryptString(Buffer.from(encryptedData, 'base64'));
          return decryptedBuffer;
        }
        return null;
      } else {
        // Fallback for development or when encryption is not available
        logger.warn('SafeStorage encryption not available, using fallback storage');
        return fallbackStorage.get(key) || null;
      }
    } catch (error) {
      logger.error('Error getting password from keychain:', { error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  async setPassword(service: string, account: string, password: string): Promise<void> {
    try {
      const key = this.storageKey(service, account);
      
      if (safeStorage.isEncryptionAvailable()) {
        // Use Electron's secure storage
        const encryptedBuffer = safeStorage.encryptString(password);
        const encryptedString = encryptedBuffer.toString('base64');
        fallbackStorage.set(key, encryptedString);
        logger.info('Password saved to secure storage');
      } else {
        // Fallback for development or when encryption is not available
        logger.warn('SafeStorage encryption not available, using fallback storage');
        fallbackStorage.set(key, password);
      }
    } catch (error) {
      logger.error('Error setting password in keychain:', { error: error instanceof Error ? error.message : String(error) });
      throw new Error('Failed to save password to keychain');
    }
  }

  async deletePassword(service: string, account: string): Promise<boolean> {
    try {
      const key = this.storageKey(service, account);
      const existed = fallbackStorage.has(key);
      fallbackStorage.delete(key);
      logger.info('Password deleted from keychain');
      return existed;
    } catch (error) {
      logger.error('Error deleting password from keychain:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  }
}

// Singleton instance
const keychain = new KeychainService();

export default keychain; 