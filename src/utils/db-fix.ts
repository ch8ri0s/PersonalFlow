/**
 * Simple Database Fix Script
 */
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import sqlite3 from 'better-sqlite3';
import crypto from 'crypto';
import { logger } from './logger';

// Get user data directory and database path
const userData = app.getPath('userData');
const dbPath = path.join(userData, 'database.sqlite');
const encryptionKeyPath = path.join(userData, 'encryption.key');

logger.info('Database Fix Utility', {});
logger.info('Using userData path', { path: userData });
logger.info('Database path', { path: dbPath });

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

/**
 * Create all required tables
 */
async function createTables(db: sqlite3.Database): Promise<void> {
  // Enable foreign keys
  db.pragma('foreign_keys = ON');

  try {
    // Create settings table
    db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT NOT NULL UNIQUE,
        value TEXT NOT NULL
      )
    `);
    logger.info('Settings table created or exists', {});

    // Create contacts table
    db.exec(`
      CREATE TABLE IF NOT EXISTS people (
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
        last_contacted TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    logger.info('Contacts table created or exists', {});

    // Create reminders table
    db.exec(`
      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        date TEXT NOT NULL,
        time TEXT,
        note TEXT,
        completed INTEGER DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (contact_id) REFERENCES people(id) ON DELETE CASCADE
      )
    `);
    logger.info('Reminders table created or exists', {});

    // Create notes table
    db.exec(`
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (contact_id) REFERENCES people(id) ON DELETE CASCADE
      )
    `);
    logger.info('Notes table created or exists', {});

    // Create attachments table
    db.exec(`
      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        file_path TEXT NOT NULL,
        file_type TEXT,
        file_size INTEGER,
        created_at TEXT NOT NULL,
        FOREIGN KEY (contact_id) REFERENCES people(id) ON DELETE CASCADE
      )
    `);
    logger.info('Attachments table created or exists', {});
  } catch (error) {
    const err = error as Error;
    logger.error('Error creating tables', { error: err.message });
    throw err;
  }
}

// Main function
async function main(): Promise<void> {
  // Ensure userData directory exists
  if (!fs.existsSync(userData)) {
    fs.mkdirSync(userData, { recursive: true });
    logger.info(`Created userData directory: ${userData}`);
  }

  // Check if database file exists
  if (fs.existsSync(dbPath)) {
    try {
      const stats = fs.statSync(dbPath);
      logger.info(`Database file exists (${formatFileSize(stats.size)})`);

      // Check permissions
      let permissionsDesc = '';

      try {
        fs.accessSync(dbPath, fs.constants.R_OK);
        permissionsDesc += 'Readable: Yes | ';
      } catch (e) {
        permissionsDesc += 'Readable: No | ';
      }

      try {
        fs.accessSync(dbPath, fs.constants.W_OK);
        permissionsDesc += 'Writable: Yes';
      } catch (e) {
        permissionsDesc += 'Writable: No';
      }

      logger.info(`Database file permissions: ${permissionsDesc}`);

      // If permissions are wrong, fix them
      if (permissionsDesc.includes('No')) {
        try {
          logger.info('Attempting to fix permissions...');
          fs.chmodSync(dbPath, 0o600);
          logger.info('Fixed database file permissions');
        } catch (error) {
          const err = error as Error;
          logger.error('Failed to fix permissions:', { error: err.message });
        }
      }
    } catch (error) {
      const err = error as Error;
      logger.error('Error checking database file:', { error: err.message });
    }
  } else {
    logger.info('Database file does not exist yet. Will be created.');
  }

  // Create encryption key if it doesn't exist
  if (!fs.existsSync(encryptionKeyPath)) {
    try {
      const encryptionKey = crypto.randomBytes(32);

      // Ensure directory exists
      const keyDir = path.dirname(encryptionKeyPath);
      if (!fs.existsSync(keyDir)) {
        fs.mkdirSync(keyDir, { recursive: true });
      }

      fs.writeFileSync(encryptionKeyPath, encryptionKey, { mode: 0o600 });
      logger.info('Generated new encryption key');
    } catch (error) {
      const err = error as Error;
      logger.error('Error creating encryption key:', { error: err.message });
    }
  }

  // Connect to database and create tables
  try {
    const db = sqlite3(dbPath, { fileMustExist: false });
    logger.info('Connected to database');

    await createTables(db);
    db.close();
    logger.info('Database connection closed');
  } catch (error) {
    const err = error as Error;
    logger.error('Error with database operations:', { error: err.message });
    process.exit(1);
  }
}

// Run the main function if this file is executed directly
if (require.main === module) {
  main().catch((error) => {
    logger.error('Unhandled error:', error);
    process.exit(1);
  });
}

export { main as fixDatabase };
