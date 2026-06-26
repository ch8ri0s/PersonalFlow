// SPDX-License-Identifier: EUPL-1.2
/**
 * Database Check and Fix Utility
 *
 * This script checks for common database issues and fixes them:
 * 1. Verifies database file permissions
 * 2. Ensures all required tables exist and have correct schema
 * 3. Repairs database if possible
 *
 * Run with: npm run db:check
 */

import fs from 'node:fs';
import path from 'node:path';
import { logger } from './logger';

/**
 * Minimal interface for the legacy database stub used by this utility.
 * Matches the actual DatabaseService stub in src/services/database.ts.
 */
interface RawSqliteDb {
  exec(sql: string): void;
}

interface LegacyDatabaseService {
  initialize(): Promise<void>;
  shutdown(): Promise<void>;
  getDb(): RawSqliteDb;
}

// Define the validation result interface
interface ValidationResult {
  valid: boolean;
  issues: string[];
  warnings: string[];
}

// Define minimal schema validator interface
interface SchemaValidator {
  validate(strict: boolean): Promise<ValidationResult>;
}

// Define App type to match Electron.App's getPath but accept string
interface AppLike {
  getPath(name: string): string;
}

// Handle running outside of Electron
let app: AppLike;

try {
  // Try to load electron directly

  const electron = require('electron');
  app = electron.app;
} catch {
  // Create mock app for running in Node.js environment
  app = {
    getPath: (name: string): string => {
      if (name === 'userData') {
        return path.join(process.cwd(), 'userData');
      }
      return '';
    },
  };

  logger.info('Running in Node.js environment with mock Electron app');
}

/**
 * Main function to check and fix database issues
 */
async function checkAndFixDatabase(): Promise<boolean> {
  logger.info('Starting database check and fix process');

  try {
    const dbPath = await initializeDatabasePath();
    displayDatabaseStatus(dbPath);

    const services = await loadDatabaseServices();
    if (!services) return false;

    await validateAndFixSchema(services.db, services.validator);
    await services.db.shutdown();

    logger.info('Database check and fix completed');
    return true;
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    logger.error('Error during database check and fix', { error: err.message });
    return false;
  }
}

/**
 * Initialize database path and directory
 */
async function initializeDatabasePath(): Promise<string> {
  const userDataPath = app.getPath('userData');
  const dbPath = path.join(userDataPath, 'database.sqlite');

  logger.info(`Database path: ${dbPath}`);

  if (!fs.existsSync(userDataPath)) {
    fs.mkdirSync(userDataPath, { recursive: true });
    logger.info(`Created userData directory: ${userDataPath}`);
  }

  return dbPath;
}

/**
 * Load database service and validator
 */
async function loadDatabaseServices(): Promise<{
  db: LegacyDatabaseService;
  validator: SchemaValidator;
} | null> {
  try {
    const userDataPath = app.getPath('userData');
    const dbPath = path.join(userDataPath, 'database.sqlite');

    const databaseModule = await import('../services/database');
    const DatabaseServiceClass = databaseModule.default;

    if (!DatabaseServiceClass) {
      throw new Error('DatabaseService class not found in module');
    }

    const db = await DatabaseServiceClass.getInstance(dbPath);
    await db.initialize();

    const validatorModule = await import('./schemaValidator');
    const ValidatorClass =
      validatorModule.SchemaValidator || validatorModule.default;

    if (!ValidatorClass) {
      throw new Error(
        'SchemaValidator class not found in schemaValidator module'
      );
    }

    // Cast needed: stub uses better-sqlite3 but validator expects
    // better-sqlite3-multiple-ciphers — both share the same runtime API.
    const validator = new ValidatorClass(db.getDb() as any);

    return { db, validator };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logger.error('Failed to import required modules', { error: errorMessage });
    return null;
  }
}

/**
 * Validate schema and fix issues if found
 */
async function validateAndFixSchema(
  db: LegacyDatabaseService,
  validator: SchemaValidator
): Promise<void> {
  logger.info('Validating database schema...');

  const validationResult = await validator.validate(false);

  if (validationResult.valid) {
    logger.info('Database schema validation successful');
    return;
  }

  logger.warn('Database schema validation issues found:');
  validationResult.issues.forEach((issue, index) => {
    logger.warn(`  - Issue ${index + 1}: ${issue}`);
  });

  logger.info('Attempting to fix schema issues...');
  await fixSchemaIssues(db, validationResult);

  const reValidationResult = await validator.validate(false);

  if (
    reValidationResult.valid ||
    reValidationResult.issues.length < validationResult.issues.length
  ) {
    logger.info('Database schema issues partially or fully fixed');
  } else {
    logger.error('Failed to fix database schema issues');
  }
}

