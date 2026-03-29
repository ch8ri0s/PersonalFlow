// SPDX-License-Identifier: EUPL-1.2
/**
 * Secure Storage Service
 * Manages secure storage of encryption keys using platform-specific secure storage
 * Falls back to encrypted file storage when platform storage is unavailable
 */

import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  scrypt,
  createHash,
} from 'crypto';
import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { logger } from '../utils/logger';
import { paths } from '../electron/appSetup';

export class SecureStorageService {
  private static instance: SecureStorageService;
  private keyPath: string;
  private fallbackKeyPath: string;

  constructor() {
    // Use paths from appSetup for consistent path management
    this.keyPath = paths.encryptionKeyPath;
    this.fallbackKeyPath = path.join(
      path.dirname(this.keyPath),
      '.encryption.key.backup'
    );
  }

  static getInstance(): SecureStorageService {
    if (!SecureStorageService.instance) {
      SecureStorageService.instance = new SecureStorageService();
    }
    return SecureStorageService.instance;
  }

  /**
   * Check if platform secure storage is available
   */
  private isSecureStorageAvailable(): boolean {
    // safeStorage is deliberately disabled: the MCP server runs in headless
    // Node.js where safeStorage is unavailable, so using it in Electron would
    // produce a key that MCP can never read. Both processes use the JSON file
    // (AES-256-GCM, machine-derived key) which is cross-process compatible.
    return false;
  }

  /**
   * Generate a new encryption key
   * @returns 32-byte encryption key
   */
  async generateEncryptionKey(): Promise<Buffer> {
    try {
      // Generate a cryptographically secure random 256-bit key
      const key = randomBytes(32);

      // Store the key securely
      await this.storeKey(key);

      logger.info('Generated new database encryption key');
      return key;
    } catch (error) {
      logger.error('Failed to generate encryption key', error as Error);
      throw new Error('Failed to generate encryption key');
    }
  }

  /**
   * Get the stored encryption key
   * @returns The encryption key or null if not found
   */
  async getEncryptionKey(): Promise<Buffer | null> {
    try {
      return await this.getKeyFromFile();
    } catch (error) {
      logger.error('Failed to retrieve encryption key', error as Error);
      return null;
    }
  }

  /**
   * Update the stored encryption key
   */
  async updateEncryptionKey(key: Buffer): Promise<void> {
    await this.storeKey(key);
  }

  /**
   * Rotate the encryption key (generate new key and update storage)
   */
  async rotateEncryptionKey(): Promise<Buffer> {
    const newKey = randomBytes(32);
    await this.storeKey(newKey);
    logger.info('Rotated database encryption key');
    return newKey;
  }

  /**
   * Delete the stored encryption key
   */
  async deleteEncryptionKey(): Promise<boolean> {
    try {
      // Delete from file system
      if (fs.existsSync(this.keyPath)) {
        // Overwrite with random data before deleting
        const randomData = randomBytes(64);
        fs.writeFileSync(this.keyPath, randomData);
        fs.unlinkSync(this.keyPath);
      }

      if (fs.existsSync(this.fallbackKeyPath)) {
        const randomData = randomBytes(64);
        fs.writeFileSync(this.fallbackKeyPath, randomData);
        fs.unlinkSync(this.fallbackKeyPath);
      }

      logger.info('Deleted encryption key');
      return true;
    } catch (error) {
      logger.error('Failed to delete encryption key', error as Error);
      return false;
    }
  }

  /**
   * Store key in encrypted file and backup
   */
  private async storeKey(key: Buffer): Promise<void> {
    await this.storeKeyInFile(key);
    await this.storeBackupKey(key);
  }

