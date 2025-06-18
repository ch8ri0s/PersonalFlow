/**
 * Migration Test
 *
 * This script tests the migration system manually.
 * Run with: node --loader ts-node/esm src/database/migrationsTest.ts
 */
import path from 'path';
import fs from 'fs';
import Database from 'better-sqlite3';
import { createMigrator, createMigrationFile } from './migrationConfig';
import { logger } from '../utils/logger';

// Use an in-memory database for testing
const TEST_DB = ':memory:';

async function testMigrations() {
  try {
    console.log('Testing migration system...');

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
    console.log('\nChecking pending migrations...');
    const pending = await migrator.pending();
    console.log(`Found ${pending.length} pending migrations`);

    // Run migrations
    console.log('\nRunning migrations...');
    const migrationResults = await migrator.up();
    console.log(`Ran ${migrationResults.length} migrations`);

    // Confirm the reminders table exists
    const tables = db
      .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
      .all();
    const tableNames = tables.map((t: any) => (t as any).name);
    console.log('\nTables in database:', tableNames);

    const hasRemindersTable = tableNames.includes('reminders');
    console.log(`Reminders table exists: ${hasRemindersTable}`);

    if (hasRemindersTable) {
      // Check the structure of the reminders table
      const tableInfo = db.prepare(`PRAGMA table_info(reminders)`).all();
      console.log('\nReminders table structure:');
      tableInfo.forEach((column: any) => {
        console.log(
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
      const reminderCount = (db
        .prepare(`SELECT COUNT(*) as count FROM reminders`)
        .get() as any).count;
      console.log(
        `\nInserted test reminder. Total reminders: ${reminderCount}`
      );

      // Clean up by rolling back the migration
      console.log('\nRolling back migration...');
      const downResult = await migrator.down();
      console.log(`Rolled back ${downResult.length} migrations`);

      // Verify rollback
      const tablesAfterRollback = db
        .prepare(`SELECT name FROM sqlite_master WHERE type='table'`)
        .all();
      const tableNamesAfterRollback = tablesAfterRollback.map((t: any) => (t as any).name);
      console.log('\nTables after rollback:', tableNamesAfterRollback);
      console.log(
        `Reminders table exists after rollback: ${tableNamesAfterRollback.includes(
          'reminders'
        )}`
      );
    }

    // Close the database
    db.close();
    console.log('\nMigration test completed successfully.');
  } catch (error) {
    console.error('Migration test failed:', error);
  }
}

// Run the test
testMigrations().catch(console.error);
