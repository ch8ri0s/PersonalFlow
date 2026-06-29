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
} from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { logger } from '../utils/logger';
import { paths } from '../config/applicationPaths';

// Salt constant — never change this or all existing keys become unreadable.
const SCRYPT_SALT = 'personalflow-db-key-v1';

/**
 * MCP server mode is read-only with respect to the encryption key.
 *
 * Background: an old MCP build (dist-mcp/services/SecureStorageService.js)
 * shipped with an unstable hostname-based machine ID derivation. When the
 * hostname changed (Bonjour name conflicts, network changes), MCP couldn't
 * decrypt the existing key file, fell through to generateEncryptionKey(),
 * and silently overwrote it with a brand-new random database key — which
 * permanently corrupted the encrypted database on disk.
 *
 * To make this class of bug impossible going forward, MCP mode now refuses
 * any write to the key file. Only the Electron main process is allowed to
 * generate, rotate, update, or delete the encryption key.
 */
function assertNotMcpMode(operation: string): void {
  if (process.env.PERSONALFLOW_MCP === '1') {
    throw new Error(
      `MCP server is read-only and cannot ${operation}. ` +
        'Only the Electron main process may write the encryption key. ' +
        'If the key file is unreadable, run the Electron app once to ' +
        'regenerate it from a stable derivation.'
    );
  }
}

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
    assertNotMcpMode('generate an encryption key');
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
    assertNotMcpMode('update the encryption key');
    await this.storeKeyInFile(key);
  }

  async rotateEncryptionKey(): Promise<Buffer> {
    assertNotMcpMode('rotate the encryption key');
    const newKey = randomBytes(32);
    await this.storeKeyInFile(newKey);
    logger.info('Rotated database encryption key');
    return newKey;
  }

  async deleteEncryptionKey(): Promise<boolean> {
    assertNotMcpMode('delete the encryption key');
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
    assertNotMcpMode('import an encryption key');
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
    // Defense in depth: even if a future caller forgets the public-API guard,
    // MCP mode must never write the key file.
    assertNotMcpMode('write the encryption key file');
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

  private async getKeyFromFile(): Promise<Buffer | null> {
    if (!fs.existsSync(this.keyPath)) {
      return null;
    }

    const raw = fs.readFileSync(this.keyPath);

    if (raw.length === 0 || raw[0] !== 0x7b) {
      logger.error(
        'Encryption key file is not in the expected JSON format. ' +
          'Delete encryption.key to generate a fresh key (requires database restore from backup).'
      );
      return null;
    }

    const data = JSON.parse(raw.toString('utf-8'));
    const machineKey = await this.getMachineKey();

    try {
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
    } catch {
      logger.error('Failed to decrypt encryption key file.');
      return null;
    }
  }

  // ---------------------------------------------------------------------------
  // Machine key derivation — hardware UUID + fixed salt (single derivation)
  // ---------------------------------------------------------------------------

  private getMachineKey(): Promise<Buffer> {
    const machineId = this.getMachineId();
    return new Promise((resolve, reject) => {
      const saltBuf = createHash('sha256').update(SCRYPT_SALT).digest();
      scrypt(machineId, saltBuf, 32, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
  }

  getMachineId(): string {
    if (this.cachedMachineId) return this.cachedMachineId;

    let hwId: string;

    switch (process.platform) {
      case 'darwin': {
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
        const idPath = fs.existsSync('/etc/machine-id')
          ? '/etc/machine-id'
          : '/var/lib/dbus/machine-id';
        hwId = fs.readFileSync(idPath, 'utf-8').trim();
        break;
      }
      case 'win32': {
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
    return this.cachedMachineId;
  }
}

// Export singleton instance
export const secureStorage = SecureStorageService.getInstance();
