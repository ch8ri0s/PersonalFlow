import { IpcMain, safeStorage } from 'electron';
import { logger } from '../../utils/logger';

// In-memory storage for encrypted keys when safeStorage is not available
const fallbackStorage = new Map<string, string>();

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
  });

  // Set password in keychain
  ipcMain.handle('keychain:set', async (_, key: string, password: string) => {
    try {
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
      return true;
    } catch (error) {
      logger.error('Error setting password in keychain:', { error: error instanceof Error ? error.message : String(error) });
      throw new Error('Failed to save password to keychain');
    }
  });

  // Delete password from keychain
  ipcMain.handle('keychain:delete', async (_, key: string) => {
    try {
      const existed = fallbackStorage.has(key);
      fallbackStorage.delete(key);
      logger.info('Password deleted from keychain');
      return existed;
    } catch (error) {
      logger.error('Error deleting password from keychain:', { error: error instanceof Error ? error.message : String(error) });
      return false;
    }
  });

  return registeredEvents;
} 