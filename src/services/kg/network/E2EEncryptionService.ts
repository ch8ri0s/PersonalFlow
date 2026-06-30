// SPDX-License-Identifier: EUPL-1.2
/**
 * E2E Encryption Service
 * Handles X25519 key generation, secure storage, and encrypt/decrypt operations
 * for the PersonalFLOW network effect (blind matchmaker protocol).
 *
 * Crypto stack: X25519 ECDH (tweetnacl) + HKDF-SHA256 + AES-256-GCM (Web Crypto)
 * with ephemeral key pairs for forward secrecy.
 */

import nacl from 'tweetnacl';
import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { logger } from '../../../utils/logger';
import {
  createHash,
  randomBytes,
  scrypt,
  createCipheriv,
  createDecipheriv,
} from 'node:crypto';
import { app } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { paths } from '../../../config/applicationPaths';

export interface KeyPair {
  publicKey: Uint8Array;
  privateKey: Uint8Array;
}

export interface EncryptedPayload {
  ciphertext: Uint8Array;
  ephemeralPublicKey: Uint8Array;
  nonce: Uint8Array;
}

const HKDF_INFO = new TextEncoder().encode('PersonalFLOW-v1');
const AES_GCM_NONCE_LENGTH = 12;

export class E2EEncryptionService extends BaseService {
  private keyStorePath: string;

  constructor() {
    super('E2EEncryptionService');
    this.keyStorePath = path.join(
      path.dirname(paths.encryptionKeyPath),
      'e2e-keys'
    );
  }

  protected async initializeService(): Promise<void> {
    // Ensure key store directory exists
    if (!fs.existsSync(this.keyStorePath)) {
      fs.mkdirSync(this.keyStorePath, { recursive: true });
    }
  }

  /**
   * Generate a new X25519 key pair for Diffie-Hellman key exchange
   */
  async generateKeyPair(): Promise<ServiceResult<KeyPair>> {
    return this.withErrorHandling(async () => {
      const keyPair = nacl.box.keyPair();
      return {
        publicKey: keyPair.publicKey,
        privateKey: keyPair.secretKey,
      };
    }, 'generateKeyPair');
  }

  /**
   * Store a private key securely using encrypted file storage (AES-256-GCM, machine-derived key)
   */
  async storePrivateKey(
    keyId: string,
    privateKey: Uint8Array
  ): Promise<ServiceResult<void>> {
    return this.withErrorHandling(async () => {
      const machineKey = await this.getMachineKey();
      const iv = randomBytes(16);
      const cipher = createCipheriv('aes-256-gcm', machineKey, iv);

      const encrypted = Buffer.concat([
        cipher.update(Buffer.from(privateKey)),
        cipher.final(),
      ]);
      const authTag = cipher.getAuthTag();

      const data = {
        iv: iv.toString('hex'),
        authTag: authTag.toString('hex'),
        encrypted: encrypted.toString('hex'),
      };

      const filePath = this.keyFilePath(keyId);
      fs.writeFileSync(filePath, JSON.stringify(data));
      fs.chmodSync(filePath, 0o600);

      logger.debug(`Stored private key: ${keyId}`);
    }, 'storePrivateKey');
  }

  /**
   * Retrieve a previously stored private key
   */
  async retrievePrivateKey(keyId: string): Promise<ServiceResult<Uint8Array>> {
    return this.withErrorHandling(async () => {
      const filePath = this.keyFilePath(keyId);
      if (!fs.existsSync(filePath)) {
        throw new Error(`Private key not found: ${keyId}`);
      }

      const raw = fs.readFileSync(filePath);
      const data = JSON.parse(raw.toString('utf-8'));
      const machineKey = await this.getMachineKey();

      const decipher = createDecipheriv(
        'aes-256-gcm',
        machineKey,
        Buffer.from(data.iv, 'hex')
      );
      decipher.setAuthTag(Buffer.from(data.authTag, 'hex'));

      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(data.encrypted, 'hex')),
        decipher.final(),
      ]);

