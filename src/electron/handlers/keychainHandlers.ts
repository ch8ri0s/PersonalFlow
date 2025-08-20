import { IpcMain, safeStorage, app } from 'electron';
import { logger } from '../../utils/logger';
import path from 'path';
import fs from 'fs';
import { UnifiedHandlerFactory as HandlerFactory } from './UnifiedHandlerFactory';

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
 * Keychain service implementation
 */
class KeychainService {
  async get(key: string): Promise<string | null> {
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
  }

  async set(key: string, password: string): Promise<boolean> {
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
  }

  async delete(key: string): Promise<boolean> {
    const filePath = getStorageFilePath(key);
    const existed = fs.existsSync(filePath);
    if (existed) {
      fs.unlinkSync(filePath);
    }
    logger.info('Password deleted from keychain');
    return existed;
  }
}

/**
 * Register keychain IPC handlers using HandlerFactory pattern
 */
export function registerKeychainHandlers(ipcMain: IpcMain): string[] {
  const keychainService = new KeychainService();
  const registeredEvents: string[] = [];

  // Register keychain handlers using HandlerFactory
  const getEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'keychain:get',
    (key: string) => keychainService.get(key),
    {
      context: 'Keychain Handler',
      operation: 'Get Password',
      requiredParams: ['key']
    }
  );
  registeredEvents.push(getEvent);

  const setEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'keychain:set',
    (key: string, password: string) => keychainService.set(key, password),
    {
      context: 'Keychain Handler',
      operation: 'Set Password',
      requiredParams: ['key', 'password'],
      validateParams: (args) => {
        const [key, password] = args;
        return typeof key === 'string' && key.length > 0 && 
               typeof password === 'string' && password.length > 0;
      }
    }
  );
  registeredEvents.push(setEvent);

  const deleteEvent = HandlerFactory.createCustomHandler(
    ipcMain,
    'keychain:delete',
    (key: string) => keychainService.delete(key),
    {
      context: 'Keychain Handler',
      operation: 'Delete Password',
      requiredParams: ['key']
    }
  );
  registeredEvents.push(deleteEvent);

  logger.info('Keychain handlers registered successfully using HandlerFactory:', {
    events: registeredEvents
  });

  return registeredEvents;
}