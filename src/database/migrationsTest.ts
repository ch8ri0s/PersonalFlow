// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Test
 *
 * This script tests the migration system manually.
 * Run with: node --loader ts-node/esm src/database/migrationsTest.ts
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import Database from 'better-sqlite3-multiple-ciphers';
import { createMigrator } from './migrationConfig';
import { logger } from '../utils/logger';

// ESM-native __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Use an in-memory database for testing
const TEST_DB = ':memory:';

async function testMigrations() {
  try {
    logger.info('Testing migration system...');

    // Create an in-memory database
    const db = new Database(TEST_DB);

    // Create the contacts table needed for our sample migration
    db.exec(`
      CREATE TABLE contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        email TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `);

    // Initialize the migrator
    const migrator = createMigrator(db);

    // Create a test migration directory if it doesn't exist
    const migrationsDir = path.join(__dirname, 'migrations');
    if (!fs.existsSync(migrationsDir)) {
      fs.mkdirSync(migrationsDir, { recursive: true });
    }

    // Check for pending migrations
    logger.info('\nChecking pending migrations...');
    const pending = await migrator.pending();
    logger.info(`Found ${pending.length} pending migrations`);

    // Run migrations
    logger.info('\nRunning migrations...');
    const migrationResults = await migrator.up();
    logger.info(`Ran ${migrationResults.length} migrations`);

    // Confirm the reminders table exists
    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
      .all();
    const tableNames = tables.map((t: any) => (t as any).name);
    logger.info('\nTables in database:', tableNames);

    const hasRemindersTable = tableNames.includes('reminders');
    logger.info(`Reminders table exists: ${hasRemindersTable}`);

    if (hasRemindersTable) {
      // Check the structure of the reminders table
      const tableInfo = db.prepare(`PRAGMA table_info(reminders)`).all();
      logger.info('\nReminders table structure:');
      tableInfo.forEach((column: any) => {
        logger.info(
          `- ${column.name}: ${column.type} ${
            column.notnull ? '(NOT NULL)' : ''
          }`
        );
      });

      // Test insertion
      const now = Date.now();
      db.prepare(
        `
        INSERT INTO reminders (id, contact_id, remind_at, note, completed, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `
      ).run(
        'test-reminder-1',
        'test-contact-1',
        now + 86400000, // tomorrow
        'Test reminder note',
        0,
        now,
        now
      );

      // Verify insertion
      const reminderCount = (
        db.prepare(`SELECT COUNT(*) as count FROM reminders`).get() as any
      ).count;
      logger.info(
        `\nInserted test reminder. Total reminders: ${reminderCount}`
      );

      // Clean up by rolling back the migration
      logger.info('\nRolling back migration...');
      const downResult = await migrator.down();
      logger.info(`Rolled back ${downResult.length} migrations`);

      // Verify rollback
      const tablesAfterRollback = db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
        .all();
      const tableNamesAfterRollback = tablesAfterRollback.map(
        (t: any) => (t as any).name
      );
      logger.info('\nTables after rollback:', tableNamesAfterRollback);
      logger.info(
        `Reminders table exists after rollback: ${tableNamesAfterRollback.includes(
          'reminders'
        )}`
      );
    }

    // Close the database
    db.close();
    logger.info('\nMigration test completed successfully.');
  } catch (error) {
    logger.error('Migration test failed:', { error });
  }
}

// Run the test
testMigrations().catch((error) => {
  logger.error('Migration test failed:', error);
});
