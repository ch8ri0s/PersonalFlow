import keytar from 'keytar';
import { logger } from './logger';

interface Keychain {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(service: string, account: string, password: string): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

class KeychainService implements Keychain {
  async getPassword(service: string, account: string): Promise<string | null> {
    try {
      return await keytar.getPassword(service, account);
    } catch (error) {
      logger.error('Error getting password from keychain:', error);
      return null;
    }
  }

  async setPassword(service: string, account: string, password: string): Promise<void> {
    try {
      await keytar.setPassword(service, account, password);
    } catch (error) {
      logger.error('Error setting password in keychain:', error);
      throw new Error('Failed to save password to keychain');
    }
  }

  async deletePassword(service: string, account: string): Promise<boolean> {
    try {
      return await keytar.deletePassword(service, account);
    } catch (error) {
      logger.error('Error deleting password from keychain:', error);
      return false;
    }
  }
}

let keychainInstance: Keychain | null = null;

export function getKeychain(): Keychain {
  if (!keychainInstance) {
    keychainInstance = new KeychainService();
  }
  return keychainInstance;
} 