  /**
   * Store key in encrypted file (AES-256-GCM with machine-derived key)
   */
  private async storeKeyInFile(key: Buffer): Promise<void> {
    try {
      // Derive encryption key from machine ID
      const machineKey = await this.getMachineKey();

      // Encrypt the key
      const iv = randomBytes(16);
      const cipher = createCipheriv('aes-256-gcm', machineKey, iv);

      const encrypted = Buffer.concat([cipher.update(key), cipher.final()]);

      const authTag = cipher.getAuthTag();

      // Store as JSON with IV and auth tag
      const data = {
        iv: iv.toString('hex'),
        authTag: authTag.toString('hex'),
        encrypted: encrypted.toString('hex'),
      };

      // Ensure directory exists
      const dir = path.dirname(this.keyPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      fs.writeFileSync(this.keyPath, JSON.stringify(data));
      fs.chmodSync(this.keyPath, 0o600);

      logger.debug('Stored key using encrypted file storage');
    } catch (error) {
      logger.error('Failed to store key in file', error as Error);
      throw error;
    }
  }

  /**
   * Detect whether a key file buffer is JSON (AES-256-GCM fallback format)
   * vs a raw binary blob written by safeStorage.
   */
  private isJsonKeyFile(data: Buffer): boolean {
    return data.length > 0 && data[0] === 0x7b; // '{'
  }

  /**
   * Get key from encrypted file.
   * Handles two on-disk formats:
   *   JSON  — written by storeKeyInFile(); decryptable without safeStorage
   *   Binary — legacy safeStorage blob (pre-MCP); cannot be decrypted headlessly
   */
  private async getKeyFromFile(): Promise<Buffer | null> {
    try {
      if (!fs.existsSync(this.keyPath)) {
        return null;
      }

      const raw = fs.readFileSync(this.keyPath);

      if (!this.isJsonKeyFile(raw)) {
        // Binary safeStorage format — only decryptable via safeStorage
        if (this.isSecureStorageAvailable()) {
          // safeStorage could decrypt this, but is deliberately disabled
          return null;
        }
        // In headless mode: OS keychain is unavailable, cannot decrypt
        logger.error(
          '[SecureStorageService] Encryption key is stored in safeStorage binary format ' +
            'but safeStorage is unavailable in headless/MCP mode. ' +
            'Launch the Electron app once to regenerate the key file in portable JSON format, ' +
            'or set DATABASE_ENCRYPTION=false to disable encryption.'
        );
        return null;
      }

      // JSON format: decrypt with machine-derived AES-256-GCM key
      const data = JSON.parse(raw.toString('utf-8'));
      const machineKey = await this.getMachineKey();

      const decipher = createDecipheriv(
        'aes-256-gcm',
        machineKey,
        Buffer.from(data.iv, 'hex')
      );

      decipher.setAuthTag(Buffer.from(data.authTag, 'hex'));

      return Buffer.concat([
        decipher.update(Buffer.from(data.encrypted, 'hex')),
        decipher.final(),
      ]);
    } catch (error) {
      logger.error('Failed to decrypt encryption key file', error as Error);
      return null;
    }
  }

  /**
   * Store a backup of the key
   */
  private async storeBackupKey(key: Buffer): Promise<void> {
    try {
      // Use a different encryption method for backup
      const backupKey = await this.getBackupMachineKey();
      const iv = randomBytes(16);
      const cipher = createCipheriv('aes-256-cbc', backupKey, iv);

      const encrypted = Buffer.concat([cipher.update(key), cipher.final()]);

      const data = {
        iv: iv.toString('hex'),
        encrypted: encrypted.toString('hex'),
        timestamp: Date.now(),
      };

      fs.writeFileSync(this.fallbackKeyPath, JSON.stringify(data));
      fs.chmodSync(this.fallbackKeyPath, 0o600);
    } catch (error) {
      logger.debug('Failed to store backup key', error as Error);
      // Non-critical, continue
    }
  }

  /**
   * Derive a machine-specific key for encrypting the database key
   */
  private async getMachineKey(): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      // Use machine ID and app name as salt.
      // The fallback MUST match what Electron's app.getName() returns.
      // app.getName() returns package.json "productName" (root-level) or "name".
      // Since productName is under "build" (not root), app.getName() = "personalflow".
      let appName = 'personalflow';
      try {
        appName = app.getName();
      } catch {
        // headless mode — app not available
      }
      const machineId = this.getMachineId();
      const salt = createHash('sha256')
        .update(appName)
        .update(process.platform)
        .update(process.arch)
        .digest();

      // Use scrypt for key derivation
      scrypt(machineId, salt, 32, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
  }

  /**
   * Get a different machine key for backup
   */
  private async getBackupMachineKey(): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      let appVersion = '0.0.0';
      try {
        appVersion = app.getVersion();
      } catch {
        // headless mode — app not available
      }
      const salt = createHash('sha256')
        .update('backup')
        .update(appVersion)
        .update(process.version)
        .digest();

      scrypt(this.getMachineId(), salt, 32, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
  }

  /**
   * Get a unique machine identifier
   */
  private getMachineId(): string {
    // Combine stable system properties to create a unique ID.
    // IMPORTANT: Only use values that are identical across ALL execution
    // contexts (Electron app, MCP server, CLI Node.js, tests).
    // - Do NOT include os.hostname() — changes with network on macOS.
    // - Do NOT include paths.userDataPath — differs between Electron
    //   (~/Library/Application Support/personalflow) and headless
    //   (~/.personalflow/data), causing key mismatch.
    const parts = [process.platform, process.arch, require('os').homedir()];

    return createHash('sha256').update(parts.join('|')).digest('hex');
  }

  /**
   * Export key for backup purposes (requires user authentication)
   */
  async exportKey(): Promise<string | null> {
    const key = await this.getEncryptionKey();
    if (!key) return null;

    // Return base64 encoded for easy copying
    return key.toString('base64');
  }

  /**
   * Import key from backup
   */
  async importKey(base64Key: string): Promise<void> {
    try {
      const key = Buffer.from(base64Key, 'base64');

      if (key.length !== 32) {
        throw new Error('Invalid key length. Expected 32 bytes.');
      }

      await this.storeKey(key);
      logger.info('Successfully imported encryption key');
    } catch (error) {
      logger.error('Failed to import encryption key', error as Error);
      throw new Error('Failed to import encryption key');
    }
  }
}

// Export singleton instance
export const secureStorage = SecureStorageService.getInstance();
