/**
 * Migration: notes-table
 * Created at: 2025-08-05T10:55:24.037Z
 */
import { Database } from 'better-sqlite3-multiple-ciphers';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('🔄 Creating notes table...');
  
  db.exec(`
    -- Create notes table with contact_id reference
    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY NOT NULL,
      contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      ai_summary TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Create index for efficient lookup by contact
    CREATE INDEX IF NOT EXISTS idx_notes_contact_id ON notes(contact_id);
    CREATE INDEX IF NOT EXISTS idx_notes_created_at ON notes(created_at);
  `);
  
  logger.info('✅ Notes table created successfully!');
}

export async function down(db: Database): Promise<void> {
  logger.info('🔄 Dropping notes table...');
  
  db.exec(`
    -- Drop notes table and indexes
    DROP INDEX IF EXISTS idx_notes_created_at;
    DROP INDEX IF EXISTS idx_notes_contact_id;
    DROP TABLE IF EXISTS notes;
  `);
  
  logger.info('✅ Notes table dropped successfully!');
}
