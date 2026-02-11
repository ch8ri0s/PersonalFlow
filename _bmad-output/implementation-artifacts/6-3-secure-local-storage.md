# Story 6.3: Secure Local Storage

Status: ready-for-dev

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a user,
I want my data encrypted and credentials stored securely,
so that my information is protected even if someone accesses my computer.

## Acceptance Criteria

**AC1: Database Encryption at Creation**
- **Given** the application is installed
- **When** the database is created
- **Then** it is encrypted using AES-256 or equivalent via SQLite encryption

**AC2: Secure OAuth Token Storage**
- **Given** I connect an integration (Gmail, etc.)
- **When** OAuth tokens are stored
- **Then** they are saved in the OS native keychain (macOS Keychain)
- **And** they are not stored in plain text anywhere

**AC3: Encryption Key Management**
- **Given** the app starts
- **When** it needs to access the database
- **Then** the encryption key is retrieved from the OS keychain
- **And** no encryption keys are hardcoded or stored in config files

**AC4: Encrypted Exports**
- **Given** I export my database or create a backup
- **When** the export completes
- **Then** the exported file remains encrypted

## Tasks / Subtasks

- [ ] Task 1: Backend - Initialize encrypted database on first run (AC: #1)
  - [ ] 1.1: Modify DatabaseService initialization to check for existing database
  - [ ] 1.2: Generate random 256-bit encryption key using crypto.randomBytes(32)
  - [ ] 1.3: Store encryption key in macOS Keychain using keytar with service name "PersonalFlow"
  - [ ] 1.4: Create encrypted database using better-sqlite3-multiple-ciphers
  - [ ] 1.5: Set PRAGMA cipher='sqlcipher' and PRAGMA kdf_iter=256000
  - [ ] 1.6: Add database initialization tests

- [ ] Task 2: Backend - Secure credential storage service (AC: #2, #3)
  - [ ] 2.1: Create SecureCredentialService using keytar for all credential operations
  - [ ] 2.2: Implement storeCredential(service, account, value) method
  - [ ] 2.3: Implement getCredential(service, account) method
  - [ ] 2.4: Implement deleteCredential(service, account) method
  - [ ] 2.5: Use service name pattern: "PersonalFlow-{integration}" (e.g., "PersonalFlow-Gmail")
  - [ ] 2.6: Add error handling for keychain access denied scenarios

- [ ] Task 3: Integration - Migrate existing OAuth storage to secure storage (AC: #2)
  - [ ] 3.1: Identify all places where OAuth tokens are currently stored
  - [ ] 3.2: Replace plain-text storage with SecureCredentialService calls
  - [ ] 3.3: Update Gmail integration to use secure credential storage
  - [ ] 3.4: Update Mac Contacts integration (future) to use secure storage
  - [ ] 3.5: Add migration script to move existing tokens to keychain

- [ ] Task 4: Backend - Database key retrieval and unlocking (AC: #3)
  - [ ] 4.1: Modify DatabaseService startup to retrieve encryption key from keychain
  - [ ] 4.2: Open database with retrieved encryption key
  - [ ] 4.3: Handle missing key scenario (corrupted keychain, first run on new machine)
  - [ ] 4.4: Add fallback mechanism for key recovery
  - [ ] 4.5: Ensure NO keys are logged or exposed in error messages

- [ ] Task 5: Backend - Secure export functionality (AC: #4)
  - [ ] 5.1: Verify that database.backup() preserves encryption
  - [ ] 5.2: Add exportEncryptedDatabase() method to DatabaseService
  - [ ] 5.3: Warn user that exported file is encrypted with same key
  - [ ] 5.4: Optionally allow export with user-provided different key
  - [ ] 5.5: Add IPC handler for secure export

- [ ] Task 6: Testing (AC: All)
  - [ ] 6.1: Unit test encryption key generation (verify 256-bit randomness)
  - [ ] 6.2: Unit test keychain storage and retrieval
  - [ ] 6.3: Integration test database creation with encryption
  - [ ] 6.4: Integration test database unlock with correct key
  - [ ] 6.5: Integration test database unlock fails with wrong key
  - [ ] 6.6: Test OAuth token secure storage flow
  - [ ] 6.7: Manual test on clean macOS system (no existing keychain entry)

## Dev Notes

### Architecture Patterns

**Database Encryption Implementation:**
```typescript
// Backend: src/services/DatabaseService.ts
import Database from 'better-sqlite3-multiple-ciphers';
import * as crypto from 'crypto';
import * as keytar from 'keytar';
import * as path from 'path';
import { app } from 'electron';

const SERVICE_NAME = 'PersonalFlow';
const KEY_ACCOUNT = 'database-encryption-key';

async initializeDatabase(): Promise<Database.Database> {
  const dbPath = path.join(app.getPath('userData'), 'personalflow.db');
  const keyExists = await this.doesEncryptionKeyExist();
  
  if (!keyExists) {
    // First-time initialization - generate and store key
    const encryptionKey = crypto.randomBytes(32).toString('hex'); // 256-bit key as hex
    await keytar.setPassword(SERVICE_NAME, KEY_ACCOUNT, encryptionKey);
  }
  
  // Retrieve encryption key from keychain
  const encryptionKey = await keytar.getPassword(SERVICE_NAME, KEY_ACCOUNT);
  if (!encryptionKey) {
    throw new Error('Encryption key not found in keychain');
  }
  
  // Open encrypted database
  const db = new Database(dbPath);
  db.pragma(`key = '${encryptionKey}'`); // Apply encryption key
  db.pragma('cipher = "sqlcipher"');
  db.pragma('kdf_iter = 256000'); // PBKDF2 iterations
  
  // Verify database is accessible (will throw if key is wrong)
  db.prepare('SELECT count(*) FROM sqlite_master').get();
  
  return db;
}
```

**Secure Credential Service Pattern:**
```typescript
// Backend: src/services/SecureCredentialService.ts
import * as keytar from 'keytar';

export class SecureCredentialService {
  private readonly servicePrefix = 'PersonalFlow';

  async storeCredential(integration: string, account: string, token: string): Promise<void> {
    const service = `${this.servicePrefix}-${integration}`;
    await keytar.setPassword(service, account, token);
  }

  async getCredential(integration: string, account: string): Promise<string | null> {
    const service = `${this.servicePrefix}-${integration}`;
    return await keytar.getPassword(service, account);
  }

  async deleteCredential(integration: string, account: string): Promise<boolean> {
    const service = `${this.servicePrefix}-${integration}`;
    return await keytar.deletePassword(service, account);
  }

  // List all credentials for an integration
  async listCredentials(integration: string): Promise<Array<{ account: string }>> {
    const service = `${this.servicePrefix}-${integration}`;
    const credentials = await keytar.findCredentials(service);
    return credentials.map(c => ({ account: c.account }));
  }
}
```

**Naming Conventions:**
- Backend: `encryption_key`, `service_name`, `credential_value` (snake_case)
- Frontend: `encryptionKey`, `serviceName`, `credentialValue` (camelCase)
- No frontend access to raw credentials - all handled in main process

### Security Best Practices

**🔒 CRITICAL SECURITY REQUIREMENTS:**

1. **Never log encryption keys or sensitive credentials**
   - Not in console.log, not in error messages, not in debug logs
   - Use `[REDACTED]` placeholder when logging credential-related operations

2. **Never store keys in plain text**
   - No .env files with keys
   - No config.json with keys
   - No hardcoded keys in source code
   - ALWAYS use OS credential store (keytar)

3. **Use strong encryption parameters**
   - 256-bit keys (32 bytes)
   - SQLCipher with PBKDF2
   - kdf_iter = 256000 (recommended for SQLCipher 4.x)

4. **Handle keychain access denial gracefully**
   - User might deny keychain access on macOS
   - Show clear error message: "PersonalFlow needs keychain access to protect your data"
   - Provide instructions for granting access in System Preferences

5. **Key rotation is NOT in scope for this story**
   - Once key is generated, it's used for lifetime of database
   - Key rotation would require re-encrypting entire database (future enhancement)

**SQLCipher Configuration:**
```typescript
// Recommended SQLCipher settings for PersonalFlow
db.pragma('cipher = "sqlcipher"');
db.pragma('kdf_iter = 256000');        // PBKDF2 iterations
db.pragma('cipher_page_size = 4096');  // Page size in bytes
db.pragma('cipher_use_hmac = ON');     // Enable HMAC
```

### Migration Considerations

**If database already exists unencrypted:**

1. **Check for existing unencrypted database** on app start
2. **If found, prompt user**: "Would you like to encrypt your database?"
3. **Migration process:**
   - Create temporary encrypted database
   - Copy all data from old → new
   - Verify data integrity
   - Replace old database with encrypted version
   - Delete unencrypted backup after user confirmation

**Migration Script Outline:**
```typescript
async migrateToEncryptedDatabase(oldDbPath: string): Promise<void> {
  // 1. Backup old database
  const backupPath = `${oldDbPath}.backup`;
  await fs.promises.copyFile(oldDbPath, backupPath);
  
  // 2. Create new encrypted database
  const encryptedDb = await this.createEncryptedDatabase();
  
  // 3. Attach old database
  encryptedDb.exec(`ATTACH DATABASE '${oldDbPath}' AS old_db KEY ''`);
  
  // 4. Copy all tables
  const tables = ['entities', 'relations', 'observations'];
  for (const table of tables) {
    encryptedDb.exec(`INSERT INTO main.${table} SELECT * FROM old_db.${table}`);
  }
  
  // 5. Detach and verify
  encryptedDb.exec('DETACH DATABASE old_db');
  const count = encryptedDb.prepare('SELECT count(*) FROM entities').get();
  
  // 6. Replace old database
  await fs.promises.rename(oldDbPath, `${oldDbPath}.old`);
  // New encrypted DB is already at correct path
  
  console.log('Migration to encrypted database complete');
}
```

### OAuth Token Storage

**Current OAuth flow (to be updated):**
- Gmail OAuth tokens currently might be stored in database or config file
- This story moves ALL OAuth tokens to OS keychain

**Service naming convention:**
```
Service: PersonalFlow-Gmail
Account: user@gmail.com
Value: { access_token, refresh_token, expiry }
```

**Updated Gmail Integration:**
```typescript
// src/services/integrations/GmailService.ts
async storeOAuthTokens(email: string, tokens: OAuthTokens): Promise<void> {
  await this.credentialService.storeCredential(
    'Gmail',
    email,
    JSON.stringify(tokens)
  );
}

async getOAuthTokens(email: string): Promise<OAuthTokens | null> {
  const tokenString = await this.credentialService.getCredential('Gmail', email);
  return tokenString ? JSON.parse(tokenString) : null;
}
```

### Error Handling

**Common failure scenarios:**

1. **Keychain access denied (macOS)**
   - Error: "User denied keychain access"
   - Solution: Show instructions for System Preferences → Security & Privacy

2. **Encryption key not found**
   - Error: "Database encryption key missing from keychain"
   - Solution: Offer to regenerate key (will lose access to existing database)

3. **Wrong encryption key**
   - Error: "Failed to unlock database - file is not a database"
   - Solution: Key might be corrupted; offer database recovery options

4. **Keytar not available (Linux without libsecret)**
   - Error: "Secure credential storage unavailable"
   - Fallback: Store in encrypted database settings table (less secure but workable)

### Testing Standards

**Unit Tests Required (>80% coverage):**
- Key generation produces 256-bit random keys
- Keychain storage and retrieval works correctly
- Database opens successfully with correct key
- Database open fails with incorrect key
- OAuth tokens stored and retrieved securely

**Integration Tests:**
- Full database initialization flow on fresh install
- Encryption key retrieval and database unlock
- OAuth token storage in integration flow
- Export preserves encryption

**Manual Testing Checklist:**
- [ ] Fresh install creates encrypted database
- [ ] Encryption key stored in macOS Keychain Access (verify manually)
- [ ] App reopens successfully using stored key
- [ ] Gmail OAuth tokens stored securely (not in plain text)
- [ ] Exported database remains encrypted
- [ ] No keys visible in logs or error messages

### Project Structure Notes

**New Files to Create:**
```
src/services/SecureCredentialService.ts
src/services/SecureCredentialService.test.ts
```

**Files to Modify:**
```
src/services/DatabaseService.ts (add encryption initialization)
src/services/integrations/GmailService.ts (use SecureCredentialService)
src/electron/main.ts (ensure keytar is available)
```

**Dependencies (verify in package.json):**
```json
{
  "dependencies": {
    "better-sqlite3-multiple-ciphers": "^9.2.1",
    "keytar": "^7.9.0"
  }
}
```

### References

- [NFR-S1: All data at rest encrypted using SQLite encryption (AES-256) - _bmad-output/planning-artifacts/epics.md](../_bmad-output/planning-artifacts/epics.md)
- [NFR-S2: Encryption keys managed through OS native credential store - _bmad-output/planning-artifacts/epics.md](../_bmad-output/planning-artifacts/epics.md)
- [NFR-S3: OAuth tokens stored in OS credential store with scoped permissions - _bmad-output/planning-artifacts/epics.md](../_bmad-output/planning-artifacts/epics.md)
- [Story 6.2: View Encryption Status - 6-2-view-encryption-status.md](6-2-view-encryption-status.md)
- [Epic 6: Privacy, Security & Data Sovereignty - _bmad-output/planning-artifacts/epics.md#Epic-6](_bmad-output/planning-artifacts/epics.md)

## Dev Agent Record

### Agent Model Used

Claude Sonnet 4.5 (claude-sonnet-4-5-20250929)

### Completion Notes List

- Comprehensive encryption implementation guide created
- Security best practices clearly documented with examples
- Migration path for existing unencrypted databases included
- OAuth token storage pattern defined
- Error handling scenarios documented
- All NFRs (NFR-S1, NFR-S2, NFR-S3) addressed

### File List

_To be filled during implementation_
