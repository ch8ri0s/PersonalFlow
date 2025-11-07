#!/usr/bin/env node
/**
 * Migration Script: OAuth Tokens to Platform Keystore
 *
 * Migrates OAuth tokens and integration credentials from SQLite database
 * to platform-native secure storage (Keychain on macOS, Credential Manager on Windows)
 *
 * Usage:
 *   node scripts/migrate-oauth-to-keystore.cjs [--verbose] [--dry-run]
 *
 * Options:
 *   --verbose    Show detailed migration progress
 *   --dry-run    Preview migration without making changes
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

// Color codes for CLI output
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

class CLILogger {
  constructor(options = {}) {
    this.verbose = options.verbose ?? false;
    this.silent = options.silent ?? false;
  }

  info(message, data) {
    if (this.silent) return;
    const icon = `${colors.blue}ℹ${colors.reset}`;
    console.log(this.formatMessage(icon, message) + this.formatData(data));
  }

  success(message, data) {
    if (this.silent) return;
    const icon = `${colors.green}✓${colors.reset}`;
    console.log(this.formatMessage(icon, message) + this.formatData(data));
  }

  warn(message, data) {
    if (this.silent) return;
    const icon = `${colors.yellow}⚠${colors.reset}`;
    console.log(this.formatMessage(icon, message) + this.formatData(data));
  }

  error(message, data) {
    const icon = `${colors.red}✗${colors.reset}`;
    console.error(this.formatMessage(icon, message) + this.formatData(data));
  }

  debug(message, data) {
    if (!this.verbose || this.silent) return;
    const icon = `${colors.cyan}•${colors.reset}`;
    console.log(this.formatMessage(icon, message) + this.formatData(data));
  }

  formatMessage(icon, message) {
    return `${icon} ${message}`;
  }

  formatData(data) {
    if (!data || !this.verbose) return '';
    return `\n  ${colors.cyan}${JSON.stringify(data, null, 2).replace(/\n/g, '\n  ')}${colors.reset}`;
  }
}

class OAuthKeystoreMigration {
  constructor(dbPath, logger, dryRun = false) {
    this.dbPath = dbPath;
    this.logger = logger;
    this.dryRun = dryRun;
    this.db = null;
    this.keytar = null;
    this.safeStorage = null;
    this.serviceName = 'PersonalFlow-CRM';
    this.stats = {
      totalRecords: 0,
      migrated: 0,
      failed: 0,
      skipped: 0,
    };
  }

  async initialize() {
    this.logger.info('Initializing OAuth keystore migration');

    // Check if database exists
    if (!fs.existsSync(this.dbPath)) {
      throw new Error(`Database not found at: ${this.dbPath}`);
    }

    // Open database
    this.db = new Database(this.dbPath, { readonly: true });
    this.logger.debug('Database opened', { path: this.dbPath });

    // Load keytar for platform keystore access
    try {
      this.keytar = require('keytar');
      this.logger.debug('keytar loaded successfully');
    } catch (error) {
      throw new Error(`Failed to load keytar: ${error.message}`);
    }

    // Load Electron safeStorage for decryption (if needed)
    // Note: This migration runs in Node.js, not Electron, so safeStorage won't be available
    // We'll handle encrypted data differently
    this.logger.warn(
      'Running outside Electron context - encrypted values cannot be decrypted',
      { note: 'Only plaintext values will be migrated' }
    );

    return true;
  }

  async migrate() {
    try {
      await this.initialize();

      this.logger.info('Starting OAuth token migration to platform keystore');

      if (this.dryRun) {
        this.logger.warn('DRY RUN MODE - No changes will be made');
      }

      // Check if secure_config table exists
      const tableExists = this.db
        .prepare(
          `SELECT name FROM sqlite_master WHERE type='table' AND name='secure_config'`
        )
        .get();

      if (!tableExists) {
        this.logger.info('No secure_config table found - nothing to migrate');
        return this.stats;
      }

      // Get all current OAuth and integration credentials
      const records = this.db
        .prepare(
          `SELECT * FROM secure_config WHERE is_current = 1 AND (key LIKE 'oauth_%' OR key LIKE 'integration_tokens_%')`
        )
        .all();

      this.stats.totalRecords = records.length;

      if (records.length === 0) {
        this.logger.info('No OAuth credentials found in database');
        return this.stats;
      }

      this.logger.info(`Found ${records.length} credential(s) to migrate`);

      // Migrate each record
      for (const record of records) {
        await this.migrateRecord(record);
      }

      // Show summary
      this.showSummary();

      return this.stats;
    } finally {
      if (this.db) {
        this.db.close();
        this.logger.debug('Database connection closed');
      }
    }
  }

  async migrateRecord(record) {
    const { key, encrypted_value } = record;

    this.logger.debug(`Processing record: ${key}`);

    try {
      // Check if value is encrypted (Buffer vs plaintext)
      if (Buffer.isBuffer(encrypted_value)) {
        this.logger.error(
          `Cannot decrypt encrypted value for ${key} - requires Electron safeStorage`,
          {
            recommendation:
              'Re-enter OAuth credentials in the app to store in keystore',
          }
        );
        this.stats.skipped++;
        return;
      }

      // For plaintext values (shouldn't exist, but handle anyway)
      let value = encrypted_value;
      if (typeof encrypted_value === 'string') {
        value = encrypted_value;
      } else {
        this.logger.error(`Unexpected value type for ${key}`, {
          type: typeof encrypted_value,
        });
        this.stats.failed++;
        return;
      }

      if (!this.dryRun) {
        // Store in platform keystore
        await this.keytar.setPassword(this.serviceName, key, value);
        this.logger.success(`Migrated: ${key}`, { platform: process.platform });
      } else {
        this.logger.info(`[DRY RUN] Would migrate: ${key}`);
      }

      this.stats.migrated++;
    } catch (error) {
      this.logger.error(`Failed to migrate ${key}`, {
        error: error.message,
      });
      this.stats.failed++;
    }
  }

  showSummary() {
    this.logger.info('\n' + '='.repeat(60));
    this.logger.info(`${colors.bright}Migration Summary${colors.reset}`);
    this.logger.info('='.repeat(60));
    this.logger.info(`Total records:     ${this.stats.totalRecords}`);
    this.logger.success(`Migrated:          ${this.stats.migrated}`);
    this.logger.error(`Failed:            ${this.stats.failed}`);
    this.logger.warn(`Skipped:           ${this.stats.skipped}`);
    this.logger.info('='.repeat(60));

    if (this.stats.skipped > 0) {
      this.logger.warn('\nAction Required:');
      this.logger.warn(
        'Encrypted credentials could not be migrated automatically.'
      );
      this.logger.warn(
        'Please re-enter OAuth credentials in PersonalFlow to store them in the platform keystore.'
      );
    }

    if (!this.dryRun && this.stats.migrated > 0) {
      this.logger.success('\nMigration completed successfully!');
      this.logger.info(
        'OAuth credentials are now stored in your system keystore:'
      );
      this.logger.info(
        `  • macOS: Keychain Access (service: ${this.serviceName})`
      );
      this.logger.info(
        `  • Windows: Credential Manager (service: ${this.serviceName})`
      );
      this.logger.info(
        `  • Linux: libsecret (service: ${this.serviceName})`
      );
    }
  }
}

// Main execution
async function main() {
  const args = process.argv.slice(2);
  const verbose = args.includes('--verbose');
  const dryRun = args.includes('--dry-run');

  const logger = new CLILogger({ verbose });

  // Get database path
  const dbPath = path.join(
    process.env.HOME || process.env.USERPROFILE,
    'Library',
    'Application Support',
    'PersonalFlow',
    'personalflow.db'
  );

  try {
    const migration = new OAuthKeystoreMigration(dbPath, logger, dryRun);
    const stats = await migration.migrate();

    // Exit with error if any failures
    if (stats.failed > 0) {
      process.exit(1);
    }
  } catch (error) {
    logger.error('Migration failed', { error: error.message });
    process.exit(1);
  }
}

// Run if executed directly
if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

module.exports = { OAuthKeystoreMigration, CLILogger };
