import { IpcMain, safeStorage, app } from 'electron';
import { logger } from '../../utils/logger';
import path from 'path';
import fs from 'fs';

/**
 * Get the keychain storage directory
 */
function getStorageDir(): string {
  return path.join(app.getPath('userData'), 'keychain');
}

/**
 * Get the file path for a specific key
 */
function getStorageFilePath(key: string): string {
  const filename = Buffer.from(key).toString('base64').replace(/[/+=]/g, '-');
  return path.join(getStorageDir(), `${filename}.dat`);
}

/**
 * Ensure the storage directory exists
 */
function ensureStorageDir(): void {
  const storageDir = getStorageDir();
  if (!fs.existsSync(storageDir)) {
    fs.mkdirSync(storageDir, { recursive: true, mode: 0o700 });
  }
}

/**
 * Register keychain IPC handlers using Electron's safeStorage API
 */
export function registerKeychainHandlers(ipcMain: IpcMain): string[] {
  const registeredEvents = [
    'keychain:get',
    'keychain:set',
    'keychain:delete'
  ];

  // Get password from keychain
  ipcMain.handle('keychain:get', async (_, key: string) => {
    try {
      const filePath = getStorageFilePath(key);
      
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
  });

  // Set password in keychain
  ipcMain.handle('keychain:set', async (_, key: string, password: string) => {
    try {
      ensureStorageDir();
      const filePath = getStorageFilePath(key);
      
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
      return true;
    } catch (error) {
      logger.error('Error setting password in keychain:', { error: error instanceof Error ? error.message : String(error) });
      throw new Error('Failed to save password to keychain');
    }
  });

  // Delete password from keychain
  ipcMain.handle('keychain:delete', async (_, key: string) => {
    try {
      const filePath = getStorageFilePath(key);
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
  });

  return registeredEvents;
} 