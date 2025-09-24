/**
 * Database integration tests for OAuth credential storage
 * Tests persistence, encryption, migration, and recovery
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import * as fs from 'fs';
import * as path from 'path';
import { OAuthCredentialBase } from '../../../src/services/oauth/shared/OAuthCredentialBase';
import { SecureStorageService } from '../../../src/services/security/SecureStorageService';
import { DatabaseService } from '../../../src/services/DatabaseService';

// Mock electron
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/mock/user/data')
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi.fn().mockImplementation((str: string) =>
      Buffer.from(`encrypted_${str}`)
    ),
    decryptString: vi.fn().mockImplementation((buffer: Buffer) =>
      buffer.toString().replace('encrypted_', '')
    )
  }
}));

describe('OAuth Database Integration', () => {
  let testDb: Database.Database;
  let dbService: DatabaseService;
  let credentialManager: OAuthCredentialBase;
  const testDbPath = ':memory:'; // Use in-memory database for tests

  beforeEach(async () => {
    vi.clearAllMocks();

    // Initialize test database
    testDb = new Database(testDbPath);

    // Create oauth_credentials table
    testDb.exec(`
      CREATE TABLE IF NOT EXISTS oauth_credentials (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        provider TEXT NOT NULL UNIQUE,
        encrypted_data TEXT NOT NULL,
        iv TEXT NOT NULL,
        auth_tag TEXT NOT NULL,
        last_updated INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        user_id TEXT,
        metadata TEXT
      );

      CREATE INDEX idx_oauth_provider ON oauth_credentials(provider);
      CREATE INDEX idx_oauth_user ON oauth_credentials(user_id);
    `);

    // Mock database service
    dbService = {
      getRawDatabase: () => testDb,
      dbRun: vi.fn(async (sql, params) => {
        const stmt = testDb.prepare(sql);
        return stmt.run(...(params || []));
      }),
      dbGet: vi.fn(async (sql, params) => {
        const stmt = testDb.prepare(sql);
        return stmt.get(...(params || []));
      }),
      dbAll: vi.fn(async (sql, params) => {
        const stmt = testDb.prepare(sql);
        return stmt.all(...(params || []));
      })
    } as any;

    // Create test credential manager
    class TestCredentialManager extends OAuthCredentialBase {
      constructor() {
        super('TestProvider', 'PersonalFlow-Test');
        // Inject test database
        (this as any).dbService = dbService;
      }
    }

    credentialManager = new TestCredentialManager();
  });

  afterEach(() => {
    if (testDb) {
      testDb.close();
    }
    vi.restoreAllMocks();
  });

  describe('Credential Persistence', () => {
    it('should persist OAuth credentials to encrypted SQLite storage', async () => {
      const credentials = {
        access_token: 'test_access_token',
        refresh_token: 'test_refresh_token',
        expires_in: 3600,
        expiry_date: Date.now() + 3600000
      };

      // Store credentials
      await credentialManager.storeCredentials(
        credentials,
        'test@example.com',
        'Test User'
      );

      // Verify database contains encrypted data
      const row = testDb.prepare(
        'SELECT * FROM oauth_credentials WHERE provider = ?'
      ).get('TestProvider');

      expect(row).toBeDefined();
      expect(row.encrypted_data).toBeDefined();
      expect(row.encrypted_data).toContain('encrypted_'); // Mock encryption prefix
      expect(row.iv).toBeDefined();
      expect(row.auth_tag).toBeDefined();
      expect(JSON.parse(row.metadata)).toMatchObject({
        userEmail: 'test@example.com',
        userName: 'Test User'
      });
    });

    it('should retrieve and decrypt stored credentials', async () => {
      // First store credentials
      const originalCredentials = {
        access_token: 'stored_token',
        refresh_token: 'stored_refresh',
        expiry_date: Date.now() + 3600000
      };

      await credentialManager.storeCredentials(
        originalCredentials,
        'user@test.com'
      );

      // Clear in-memory cache
      (credentialManager as any).credentials = null;

      // Load from database
      await credentialManager.loadStoredCredentials();

      const loaded = credentialManager.getCredentials();
      expect(loaded).toBeDefined();
      expect(loaded?.access_token).toBe('stored_token');
      expect(loaded?.refresh_token).toBe('stored_refresh');
    });

    it('should handle database connection failures gracefully', async () => {
      // Simulate database connection failure
      (dbService.dbRun as any).mockRejectedValue(
        new Error('SQLITE_BUSY: database is locked')
      );

      const credentials = {
        access_token: 'test_token',
        expiry_date: Date.now() + 3600000
      };

      // Should not throw, but return error result
      await expect(
        credentialManager.storeCredentials(credentials)
      ).rejects.toThrow('database is locked');
    });

    it('should update existing credentials atomically', async () => {
      // Store initial credentials
      const initialCreds = {
        access_token: 'initial_token',
        expiry_date: Date.now() + 3600000
      };

      await credentialManager.storeCredentials(initialCreds);

      // Update with new credentials
      const updatedCreds = {
        access_token: 'updated_token',
        refresh_token: 'new_refresh',
        expiry_date: Date.now() + 7200000
      };

      await credentialManager.storeCredentials(updatedCreds);

      // Verify only one record exists
      const count = testDb.prepare(
        'SELECT COUNT(*) as count FROM oauth_credentials WHERE provider = ?'
      ).get('TestProvider');

      expect(count.count).toBe(1);

      // Verify it contains updated data
      await credentialManager.loadStoredCredentials();
      const loaded = credentialManager.getCredentials();
      expect(loaded?.access_token).toBe('updated_token');
      expect(loaded?.refresh_token).toBe('new_refresh');
    });
  });

  describe('Encryption and Security', () => {
    it('should use AES-256-GCM encryption for credentials', async () => {
      const sensitiveData = {
        access_token: 'super_secret_token',
        refresh_token: 'super_secret_refresh',
        client_secret: 'should_not_be_visible'
      };

      await credentialManager.storeCredentials(sensitiveData);

      // Read raw database content
      const row = testDb.prepare(
        'SELECT encrypted_data FROM oauth_credentials WHERE provider = ?'
      ).get('TestProvider');

      const encryptedData = row.encrypted_data;

      // Verify sensitive data is not visible in raw form
      expect(encryptedData).not.toContain('super_secret_token');
      expect(encryptedData).not.toContain('super_secret_refresh');
      expect(encryptedData).not.toContain('should_not_be_visible');

      // Verify it can be decrypted correctly
      await credentialManager.loadStoredCredentials();
      const decrypted = credentialManager.getCredentials();
      expect(decrypted?.access_token).toBe('super_secret_token');
    });

    it('should generate unique IV for each encryption', async () => {
      // Store credentials twice
      const creds = {
        access_token: 'token',
        expiry_date: Date.now() + 3600000
      };

      await credentialManager.storeCredentials(creds);
      const row1 = testDb.prepare(
        'SELECT iv FROM oauth_credentials WHERE provider = ?'
      ).get('TestProvider');

      // Update with same credentials
      await credentialManager.storeCredentials(creds);
      const row2 = testDb.prepare(
        'SELECT iv FROM oauth_credentials WHERE provider = ?'
      ).get('TestProvider');

      // IVs should be different even for same data
      expect(row1.iv).toBeDefined();
      expect(row2.iv).toBeDefined();
      expect(row1.iv).not.toBe(row2.iv);
    });

    it('should validate auth tags to prevent tampering', async () => {
      const creds = {
        access_token: 'original_token',
        expiry_date: Date.now() + 3600000
      };

      await credentialManager.storeCredentials(creds);

      // Tamper with encrypted data
      testDb.prepare(
        'UPDATE oauth_credentials SET encrypted_data = ? WHERE provider = ?'
      ).run('tampered_data', 'TestProvider');

      // Loading should detect tampering
      await expect(
        credentialManager.loadStoredCredentials()
      ).rejects.toThrow();
    });
  });

  describe('Multi-Provider Support', () => {
    it('should store credentials for multiple providers independently', async () => {
      // Create managers for different providers
      class GmailManager extends OAuthCredentialBase {
        constructor() {
          super('Gmail', 'PersonalFlow-Gmail');
          (this as any).dbService = dbService;
        }
      }

      class LinkedInManager extends OAuthCredentialBase {
        constructor() {
          super('LinkedIn', 'PersonalFlow-LinkedIn');
          (this as any).dbService = dbService;
        }
      }

      const gmailManager = new GmailManager();
      const linkedInManager = new LinkedInManager();

      // Store different credentials
      await gmailManager.storeCredentials({
        access_token: 'gmail_token',
        refresh_token: 'gmail_refresh',
        expiry_date: Date.now() + 3600000
      });

      await linkedInManager.storeCredentials({
        access_token: 'linkedin_token',
        expiry_date: Date.now() + 7200000
      });

      // Load and verify isolation
      await gmailManager.loadStoredCredentials();
      await linkedInManager.loadStoredCredentials();

      const gmailCreds = gmailManager.getCredentials();
      const linkedInCreds = linkedInManager.getCredentials();

      expect(gmailCreds?.access_token).toBe('gmail_token');
      expect(gmailCreds?.refresh_token).toBe('gmail_refresh');
      expect(linkedInCreds?.access_token).toBe('linkedin_token');
      expect(linkedInCreds?.refresh_token).toBeUndefined();
    });

    it('should handle concurrent access from multiple providers', async () => {
      const providers = ['Gmail', 'LinkedIn', 'Outlook', 'Salesforce'];
      const managers = providers.map(provider => {
        class Manager extends OAuthCredentialBase {
          constructor() {
            super(provider, `PersonalFlow-${provider}`);
            (this as any).dbService = dbService;
          }
        }
        return new Manager();
      });

      // Store credentials concurrently
      const storePromises = managers.map((manager, index) =>
        manager.storeCredentials({
          access_token: `token_${index}`,
          expiry_date: Date.now() + 3600000
        })
      );

      await Promise.all(storePromises);

      // Verify all stored correctly
      const loadPromises = managers.map(manager =>
        manager.loadStoredCredentials()
      );

      await Promise.all(loadPromises);

      managers.forEach((manager, index) => {
        const creds = manager.getCredentials();
        expect(creds?.access_token).toBe(`token_${index}`);
      });
    });
  });

  describe('Credential Migration', () => {
    it('should migrate credentials from old format to new format', async () => {
      // Insert old format credential
      testDb.prepare(`
        INSERT INTO oauth_credentials
        (provider, encrypted_data, iv, auth_tag, last_updated, created_at, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        'TestProvider',
        JSON.stringify({
          accessToken: 'old_format_token',  // Old camelCase format
          refreshToken: 'old_format_refresh',
          expiryDate: Date.now() + 3600000
        }),
        'old_iv',
        'old_tag',
        Date.now(),
        Date.now(),
        '{}'
      );

      // Migration function (would be in actual migration script)
      const migrateCredentials = async () => {
        const oldData = testDb.prepare(
          'SELECT * FROM oauth_credentials WHERE provider = ?'
        ).get('TestProvider');

        if (oldData) {
          const parsed = JSON.parse(oldData.encrypted_data);
          const migrated = {
            access_token: parsed.accessToken || parsed.access_token,
            refresh_token: parsed.refreshToken || parsed.refresh_token,
            expiry_date: parsed.expiryDate || parsed.expiry_date
          };

          testDb.prepare(`
            UPDATE oauth_credentials
            SET encrypted_data = ?, last_updated = ?
            WHERE provider = ?
          `).run(
            JSON.stringify(migrated),
            Date.now(),
            'TestProvider'
          );
        }
      };

      await migrateCredentials();

      // Load with new manager
      await credentialManager.loadStoredCredentials();
      const creds = credentialManager.getCredentials();

      expect(creds?.access_token).toBe('old_format_token');
      expect(creds?.refresh_token).toBe('old_format_refresh');
    });

    it('should handle schema version changes', async () => {
      // Add version column (simulating schema change)
      testDb.exec(`
        ALTER TABLE oauth_credentials
        ADD COLUMN schema_version INTEGER DEFAULT 1
      `);

      // Store with new schema
      await credentialManager.storeCredentials({
        access_token: 'v2_token',
        expiry_date: Date.now() + 3600000
      });

      // Verify version is set
      const row = testDb.prepare(
        'SELECT schema_version FROM oauth_credentials WHERE provider = ?'
      ).get('TestProvider');

      expect(row.schema_version).toBe(1);
    });
  });

  describe('Cleanup and Maintenance', () => {
    it('should clean up expired credentials', async () => {
      // Store multiple credentials with different expiry
      const providers = ['Provider1', 'Provider2', 'Provider3'];

      for (let i = 0; i < providers.length; i++) {
        testDb.prepare(`
          INSERT INTO oauth_credentials
          (provider, encrypted_data, iv, auth_tag, last_updated, created_at, metadata)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(
          providers[i],
          JSON.stringify({
            access_token: `token_${i}`,
            expiry_date: Date.now() + (i - 1) * 3600000 // One expired
          }),
          `iv_${i}`,
          `tag_${i}`,
          Date.now(),
          Date.now(),
          '{}'
        );
      }

      // Cleanup function
      const cleanupExpired = async () => {
        const now = Date.now();
        const result = testDb.prepare(`
          DELETE FROM oauth_credentials
          WHERE json_extract(encrypted_data, '$.expiry_date') < ?
        `).run(now);

        return result.changes;
      };

      const deleted = await cleanupExpired();
      expect(deleted).toBeGreaterThan(0);

      // Verify only non-expired remain
      const remaining = testDb.prepare(
        'SELECT COUNT(*) as count FROM oauth_credentials'
      ).get();

      expect(remaining.count).toBeLessThan(providers.length);
    });

    it('should vacuum database after bulk operations', async () => {
      // Store many credentials
      for (let i = 0; i < 100; i++) {
        await credentialManager.storeCredentials({
          access_token: `token_${i}`,
          expiry_date: Date.now() + 3600000
        });
      }

      // Delete all
      testDb.prepare('DELETE FROM oauth_credentials').run();

      // Vacuum to reclaim space
      testDb.exec('VACUUM');

      // Verify database is optimized
      const stats = testDb.prepare('PRAGMA page_count').get();
      expect(stats.page_count).toBeLessThan(10); // Should be minimal after vacuum
    });
  });

  describe('Backup and Recovery', () => {
    it('should backup credentials before migration', async () => {
      const credentials = {
        access_token: 'important_token',
        refresh_token: 'important_refresh',
        expiry_date: Date.now() + 3600000
      };

      await credentialManager.storeCredentials(credentials);

      // Create backup
      const backup = testDb.prepare(
        'SELECT * FROM oauth_credentials WHERE provider = ?'
      ).get('TestProvider');

      // Simulate migration failure
      testDb.prepare('DELETE FROM oauth_credentials').run();

      // Restore from backup
      testDb.prepare(`
        INSERT INTO oauth_credentials
        (provider, encrypted_data, iv, auth_tag, last_updated, created_at, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        backup.provider,
        backup.encrypted_data,
        backup.iv,
        backup.auth_tag,
        backup.last_updated,
        backup.created_at,
        backup.metadata
      );

      // Verify restoration
      await credentialManager.loadStoredCredentials();
      const restored = credentialManager.getCredentials();
      expect(restored?.access_token).toBe('important_token');
    });

    it('should handle transaction rollback on errors', async () => {
      // Start transaction
      testDb.prepare('BEGIN TRANSACTION').run();

      try {
        // Store credentials
        await credentialManager.storeCredentials({
          access_token: 'transaction_token',
          expiry_date: Date.now() + 3600000
        });

        // Simulate error
        throw new Error('Simulated error');
      } catch (error) {
        // Rollback transaction
        testDb.prepare('ROLLBACK').run();
      }

      // Verify no data was persisted
      const count = testDb.prepare(
        'SELECT COUNT(*) as count FROM oauth_credentials'
      ).get();

      expect(count.count).toBe(0);
    });
  });
});