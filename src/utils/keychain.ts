import { safeStorage, app } from 'electron';
import { logger } from './logger';
import path from 'path';
import fs from 'fs';

interface Keychain {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(service: string, account: string, password: string): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

class KeychainService implements Keychain {
  private get storageDir(): string {
    return path.join(app.getPath('userData'), 'keychain');
  }

  private storageFilePath(service: string, account: string): string {
    const filename = Buffer.from(`${service}:${account}`).toString('base64').replace(/[/+=]/g, '-');
    return path.join(this.storageDir, `${filename}.dat`);
  }

  private ensureStorageDir(): void {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true, mode: 0o700 });
    }
  }

  async getPassword(service: string, account: string): Promise<string | null> {
    try {
      const filePath = this.storageFilePath(service, account);
      
      if (!fs.existsSync(filePath)) {
        return null;
      }

      if (safeStorage.isEncryptionAvailable()) {
        // Read encrypted data from disk (it's already in base64 format)
        const encryptedData = fs.readFileSync(filePath, 'utf8');
        if (encryptedData) {
          const decryptedBuffer = safeStorage.decryptString(Buffer.from(encryptedData, 'base64'));
          return decryptedBuffer;
        }
        return null;
      } else {
        // Fallback for development or when encryption is not available
        logger.warn('SafeStorage encryption not available, using fallback storage');
        const data = fs.readFileSync(filePath, 'utf8');
        return data || null;
      }
    } catch (error) {
      logger.error('Error getting password from keychain:', { error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }

  async setPassword(service: string, account: string, password: string): Promise<void> {
    try {
      this.ensureStorageDir();
      const filePath = this.storageFilePath(service, account);
      
      if (safeStorage.isEncryptionAvailable()) {
        // Use Electron's secure storage and save to disk
        const encryptedBuffer = safeStorage.encryptString(password);
        const encryptedString = encryptedBuffer.toString('base64');
        fs.writeFileSync(filePath, encryptedString, { mode: 0o600 });
        logger.info('Password saved to secure storage');
      } else {
        // Fallback for development or when encryption is not available
        logger.warn('SafeStorage encryption not available, using fallback storage');
        fs.writeFileSync(filePath, password, { mode: 0o600 });
      }
    } catch (error) {
      logger.error('Error setting password in keychain:', { error: error instanceof Error ? error.message : String(error) });
      throw new Error('Failed to save password to keychain');
    }
  }

  async deletePassword(service: string, account: string): Promise<boolean> {
    try {
      const filePath = this.storageFilePath(service, account);
      const existed = fs.existsSync(filePath);
      if (existed) {
        fs.unlinkSync(filePath);
      }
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