      return new Uint8Array(decrypted);
    }, 'retrievePrivateKey');
  }

  /**
   * Delete a stored private key (overwrites with random data before deletion)
   */
  async deletePrivateKey(keyId: string): Promise<ServiceResult<void>> {
    return this.withErrorHandling(async () => {
      const filePath = this.keyFilePath(keyId);
      if (fs.existsSync(filePath)) {
        // Overwrite with random data before deletion
        fs.writeFileSync(filePath, randomBytes(64).toString('hex'));
        fs.unlinkSync(filePath);
        logger.debug(`Deleted private key: ${keyId}`);
      }
    }, 'deletePrivateKey');
  }

  /**
   * Encrypt a contact card for a recipient using X25519 ECDH + HKDF-SHA256 + AES-256-GCM.
   * Uses an ephemeral key pair for forward secrecy (each call generates a new ephemeral key).
   */
  async encryptCard(
    recipientPublicKey: Uint8Array,
    plaintext: string
  ): Promise<ServiceResult<EncryptedPayload>> {
    return this.withErrorHandling(async () => {
      // Generate ephemeral key pair for forward secrecy
      const ephemeral = nacl.box.keyPair();

      // X25519 ECDH shared secret
      const sharedSecret = nacl.scalarMult(
        ephemeral.secretKey,
        recipientPublicKey
      );

      // Derive AES-256-GCM key via HKDF-SHA256
      const derivedKey = await this.deriveAesKey(sharedSecret);

      // AES-256-GCM encrypt
      const nonce = globalThis.crypto.getRandomValues(
        new Uint8Array(AES_GCM_NONCE_LENGTH)
      );
      const encoded = new TextEncoder().encode(plaintext);

      const encryptedBytes = new Uint8Array(
        await globalThis.crypto.subtle.encrypt(
          { name: 'AES-GCM', iv: nonce },
          derivedKey,
          encoded
        )
      );

      // Prepend nonce to ciphertext so decryptCard can extract it
      const ciphertextWithNonce = new Uint8Array(
        AES_GCM_NONCE_LENGTH + encryptedBytes.length
      );
      ciphertextWithNonce.set(nonce, 0);
      ciphertextWithNonce.set(encryptedBytes, AES_GCM_NONCE_LENGTH);

      return {
        ciphertext: ciphertextWithNonce,
        ephemeralPublicKey: ephemeral.publicKey,
        nonce,
      };
    }, 'encryptCard');
  }

  /**
   * Decrypt a contact card using the recipient's private key and the sender's ephemeral public key.
   * The nonce is extracted from the first 12 bytes of the ciphertext.
   */
  async decryptCard(
    ephemeralPublicKey: Uint8Array,
    ciphertext: Uint8Array,
    privateKey: Uint8Array
  ): Promise<ServiceResult<string>> {
    return this.withErrorHandling(async () => {
      // X25519 ECDH shared secret (reverse direction)
      const sharedSecret = nacl.scalarMult(privateKey, ephemeralPublicKey);

      // Derive the same AES key
      const derivedKey = await this.deriveAesKey(sharedSecret);

      // Extract nonce (first 12 bytes) and actual ciphertext
      const nonce = ciphertext.slice(0, AES_GCM_NONCE_LENGTH);
      const encryptedData = ciphertext.slice(AES_GCM_NONCE_LENGTH);

      const decrypted = await globalThis.crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: nonce },
        derivedKey,
        encryptedData
      );

      return new TextDecoder().decode(decrypted);
    }, 'decryptCard');
  }

  /**
   * Hash an identifier (email, phone) with a salt using SHA-256.
   * Normalizes input: lowercase + trim whitespace.
   */
  async hashIdentifier(
    identifier: string,
    salt: string
  ): Promise<ServiceResult<string>> {
    return this.withErrorHandling(async () => {
      const normalized = identifier.toLowerCase().trim();
      const data = new TextEncoder().encode(normalized + salt);

      const hashBuffer = await globalThis.crypto.subtle.digest('SHA-256', data);
      const hashArray = new Uint8Array(hashBuffer);

      return Array.from(hashArray)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }, 'hashIdentifier');
  }

  // --- Private helpers ---

  /**
   * Derive an AES-256-GCM key from a shared secret using HKDF-SHA256
   */
  private async deriveAesKey(sharedSecret: Uint8Array): Promise<CryptoKey> {
    const baseKey = await globalThis.crypto.subtle.importKey(
      'raw',
      new Uint8Array(sharedSecret),
      'HKDF',
      false,
      ['deriveKey']
    );

    return globalThis.crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: new Uint8Array(32),
        info: HKDF_INFO,
      },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  /**
   * Derive a machine-specific key for encrypting stored private keys
   */
  private getMachineKey(): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      let appName = 'personalflow';
      try {
        appName = app.getName();
      } catch {
        // headless mode
      }
      const machineId = this.getMachineId();
      const salt = createHash('sha256')
        .update(appName)
        .update('e2e-keys')
        .update(process.platform)
        .update(process.arch)
        .digest();

      scrypt(machineId, salt, 32, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
  }

  private getMachineId(): string {
    const userDataPath = paths.userDataPath;
    const parts = [
      process.platform,
      process.arch,
      require('node:os').hostname(),
      require('node:os').homedir(),
      userDataPath,
    ];
    return createHash('sha256').update(parts.join('|')).digest('hex');
  }

  private keyFilePath(keyId: string): string {
    // Sanitize keyId to prevent path traversal
    const safeId = keyId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(this.keyStorePath, `${safeId}.key`);
  }
}
