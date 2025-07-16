/**
 * Migration: add-linkedin-credentials-table
 * Created at: 2024-03-20
 *
 * This migration adds a table for storing encrypted LinkedIn credentials
 */
import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  // Create the linkedin_credentials table
  db.exec(`
    CREATE TABLE IF NOT EXISTS linkedin_credentials (
      id TEXT PRIMARY KEY CHECK (id = 'default'),
      email TEXT NOT NULL,
      encrypted_password BLOB NOT NULL,
      iv BLOB NOT NULL,
      salt BLOB NOT NULL,
      last_validated TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
  `);
}

export async function down(db: Database): Promise<void> {
  // Drop the linkedin_credentials table on rollback
  db.exec(`
    DROP TABLE IF EXISTS linkedin_credentials;
  `);
} 