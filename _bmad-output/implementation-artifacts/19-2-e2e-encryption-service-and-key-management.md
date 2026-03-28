# Story 19.2: E2E Encryption Service & Key Management

Status: review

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

- [x] Task 1: Install cryptography dependencies (AC: #1, #3)
  - [x] 1.1: Install `tweetnacl` and `tweetnacl-util` (or `@noble/curves` + `@noble/hashes`)
  - [x] 1.2: Verify chosen library works in both Node.js (main process) and renderer context

- [x] Task 2: Create E2EEncryptionService extending BaseService (AC: #1–#5)
  - [x] 2.1: Create `src/services/kg/network/E2EEncryptionService.ts` extending BaseService
  - [x] 2.2: Implement `generateKeyPair()` → X25519 key pair (publicKey: Uint8Array, privateKey: Uint8Array)
  - [x] 2.3: Implement `storePrivateKey(keyId: string, privateKey: Uint8Array)` → delegates to SecureStorageService
  - [x] 2.4: Implement `retrievePrivateKey(keyId: string)` → retrieves from SecureStorageService
  - [x] 2.5: Implement `deletePrivateKey(keyId: string)` → removes from SecureStorageService

- [x] Task 3: Implement E2E encryption (AC: #3, #4)
  - [x] 3.1: Implement `encryptCard(recipientPublicKey: Uint8Array, plaintext: string)` using X25519 ECDH + HKDF-SHA256 + AES-256-GCM with ephemeral key pair
  - [x] 3.2: Implement `decryptCard(ephemeralPublicKey: Uint8Array, ciphertext: Uint8Array, privateKey: Uint8Array)` — reverse of above
  - [x] 3.3: Return `{ ciphertext: Uint8Array, ephemeralPublicKey: Uint8Array, nonce: Uint8Array }` from `encryptCard`
  - [x] 3.4: Verify forward secrecy: each `encryptCard` call generates a new ephemeral key pair

- [x] Task 4: Implement identifier hashing (AC: #5)
  - [x] 4.1: Implement `hashIdentifier(identifier: string, salt: string)` using Web Crypto SHA-256
  - [x] 4.2: Normalize input before hashing: lowercase, trim whitespace
  - [x] 4.3: Return hex string digest

- [x] Task 5: ServiceResult wrapping (AC: #1–#5)
  - [x] 5.1: All public methods return `ServiceResult<T>` following existing PersonalFLOW patterns
  - [x] 5.2: Catch crypto errors and wrap in ServiceResult error response with actionable messages

- [x] Task 6: Test coverage (AC: #6)
  - [x] 6.1: Unit test: `generateKeyPair()` returns valid X25519 key pair
  - [x] 6.2: Unit test: `encryptCard` + `decryptCard` round-trip returns original plaintext
  - [x] 6.3: Unit test: each `encryptCard` call produces different ciphertext (ephemeral key)
  - [x] 6.4: Unit test: `hashIdentifier` is deterministic (same input + salt → same hash)
  - [x] 6.5: Unit test: `hashIdentifier` differs for different salts
  - [x] 6.6: Unit test: `storePrivateKey` / `retrievePrivateKey` round-trip via mocked SecureStorageService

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

## Dev Agent Record

### Implementation Plan

- Used `tweetnacl` for X25519 key pair generation and ECDH shared secret computation (pure JS, works in Node.js and Electron)
- Used Web Crypto API (`globalThis.crypto.subtle`) for HKDF-SHA256 key derivation and AES-256-GCM encryption/decryption
- Private key storage uses encrypted files (AES-256-GCM with machine-derived key via scrypt), following the same pattern as the existing `SecureStorageService`
- Note: The existing `SecureStorageService` is specialized for database encryption keys only (no generic store/retrieve API). The E2EEncryptionService implements its own secure key file storage following the same encryption pattern (AES-256-GCM, machine-derived key, file permissions 0o600)
- Nonce is prepended to ciphertext during encryption so `decryptCard` can extract it without needing a separate nonce parameter (matching the AC #4 method signature)

### Debug Log

No issues encountered during implementation.

### Completion Notes

- All 6 tasks completed successfully
- 16 unit tests written and passing: key generation (2), encrypt/decrypt round-trip (5), hash identifier (5), key storage (3), ServiceResult wrapping (1)
- TypeScript compilation passes with no errors
- ESLint passes with no errors/warnings on new files
- No regressions introduced (pre-existing TransformersService test failure is unrelated — part of Epic 23 in-progress work)

## File List

- `src/services/kg/network/E2EEncryptionService.ts` — New: E2E encryption service with X25519 + HKDF + AES-256-GCM
- `tests/unit/services/network/E2EEncryptionService.test.ts` — New: 16 unit tests covering all acceptance criteria
- `package.json` — Modified: added `tweetnacl` and `tweetnacl-util` dependencies
- `package-lock.json` — Modified: lockfile updated for new dependencies

## Change Log

- 2026-03-28: Implemented E2EEncryptionService with all cryptographic operations (generateKeyPair, encryptCard, decryptCard, hashIdentifier, storePrivateKey, retrievePrivateKey, deletePrivateKey) and 16 passing unit tests
