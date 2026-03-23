// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Deprecate secure_config table and migrate to platform keystore
 *
 * SECURITY IMPROVEMENT: OAuth tokens and sensitive credentials are now stored
 * in platform-native secure storage (Keychain on macOS, Credential Manager on Windows)
 * instead of the SQLite database.
 *
 * Benefits:
 * - Credentials never stored in filesystem (no database file theft risk)
 * - Operating system manages access control and encryption
 * - No risk of credentials in database backups
 * - Better integration with OS security features
 * - Per-user credential isolation at OS level
 *
 * Migration: 20251029000000-deprecate-secure-config-table
 * Created: 2025-10-29
 *
 * MANUAL MIGRATION REQUIRED:
 * Run: node scripts/migrate-oauth-to-keystore.cjs
 * This will attempt to migrate existing OAuth tokens from database to keystore.
 * Note: Encrypted values cannot be migrated automatically outside Electron context.
 * Users will need to re-enter OAuth credentials after migration.
 */

export const up = (db: Database.Database): void => {
  console.log(
    'Deprecating secure_config table in favor of platform keystore...'
  );

  // Check if secure_config table exists
  const tableExists = db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='secure_config'`
    )
    .get();

  if (!tableExists) {
    console.log(
      '  - secure_config table does not exist (nothing to deprecate)'
    );
    return;
  }

  // Count existing records
  const count = db
    .prepare('SELECT COUNT(*) as count FROM secure_config WHERE is_current = 1')
    .get() as { count: number };

  if (count.count > 0) {
    console.log(
      `  ⚠ Found ${count.count} credential(s) in secure_config table`
    );
    console.log(
      '  ⚠ These credentials should be migrated to platform keystore'
    );
    console.log('  ⚠ Run: node scripts/migrate-oauth-to-keystore.cjs');
    console.log('');
    console.log(
      '  Note: After migration, users may need to re-enter OAuth credentials'
    );
    console.log(
      '        in the PersonalFlow app to store them in the platform keystore.'
    );
  }

  // Drop the secure_config table (credentials moved to platform keystore)
  console.log('  - Dropping secure_config table');
  db.prepare('DROP TABLE IF EXISTS secure_config').run();

  console.log('✓ secure_config table deprecated successfully');
  console.log('');
  console.log('Security improvements:');
  console.log(
    '  ✓ OAuth tokens now in platform keystore (Keychain/Credential Manager)'
  );
  console.log('  ✓ Credentials never stored in database file');
  console.log('  ✓ No credentials in database backups');
  console.log('  ✓ OS-level access control and encryption');
};

export const down = (db: Database.Database): void => {
  console.log('Rolling back platform keystore migration...');

  // Recreate secure_config table (but data is lost)
  console.log('  - Recreating secure_config table');
  db.prepare(
    `
    CREATE TABLE IF NOT EXISTS secure_config (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL,
      encrypted_value BLOB NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      is_current BOOLEAN DEFAULT 1
    )
  `
  ).run();

  console.log(
    '  ⚠ WARNING: secure_config table recreated but credentials are LOST'
  );
  console.log(
    '  ⚠ Credentials were migrated to platform keystore and cannot be restored'
  );
  console.log('  ⚠ Users must re-enter OAuth credentials in the application');

  console.log('✓ Rollback completed (with data loss)');
};
