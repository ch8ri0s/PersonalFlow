/* eslint-disable security/detect-non-literal-fs-filename -- Keychain uses validated app paths for secure credential storage */
import { safeStorage, app } from 'electron';
import { logger } from './logger';
import path from 'path';
import fs from 'fs';

interface Keychain {
  getPassword(service: string, account: string): Promise<string | null>;
  setPassword(
    service: string,
    account: string,
    password: string
  ): Promise<void>;
  deletePassword(service: string, account: string): Promise<boolean>;
}

class KeychainService implements Keychain {
  private _storageDir: string | null = null;

  private get storageDir(): string {
    if (!this._storageDir) {
      this._storageDir = path.join(app.getPath('userData'), 'keychain');
    }
    return this._storageDir;
  }

  private storageFilePath(service: string, account: string): string {
    const filename = Buffer.from(`${service}:${account}`)
      .toString('base64')
      .replace(/[/+=]/g, '-');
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

      if (!safeStorage.isEncryptionAvailable()) {
        logger.error(
          'SafeStorage encryption not available - cannot retrieve credentials securely'
        );
        throw new Error(
          'Encryption not available - credentials cannot be retrieved securely'
        );
      }

      try {
        // Read encrypted data from disk (it's already in base64 format)
        const encryptedData = fs.readFileSync(filePath, 'utf8');
        if (!encryptedData) {
          return null;
        }

        return safeStorage.decryptString(Buffer.from(encryptedData, 'base64'));
      } catch (decryptError) {
        logger.error(
          'Failed to decrypt credential data - data may be corrupted:',
          {
            error:
              decryptError instanceof Error
                ? decryptError.message
                : String(decryptError),
            service,
            account: account.substring(0, 3) + '***', // Log partial account for debugging
          }
        );

        // Remove corrupted file to force clean re-entry
        try {
          fs.unlinkSync(filePath);
          logger.info('Removed corrupted credential file');
        } catch (removeError) {
          logger.warn('Failed to remove corrupted credential file:', {
            error:
              removeError instanceof Error
                ? removeError.message
                : String(removeError),
          });
        }

        return null;
      }
    } catch (error) {
      logger.error('Error getting password from keychain:', {
        error: error instanceof Error ? error.message : String(error),
        service,
        account: account.substring(0, 3) + '***',
      });
      return null;
    }
  }

  async setPassword(
    service: string,
    account: string,
    password: string
  ): Promise<void> {
    try {
      if (!safeStorage.isEncryptionAvailable()) {
        logger.error(
          'SafeStorage encryption not available - cannot store credentials securely'
        );
        throw new Error(
          'Encryption not available - credentials cannot be stored securely'
        );
      }

      this.ensureStorageDir();
      const filePath = this.storageFilePath(service, account);

      // Use Electron's secure storage and save to disk
      const encryptedBuffer = safeStorage.encryptString(password);
      const encryptedString = encryptedBuffer.toString('base64');
      fs.writeFileSync(filePath, encryptedString, { mode: 0o600 });

      logger.info('Password saved to secure storage', {
        service,
        account: account.substring(0, 3) + '***',
      });
    } catch (error) {
      logger.error('Error setting password in keychain:', {
        error: error instanceof Error ? error.message : String(error),
        service,
        account: account.substring(0, 3) + '***',
      });
      throw new Error('Failed to save password to keychain');
    }
  }

  async deletePassword(service: string, account: string): Promise<boolean> {
    try {
      const filePath = this.storageFilePath(service, account);
      const existed = fs.existsSync(filePath);
      if (existed) {
        fs.unlinkSync(filePath);
        logger.info('Password deleted from keychain', {
          service,
          account: account.substring(0, 3) + '***',
        });
      }
      return existed;
    } catch (error) {
      logger.error('Error deleting password from keychain:', {
        error: error instanceof Error ? error.message : String(error),
        service,
        account: account.substring(0, 3) + '***',
      });
      return false;
    }
  }
}

// Singleton instance
const keychain = new KeychainService();

export default keychain;
