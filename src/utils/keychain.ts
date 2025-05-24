import { logger } from './logger';

interface Keychain {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(service: string, account: string, password: string): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

class KeychainService implements Keychain {
  private storageKey(service: string, account: string): string {
    return `${service}:${account}`;
  }

  async getPassword(service: string, account: string): Promise<string | null> {
    try {
      // Use Electron's IPC to get the password from the main process
      const result = await window.api['keychain:get'](this.storageKey(service, account));
      return result || null;
    } catch (error) {
      console.error('Error getting password from keychain:', error);
      return null;
    }
  }

  async setPassword(service: string, account: string, password: string): Promise<void> {
    try {
      // Use Electron's IPC to set the password in the main process
      await window.api['keychain:set'](this.storageKey(service, account), password);
    } catch (error) {
      console.error('Error setting password in keychain:', error);
      throw new Error('Failed to save password to keychain');
    }
  }

  async deletePassword(service: string, account: string): Promise<boolean> {
    try {
      // Use Electron's IPC to delete the password in the main process
      await window.api['keychain:delete'](this.storageKey(service, account));
      return true;
    } catch (error) {
      console.error('Error deleting password from keychain:', error);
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