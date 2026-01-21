# Database Encryption for PersonalFlow CRM

PersonalFlow supports SQLCipher database encryption using AES-256-CBC to protect your sensitive CRM data at rest.

## Features

- **AES-256-CBC encryption** via SQLCipher 4 (industry-standard encryption)
- **Secure key management** using platform-specific secure storage (Keychain on macOS, Credential Manager on Windows)
- **Automatic migration** from unencrypted to encrypted databases
- **Key rotation** support for periodic security updates
- **Transparent operation** - no code changes needed once enabled

## Quick Start

### Enable Encryption for New Installations

Add to your environment file (`.env.development.local` or `.env.production.local`):

```bash
DATABASE_ENCRYPTION=true
```

That's it! The next time you start PersonalFlow, it will create an encrypted database.

### Enable Encryption for Existing Databases

Run the encryption migration script:

```bash
npm run enable-encryption
```

This will:
1. Check your current database status
2. Create a backup of your unencrypted database
3. Migrate all data to an encrypted database
4. Update your configuration automatically

## Configuration Options

### Environment Variables

```bash
# Enable/disable encryption (default: false)
DATABASE_ENCRYPTION=true

# Migration behavior (default: AUTO)
# AUTO - Automatically migrate unencrypted databases
# PROMPT - Ask user before migrating
# SKIP - Never auto-migrate
DATABASE_ENCRYPTION_MIGRATION=AUTO

# Optional: Custom encryption key (32-byte hex string)
# If not set, a secure random key is generated
DATABASE_ENCRYPTION_KEY=your-64-character-hex-key
```

## Security Details

### Encryption Algorithm

PersonalFlow uses SQLCipher 4 with the following configuration:
- **Cipher**: AES-256-CBC
- **Key Derivation**: PBKDF2-HMAC-SHA512 with 256,000 iterations
- **Page Size**: 4096 bytes
- **HMAC**: SHA512 for authentication
- **Salt**: Random per-database

### Key Storage

Encryption keys are stored using platform-specific secure storage:

- **macOS**: Keychain Services
- **Windows**: Windows Credential Manager
- **Linux**: Secret Service API (libsecret)

When platform secure storage is unavailable, keys are encrypted using machine-specific identifiers and stored locally with restricted file permissions (0600).

### Key Management

#### Check Encryption Status

```bash
npm run encryption:status
```

Output:
```json
{
  "enabled": true,
  "encrypted": true,
  "algorithm": "AES-256-CBC (SQLCipher)",
  "keyPresent": true
}
```

#### Rotate Encryption Key

To change the encryption key (recommended periodically):

```javascript
// In your application code
const db = new MainDatabaseService();
await db.rekeyDatabase();
```

Or use the CLI:
```bash
npm run enable-encryption
# Choose "y" when asked about re-keying
```

#### Export/Import Keys

For backup purposes, you can export and import encryption keys:

```javascript
// Export key (returns base64 string)
const key = await db.exportEncryptionKey();
// Store this key securely!

// Import key
await db.importEncryptionKey(base64Key);
```

## Migration Process

When migrating an existing unencrypted database:

1. **Backup Creation**: Original database is backed up to `database.db.unencrypted.backup`
2. **Data Migration**: All tables, indexes, and triggers are copied to encrypted database
3. **Integrity Check**: Encrypted database is verified for consistency
4. **Atomic Swap**: Original is replaced with encrypted version
5. **Configuration Update**: Environment file is updated automatically

### Migration Performance

Migration speed depends on database size:
- 10 MB database: ~5-10 seconds
- 100 MB database: ~30-60 seconds
- 1 GB database: ~5-10 minutes

## Troubleshooting

### Database Won't Open After Enabling Encryption

**Problem**: "Failed to open database" or "file is not a database" errors

**Solution**:
1. Ensure `DATABASE_ENCRYPTION=true` is set in your environment
2. Check that the encryption key exists: `npm run encryption:status`
3. If key is missing, restore from backup or import the key

### Performance Impact

Encryption typically adds 5-15% overhead to database operations. To minimize impact:

1. Ensure sufficient RAM for SQLite page cache
2. Use SSD storage when possible
3. Consider adjusting cache size in MainDatabaseService:
   ```javascript
   db.pragma('cache_size = -128000'); // 128MB cache
   ```

### Lost Encryption Key

**WARNING**: If you lose your encryption key, the database CANNOT be recovered!

Prevention:
1. Always export and backup your key after enabling encryption
2. Store key backups in a secure password manager
3. Keep unencrypted backups until encryption is verified working

### Migrating Between Environments

When moving databases between development/production:

1. Export the encryption key from source environment
2. Copy the encrypted database file
3. Import the key in target environment
4. Verify with `npm run encryption:status`

## Security Best Practices

1. **Enable encryption** for all production deployments
2. **Rotate keys** every 90 days or after personnel changes
3. **Backup keys** securely (use password manager or HSM)
4. **Delete unencrypted backups** after verifying encryption works
5. **Monitor access** to database files and encryption keys
6. **Use strong passwords** if deriving keys from passwords
7. **Test recovery** procedures regularly

## API Reference

### MainDatabaseService Methods

```typescript
// Check if encryption is enabled
isEncryptionEnabled(): boolean

// Get encryption status details
getEncryptionStatus(): Promise<{
  enabled: boolean;
  encrypted: boolean;
  algorithm?: string;
  keyPresent?: boolean;
}>

// Re-key the database with new encryption key
rekeyDatabase(): Promise<void>

// Export encryption key for backup (base64)
exportEncryptionKey(): Promise<string | null>

// Import encryption key from backup
importEncryptionKey(base64Key: string): Promise<void>
```

### DatabaseEncryptionService Methods

```typescript
// Check if encryption is enabled via environment
static isEncryptionEnabled(): boolean

// Generate random 256-bit key
static generateRandomKey(): Buffer

// Derive key from password (PBKDF2)
static deriveKeyFromPassword(password: string, salt?: Buffer): Buffer

// Check if database file is encrypted
isDatabaseEncrypted(dbPath: string): Promise<boolean>

// Migrate unencrypted database to encrypted
migrateToEncrypted(
  sourcePath: string,
  targetPath: string,
  progressCallback?: (percent: number, message: string) => void
): Promise<void>
```

## Compliance

PersonalFlow's database encryption helps meet various compliance requirements:

- **GDPR**: Article 32 - Security of processing
- **HIPAA**: § 164.312(a)(2)(iv) - Encryption and decryption
- **PCI DSS**: Requirement 3.4 - Render PAN unreadable
- **SOC 2**: CC6.1 - Logical and physical access controls

Note: Encryption at rest is one component of a complete security program. Ensure you also implement appropriate access controls, encryption in transit, and security monitoring.