// SPDX-License-Identifier: EUPL-1.2
/**
 * Secure Storage Service
 *
 * Encrypts the 32-byte database key at rest using AES-256-GCM.
 * The wrapping key is derived via scrypt from the OS hardware UUID,
 * which is immutable across reboots, network changes, and OS updates.
 *
 * Machine ID source per platform:
 *   macOS  — IOPlatformUUID via `ioreg`  (burned into firmware)
 *   Linux  — /etc/machine-id             (set at install, survives reboots)
 *   Windows — MachineGuid from registry   (set at install, survives reboots)
 */

import {
  randomBytes,
  createCipheriv,
  createDecipheriv,
  scrypt,
  createHash,
} from 'crypto';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { logger } from '../utils/logger';
import { paths } from '../electron/appSetup';

// Salt constant — never change this or all existing keys become unreadable.
const SCRYPT_SALT = 'personalflow-db-key-v1';

export class SecureStorageService {
  private static instance: SecureStorageService;
  private keyPath: string;
  private cachedMachineId: string | null = null;

  constructor() {
    this.keyPath = paths.encryptionKeyPath;
  }

  static getInstance(): SecureStorageService {
    if (!SecureStorageService.instance) {
      SecureStorageService.instance = new SecureStorageService();
    }
    return SecureStorageService.instance;
  }

  // ---------------------------------------------------------------------------
  // Public API
  // ---------------------------------------------------------------------------

  async generateEncryptionKey(): Promise<Buffer> {
    const key = randomBytes(32);
    await this.storeKeyInFile(key);
    logger.info('Generated new database encryption key');
    return key;
  }

  async getEncryptionKey(): Promise<Buffer | null> {
    try {
      return await this.getKeyFromFile();
    } catch (error) {
      logger.error('Failed to retrieve encryption key', error as Error);
      return null;
    }
  }

  async updateEncryptionKey(key: Buffer): Promise<void> {
    await this.storeKeyInFile(key);
  }

  async rotateEncryptionKey(): Promise<Buffer> {
    const newKey = randomBytes(32);
    await this.storeKeyInFile(newKey);
    logger.info('Rotated database encryption key');
    return newKey;
  }

  async deleteEncryptionKey(): Promise<boolean> {
    try {
      if (fs.existsSync(this.keyPath)) {
        fs.writeFileSync(this.keyPath, randomBytes(64));
        fs.unlinkSync(this.keyPath);
      }
      logger.info('Deleted encryption key');
      return true;
    } catch (error) {
      logger.error('Failed to delete encryption key', error as Error);
      return false;
    }
  }

  async exportKey(): Promise<string | null> {
    const key = await this.getEncryptionKey();
    if (!key) return null;
    return key.toString('base64');
  }

  async importKey(base64Key: string): Promise<void> {
    const key = Buffer.from(base64Key, 'base64');
    if (key.length !== 32) {
      throw new Error('Invalid key length. Expected 32 bytes.');
    }
    await this.storeKeyInFile(key);
    logger.info('Successfully imported encryption key');
  }

  // ---------------------------------------------------------------------------
  // File I/O
  // ---------------------------------------------------------------------------

