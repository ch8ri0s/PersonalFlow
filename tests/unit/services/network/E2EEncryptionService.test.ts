// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock electron app and logger before importing the service
vi.mock('electron', () => ({
  app: {
    getName: vi.fn().mockReturnValue('personalflow'),
    getVersion: vi.fn().mockReturnValue('0.4.1'),
  },
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

// Mock SecureStorageService with a simple in-memory key-value store
const mockKeyStore = new Map<string, string>();
vi.mock('../../../../src/services/SecureStorageService', () => ({
  SecureStorageService: {
    getInstance: vi.fn().mockReturnValue({}),
  },
  secureStorage: {},
}));

// Mock fs and electron appSetup for SecureKeyStore
const mockFiles = new Map<string, string>();
vi.mock('fs', () => ({
  existsSync: vi.fn((p: string) => mockFiles.has(p)),
  writeFileSync: vi.fn((p: string, data: string) => mockFiles.set(p, data)),
  readFileSync: vi.fn((p: string) => {
    const content = mockFiles.get(p);
    if (!content) throw new Error('ENOENT');
    return Buffer.from(content);
  }),
  unlinkSync: vi.fn((p: string) => mockFiles.delete(p)),
  mkdirSync: vi.fn(),
  chmodSync: vi.fn(),
}));

vi.mock('../../../../src/electron/appSetup', () => ({
  paths: {
    userDataPath: '/tmp/test-personalflow',
    encryptionKeyPath: '/tmp/test-personalflow/.encryption.key',
  },
}));

import { E2EEncryptionService } from '../../../../src/services/kg/network/E2EEncryptionService';

describe('E2EEncryptionService', () => {
  let service: E2EEncryptionService;

  beforeEach(() => {
    mockKeyStore.clear();
    mockFiles.clear();
    service = new E2EEncryptionService();
  });

  describe('generateKeyPair', () => {
    it('returns a valid X25519 key pair', async () => {
      await service.initialize();
      const result = await service.generateKeyPair();

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.publicKey).toBeInstanceOf(Uint8Array);
      expect(result.data!.privateKey).toBeInstanceOf(Uint8Array);
      expect(result.data!.publicKey.length).toBe(32);
      expect(result.data!.privateKey.length).toBe(32);
    });

    it('generates different key pairs on each call', async () => {
      await service.initialize();
      const result1 = await service.generateKeyPair();
      const result2 = await service.generateKeyPair();

      expect(result1.data!.publicKey).not.toEqual(result2.data!.publicKey);
      expect(result1.data!.privateKey).not.toEqual(result2.data!.privateKey);
    });
  });

  describe('encryptCard / decryptCard round-trip', () => {
    it('encrypts and decrypts plaintext correctly', async () => {
      await service.initialize();
      const recipientKeyPair = (await service.generateKeyPair()).data!;
      const plaintext = 'Hello, this is a contact card with sensitive data!';

      const encryptResult = await service.encryptCard(
        recipientKeyPair.publicKey,
        plaintext
      );
      expect(encryptResult.success).toBe(true);
      expect(encryptResult.data).toBeDefined();
      expect(encryptResult.data!.ciphertext).toBeInstanceOf(Uint8Array);
      expect(encryptResult.data!.ephemeralPublicKey).toBeInstanceOf(Uint8Array);
      expect(encryptResult.data!.nonce).toBeInstanceOf(Uint8Array);

      const decryptResult = await service.decryptCard(
        encryptResult.data!.ephemeralPublicKey,
        encryptResult.data!.ciphertext,
        recipientKeyPair.privateKey
      );
      expect(decryptResult.success).toBe(true);
      expect(decryptResult.data).toBe(plaintext);
    });

    it('handles empty string plaintext', async () => {
      await service.initialize();
      const recipientKeyPair = (await service.generateKeyPair()).data!;

      const encryptResult = await service.encryptCard(
        recipientKeyPair.publicKey,
        ''
      );
      expect(encryptResult.success).toBe(true);

      const decryptResult = await service.decryptCard(
        encryptResult.data!.ephemeralPublicKey,
        encryptResult.data!.ciphertext,
        recipientKeyPair.privateKey
      );
      expect(decryptResult.success).toBe(true);
      expect(decryptResult.data).toBe('');
    });

    it('handles unicode plaintext', async () => {
      await service.initialize();
      const recipientKeyPair = (await service.generateKeyPair()).data!;
      const plaintext = 'Bonjour! Voici des caracteres speciaux: e, a, u, c';

      const encryptResult = await service.encryptCard(
        recipientKeyPair.publicKey,
        plaintext
      );
      const decryptResult = await service.decryptCard(
        encryptResult.data!.ephemeralPublicKey,
        encryptResult.data!.ciphertext,
        recipientKeyPair.privateKey
      );
      expect(decryptResult.data).toBe(plaintext);
    });

    it('each encryptCard call produces different ciphertext (ephemeral key)', async () => {
      await service.initialize();
      const recipientKeyPair = (await service.generateKeyPair()).data!;
      const plaintext = 'Same message encrypted twice';

      const result1 = await service.encryptCard(
        recipientKeyPair.publicKey,
        plaintext
      );
      const result2 = await service.encryptCard(
        recipientKeyPair.publicKey,
        plaintext
      );

      // Different ephemeral keys
      expect(result1.data!.ephemeralPublicKey).not.toEqual(
        result2.data!.ephemeralPublicKey
      );
      // Different ciphertext
      expect(result1.data!.ciphertext).not.toEqual(result2.data!.ciphertext);

      // But both decrypt to the same plaintext
      const decrypt1 = await service.decryptCard(
        result1.data!.ephemeralPublicKey,
        result1.data!.ciphertext,
        recipientKeyPair.privateKey
      );
      const decrypt2 = await service.decryptCard(
        result2.data!.ephemeralPublicKey,
        result2.data!.ciphertext,
        recipientKeyPair.privateKey
      );
      expect(decrypt1.data).toBe(plaintext);
      expect(decrypt2.data).toBe(plaintext);
    });

    it('fails to decrypt with wrong private key', async () => {
      await service.initialize();
      const recipientKeyPair = (await service.generateKeyPair()).data!;
      const wrongKeyPair = (await service.generateKeyPair()).data!;
      const plaintext = 'Secret message';

      const encryptResult = await service.encryptCard(
        recipientKeyPair.publicKey,
        plaintext
      );

      const decryptResult = await service.decryptCard(
        encryptResult.data!.ephemeralPublicKey,
        encryptResult.data!.ciphertext,
        wrongKeyPair.privateKey
      );
      expect(decryptResult.success).toBe(false);
      expect(decryptResult.error).toBeDefined();
    });
  });

  describe('hashIdentifier', () => {
    it('is deterministic (same input + salt -> same hash)', async () => {
      await service.initialize();
      const result1 = await service.hashIdentifier(
        'test@example.com',
        'salt123'
      );
      const result2 = await service.hashIdentifier(
        'test@example.com',
        'salt123'
      );

      expect(result1.success).toBe(true);
      expect(result2.success).toBe(true);
      expect(result1.data).toBe(result2.data);
    });

    it('returns a hex string', async () => {
      await service.initialize();
      const result = await service.hashIdentifier('test@example.com', 'salt');

      expect(result.success).toBe(true);
      expect(result.data).toMatch(/^[0-9a-f]{64}$/); // SHA-256 = 64 hex chars
    });

    it('differs for different salts', async () => {
      await service.initialize();
      const result1 = await service.hashIdentifier('test@example.com', 'salt1');
      const result2 = await service.hashIdentifier('test@example.com', 'salt2');

      expect(result1.data).not.toBe(result2.data);
    });

    it('normalizes input (lowercase, trim)', async () => {
      await service.initialize();
      const result1 = await service.hashIdentifier('Test@Example.COM', 'salt');
      const result2 = await service.hashIdentifier(
        '  test@example.com  ',
        'salt'
      );

      expect(result1.data).toBe(result2.data);
    });

    it('differs for different identifiers', async () => {
      await service.initialize();
      const result1 = await service.hashIdentifier('alice@example.com', 'salt');
      const result2 = await service.hashIdentifier('bob@example.com', 'salt');

      expect(result1.data).not.toBe(result2.data);
    });
  });

  describe('storePrivateKey / retrievePrivateKey round-trip', () => {
    it('stores and retrieves a private key', async () => {
      await service.initialize();
      const keyPair = (await service.generateKeyPair()).data!;
      const keyId = 'test-key-1';

      const storeResult = await service.storePrivateKey(
        keyId,
        keyPair.privateKey
      );
      expect(storeResult.success).toBe(true);

      const retrieveResult = await service.retrievePrivateKey(keyId);
      expect(retrieveResult.success).toBe(true);
      expect(retrieveResult.data).toBeInstanceOf(Uint8Array);
      expect(Array.from(retrieveResult.data!)).toEqual(
        Array.from(keyPair.privateKey)
      );
    });

    it('returns error for non-existent key', async () => {
      await service.initialize();
      const result = await service.retrievePrivateKey('non-existent');

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('deletePrivateKey removes the key', async () => {
      await service.initialize();
      const keyPair = (await service.generateKeyPair()).data!;
      const keyId = 'test-key-delete';

      await service.storePrivateKey(keyId, keyPair.privateKey);
      const deleteResult = await service.deletePrivateKey(keyId);
      expect(deleteResult.success).toBe(true);

      const retrieveResult = await service.retrievePrivateKey(keyId);
      expect(retrieveResult.success).toBe(false);
    });
  });

  describe('ServiceResult wrapping', () => {
    it('wraps all results in ServiceResult', async () => {
      await service.initialize();
      const result = await service.generateKeyPair();
      expect(result).toHaveProperty('success');
      expect(result).toHaveProperty('data');
    });
  });
});
