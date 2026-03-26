# Story 19.2: E2E Encryption Service & Key Management

Status: draft

## Story

As a developer,
I want an E2EEncryptionService that handles X25519 key generation, secure storage, and encrypt/decrypt operations,
So that all cryptographic operations are encapsulated in a tested, reusable service following existing patterns.

## Acceptance Criteria

1. **Given** the E2EEncryptionService extends BaseService **When** `generateKeyPair()` is called **Then** it returns an X25519 key pair using tweetnacl or @noble/curves

2. **Given** a generated key pair **When** `storePrivateKey(keyId, privateKey)` is called **Then** the private key is stored in platform Keychain via SecureStorageService (macOS Keychain / Windows DPAPI — NFR8) **And** only the key ID is returned for future reference

3. **Given** a recipient's public key and plaintext data **When** `encryptCard(recipientPublicKey, plaintext)` is called **Then** it returns ciphertext encrypted with X25519 + HKDF-SHA256 + AES-256-GCM using an ephemeral key pair for forward secrecy (NFR2)

4. **Given** ciphertext, sender's ephemeral public key, and the recipient's private key **When** `decryptCard(senderEphemeralPublicKey, ciphertext, privateKey)` is called **Then** it returns the original plaintext

5. **Given** an email or phone string and a salt **When** `hashIdentifier(identifier, salt)` is called **Then** it returns a SHA-256 hex digest (NFR15)

6. **Given** the service **When** unit tests run **Then** all encrypt/decrypt round-trips pass, key storage/retrieval works, and hash determinism is verified

## Tasks / Subtasks

- [ ] Task 1: Install cryptography dependencies (AC: #1, #3)
  - [ ] 1.1: Install `tweetnacl` and `tweetnacl-util` (or `@noble/curves` + `@noble/hashes`)
  - [ ] 1.2: Verify chosen library works in both Node.js (main process) and renderer context

- [ ] Task 2: Create E2EEncryptionService extending BaseService (AC: #1–#5)
  - [ ] 2.1: Create `src/services/kg/network/E2EEncryptionService.ts` extending BaseService
  - [ ] 2.2: Implement `generateKeyPair()` → X25519 key pair (publicKey: Uint8Array, privateKey: Uint8Array)
  - [ ] 2.3: Implement `storePrivateKey(keyId: string, privateKey: Uint8Array)` → delegates to SecureStorageService
  - [ ] 2.4: Implement `retrievePrivateKey(keyId: string)` → retrieves from SecureStorageService
  - [ ] 2.5: Implement `deletePrivateKey(keyId: string)` → removes from SecureStorageService

- [ ] Task 3: Implement E2E encryption (AC: #3, #4)
  - [ ] 3.1: Implement `encryptCard(recipientPublicKey: Uint8Array, plaintext: string)` using X25519 ECDH + HKDF-SHA256 + AES-256-GCM with ephemeral key pair
  - [ ] 3.2: Implement `decryptCard(ephemeralPublicKey: Uint8Array, ciphertext: Uint8Array, privateKey: Uint8Array)` — reverse of above
  - [ ] 3.3: Return `{ ciphertext: Uint8Array, ephemeralPublicKey: Uint8Array, nonce: Uint8Array }` from `encryptCard`
  - [ ] 3.4: Verify forward secrecy: each `encryptCard` call generates a new ephemeral key pair

- [ ] Task 4: Implement identifier hashing (AC: #5)
  - [ ] 4.1: Implement `hashIdentifier(identifier: string, salt: string)` using Web Crypto SHA-256
  - [ ] 4.2: Normalize input before hashing: lowercase, trim whitespace
  - [ ] 4.3: Return hex string digest

- [ ] Task 5: ServiceResult wrapping (AC: #1–#5)
  - [ ] 5.1: All public methods return `ServiceResult<T>` following existing PersonalFLOW patterns
  - [ ] 5.2: Catch crypto errors and wrap in ServiceResult error response with actionable messages

- [ ] Task 6: Test coverage (AC: #6)
  - [ ] 6.1: Unit test: `generateKeyPair()` returns valid X25519 key pair
  - [ ] 6.2: Unit test: `encryptCard` + `decryptCard` round-trip returns original plaintext
  - [ ] 6.3: Unit test: each `encryptCard` call produces different ciphertext (ephemeral key)
  - [ ] 6.4: Unit test: `hashIdentifier` is deterministic (same input + salt → same hash)
  - [ ] 6.5: Unit test: `hashIdentifier` differs for different salts
  - [ ] 6.6: Unit test: `storePrivateKey` / `retrievePrivateKey` round-trip via mocked SecureStorageService

## Dev Notes

### Cryptography Implementation

Use `tweetnacl` for simplicity (pure JS, works in both Electron contexts):

```typescript
import nacl from 'tweetnacl';
import { encodeUTF8, decodeUTF8 } from 'tweetnacl-util';

// X25519 ECDH key exchange
const ephemeral = nacl.box.keyPair();
const sharedSecret = nacl.scalarMult(ephemeral.secretKey, recipientPublicKey);

// HKDF-SHA256 to derive AES key (use Web Crypto API)
const derivedKey = await crypto.subtle.deriveKey(
  {
    name: 'HKDF',
    hash: 'SHA-256',
    salt: new Uint8Array(32),
    info: new TextEncoder().encode('PersonalFLOW-v1'),
  },
  await crypto.subtle.importKey('raw', sharedSecret, 'HKDF', false, [
    'deriveKey',
  ]),
  { name: 'AES-GCM', length: 256 },
  false,
  ['encrypt', 'decrypt']
);

// AES-256-GCM encrypt
const nonce = crypto.getRandomValues(new Uint8Array(12));
const ciphertext = await crypto.subtle.encrypt(
  { name: 'AES-GCM', iv: nonce },
  derivedKey,
  encodeUTF8(plaintext)
);
```

### SecureStorageService Integration

SecureStorageService already exists in the codebase for managing sensitive local data. Use its existing `store(key, value)` / `retrieve(key)` / `delete(key)` methods — do not reinvent.

### Naming Conventions

- Service file: `E2EEncryptionService.ts` (camelCase class name)
- Method names: camelCase (`generateKeyPair`, `encryptCard`, `hashIdentifier`)
- All methods return `Promise<ServiceResult<T>>`

### NFR References

- **NFR2**: X25519 + HKDF-SHA256 + AES-256-GCM with ephemeral keys for forward secrecy
- **NFR8**: Private key stored via SecureStorageService (macOS Keychain / Windows DPAPI) — never plain storage
- **NFR15**: SHA-256 for all hashing; tweetnacl or @noble/curves for encryption

### References

- [epics-network-effect.md — Story 19.2] — Full acceptance criteria source
- [docs/plans/2026-03-03-network-effect-blind-matchmaker-design.md] — Encryption design details
- [CLAUDE.md#Service Layer] — BaseService pattern and ServiceResult conventions