  private async storeKeyInFile(key: Buffer): Promise<void> {
    const machineKey = await this.getMachineKey();

    const iv = randomBytes(16);
    const cipher = createCipheriv('aes-256-gcm', machineKey, iv);
    const encrypted = Buffer.concat([cipher.update(key), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const data = {
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      encrypted: encrypted.toString('hex'),
    };

    const dir = path.dirname(this.keyPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    fs.writeFileSync(this.keyPath, JSON.stringify(data));
    fs.chmodSync(this.keyPath, 0o600);
  }

  /**
   * Read and decrypt the key file.
   * Tries the current derivation first, then legacy derivations.
   * Auto-migrates if a legacy derivation succeeds.
   */
  private async getKeyFromFile(): Promise<Buffer | null> {
    if (!fs.existsSync(this.keyPath)) {
      return null;
    }

    const raw = fs.readFileSync(this.keyPath);

    // Reject binary safeStorage blobs (legacy, pre-MCP)
    if (raw.length === 0 || raw[0] !== 0x7b) {
      logger.error(
        'Encryption key is in legacy safeStorage binary format. ' +
          'Set DATABASE_ENCRYPTION=false or restore from backup.'
      );
      return null;
    }

    const data = JSON.parse(raw.toString('utf-8'));
    const machineKeys = await this.getAllMachineKeys();

    for (let i = 0; i < machineKeys.length; i++) {
      try {
        const decipher = createDecipheriv(
          'aes-256-gcm',
          machineKeys[i],
          Buffer.from(data.iv, 'hex')
        );
        decipher.setAuthTag(Buffer.from(data.authTag, 'hex'));
        const dbKey = Buffer.concat([
          decipher.update(Buffer.from(data.encrypted, 'hex')),
          decipher.final(),
        ]);

        if (i > 0) {
          logger.info(
            'Encryption key decrypted with legacy derivation — auto-migrating'
          );
          await this.storeKeyInFile(dbKey);
        }

        return dbKey;
      } catch {
        // Try next derivation
      }
    }

    logger.error('Failed to decrypt encryption key with any known derivation');
    return null;
  }

  // ---------------------------------------------------------------------------
  // Machine key derivation
  // ---------------------------------------------------------------------------

  /**
   * Derive the wrapping key from the hardware UUID.
   * Uses scrypt with a fixed salt so the result is identical across
   * Electron, MCP server, and plain Node.js on the same machine.
   */
  private async getMachineKey(): Promise<Buffer> {
    const machineId = this.getMachineId();
    return this.deriveKey(machineId, SCRYPT_SALT);
  }

  /**
   * Returns [current key, ...legacy keys] for migration support.
   */
  private async getAllMachineKeys(): Promise<Buffer[]> {
    const keys: Buffer[] = [];
    const homedir = require('os').homedir();

    // Current: hardware UUID + fixed salt
    keys.push(await this.getMachineKey());

    // Legacy derivations (for migrating key files written by older code).
    // Each used a different set of inputs that proved unstable.
    const legacySalt = this.getLegacySalt();

    // Legacy v3: [platform, arch, homedir] — no hostname, no userDataPath
    const v3Id = createHash('sha256')
      .update([process.platform, process.arch, homedir].join('|'))
      .digest('hex');
    keys.push(await this.deriveKey(v3Id, legacySalt));

    // Legacy v2: [platform, arch, homedir, userDataPath]
    const v2Id = createHash('sha256')
      .update(
        [process.platform, process.arch, homedir, paths.userDataPath].join('|')
      )
      .digest('hex');
    keys.push(await this.deriveKey(v2Id, legacySalt));

    // Legacy v1: [platform, arch, hostname, homedir, userDataPath]
    const hostname = require('os').hostname();
    const v1Id = createHash('sha256')
      .update(
        [
          process.platform,
          process.arch,
          hostname,
          homedir,
          paths.userDataPath,
        ].join('|')
      )
      .digest('hex');
    keys.push(await this.deriveKey(v1Id, legacySalt));

    return keys;
  }

  private deriveKey(input: string, salt: string): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const saltBuf = createHash('sha256').update(salt).digest();
      scrypt(input, saltBuf, 32, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
  }

  /**
   * Legacy derivations used app.getName() + platform + arch as salt.
   * Reproduce that here so we can still decrypt old key files.
   */
  private getLegacySalt(): string {
    let appName = 'personalflow';
    try {
      const { app: electronApp } = require('electron');
      appName = electronApp.getName();
    } catch {
      // headless
    }
    // Old code did: createHash('sha256').update(appName).update(platform).update(arch).digest()
    // We reproduce the same bytes by concatenating the same way.
    return `${appName}${process.platform}${process.arch}`;
  }

  // ---------------------------------------------------------------------------
  // Machine ID — hardware UUID (immutable)
  // ---------------------------------------------------------------------------

  /**
   * Returns the OS hardware UUID. This value is burned into the machine
   * and does NOT change across reboots, network changes, or OS updates.
   *
   * Cached after first call for performance.
   */
  getMachineId(): string {
    if (this.cachedMachineId) return this.cachedMachineId;

    let hwId: string;

    switch (process.platform) {
      case 'darwin': {
        // IOPlatformUUID — set in firmware, never changes.
        // Using execFileSync (no shell) to prevent command injection.
        const output = execFileSync(
          'ioreg',
          ['-rd1', '-c', 'IOPlatformExpertDevice'],
          { encoding: 'utf-8', timeout: 5000 }
        );
        const match = output.match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/);
        if (!match) throw new Error('Could not read IOPlatformUUID');
        hwId = match[1];
        break;
      }
      case 'linux': {
        // /etc/machine-id — created at OS install, survives reboots
        const idPath = fs.existsSync('/etc/machine-id')
          ? '/etc/machine-id'
          : '/var/lib/dbus/machine-id';
        hwId = fs.readFileSync(idPath, 'utf-8').trim();
        break;
      }
      case 'win32': {
        // MachineGuid from registry — set at install, survives reboots.
        // Using execFileSync (no shell) to prevent command injection.
        const output = execFileSync(
          'reg',
          [
            'query',
            'HKLM\\SOFTWARE\\Microsoft\\Cryptography',
            '/v',
            'MachineGuid',
          ],
          { encoding: 'utf-8', timeout: 5000 }
        );
        const match = output.match(/MachineGuid\s+REG_SZ\s+(.+)/);
        if (!match) throw new Error('Could not read MachineGuid');
        hwId = match[1].trim();
        break;
      }
      default:
        throw new Error(`Unsupported platform: ${process.platform}`);
    }

    this.cachedMachineId = createHash('sha256').update(hwId).digest('hex');
    logger.debug('Machine ID derived from hardware UUID');
    return this.cachedMachineId;
  }
}

// Export singleton instance
export const secureStorage = SecureStorageService.getInstance();