/**
 * Display current database status
 */
function displayDatabaseStatus(dbPath: string): void {
  try {
    // Check if database file exists
    if (fs.existsSync(dbPath)) {
      const stats = fs.statSync(dbPath);
      logger.info(`Database file exists (${formatFileSize(stats.size)})`);

      // Check permissions
      let permissionsDesc = '';

      try {
        fs.accessSync(dbPath, fs.constants.R_OK);
        permissionsDesc += 'Readable: Yes | ';
      } catch {
        permissionsDesc += 'Readable: No | ';
      }

      try {
        fs.accessSync(dbPath, fs.constants.W_OK);
        permissionsDesc += 'Writable: Yes';
      } catch {
        permissionsDesc += 'Writable: No';
      }

      logger.info(`Database file permissions: ${permissionsDesc}`);
    } else {
      logger.warn('Database file does not exist yet');
    }

    // Check database directory permissions
    const dbDir = path.dirname(dbPath);

    if (fs.existsSync(dbDir)) {
      let dirPermissionsDesc = '';

      try {
        fs.accessSync(dbDir, fs.constants.R_OK);
        dirPermissionsDesc += 'Readable: Yes | ';
      } catch {
        dirPermissionsDesc += 'Readable: No | ';
      }

      try {
        fs.accessSync(dbDir, fs.constants.W_OK);
        dirPermissionsDesc += 'Writable: Yes';
      } catch {
        dirPermissionsDesc += 'Writable: No';
      }

      logger.info(`Database directory permissions: ${dirPermissionsDesc}`);
    }
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    logger.error('Error checking database status', { error: err.message });
  }
}

/**
 * Fix schema issues in the database
 */
async function fixSchemaIssues(
  db: LegacyDatabaseService,
  validationResult: ValidationResult
): Promise<boolean> {
  try {
    const tableIssues = extractTableIssues(validationResult);
    await recreateMissingTables(db, tableIssues);
    logColumnIssues(validationResult);
    return true;
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    logger.error('Error fixing schema issues', { error: err.message });
    return false;
  }
}

/**
 * Extract table names from validation issues
 */
function extractTableIssues(validationResult: ValidationResult): string[] {
  return validationResult.issues
    .filter(
      (issue) =>
        issue.includes('Table') &&
        (issue.includes('missing') || issue.includes("couldn't be read"))
    )
    .map((issue) => {
      const match = issue.match(/Table (\w+)/);
      return match ? match[1] : null;
    })
    .filter(Boolean) as string[];
}

/**
 * Recreate missing tables
 */
async function recreateMissingTables(
  db: LegacyDatabaseService,
  tableIssues: string[]
): Promise<void> {
  for (const table of tableIssues) {
    logger.info(`Attempting to fix table: ${table}`);
    createTableByName(db, table);
  }
}

/**
 * Create table by name using predefined schemas
 */
function createTableByName(db: LegacyDatabaseService, tableName: string): void {
  const tableSchemas: Record<string, string> = {
    settings: `
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        encrypted INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    contacts: `
      CREATE TABLE IF NOT EXISTS contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        email TEXT,
        phone TEXT,
        company TEXT,
        job_title TEXT,
        notes TEXT,
        linkedin TEXT,
        twitter TEXT,
        website TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `,
    reminders: `
      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        title TEXT NOT NULL,
        description TEXT,
        reminder_date TIMESTAMP,
        completed INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `,
    notes: `
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        content TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `,
    attachments: `
      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        filename TEXT,
        original_filename TEXT,
        mime_type TEXT,
        size INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `,
  };

  const schema = tableSchemas[tableName];
  if (schema) {
    db.getDb().exec(schema);
  } else {
    logger.warn(`No schema definition available for table: ${tableName}`);
  }
}

/**
 * Log column issues for manual fixing
 */
function logColumnIssues(validationResult: ValidationResult): void {
  const columnIssues = validationResult.issues.filter((issue) =>
    issue.includes('missing columns')
  );

  for (const issue of columnIssues) {
    logger.info(`Found column issue: ${issue}`);
  }
}

/**
 * Format file size in human-readable format
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return bytes + ' bytes';
  } else if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(2) + ' KB';
  } else {
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }
}

// Run the check and fix process if called directly
if (require.main === module) {
  checkAndFixDatabase()
    .then((success) => {
      process.exit(success ? 0 : 1);
    })
    .catch((error) => {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.error('Unhandled error in database check and fix', {
        error: err.message,
      });
      process.exit(1);
    });
}

export { checkAndFixDatabase };
