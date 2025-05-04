/**
 * Migration: add-reminders-table
 * Created at: 2023-10-15
 * 
 * This migration adds a reminders table for storing follow-up reminders
 */
import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  // Create the reminders table
  db.exec(`
    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      remind_at INTEGER NOT NULL,
      note TEXT,
      completed BOOLEAN NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
    );
    
    -- Create index for faster queries by contact
    CREATE INDEX IF NOT EXISTS idx_reminders_contact_id ON reminders(contact_id);
    
    -- Create index for upcoming reminders
    CREATE INDEX IF NOT EXISTS idx_reminders_remind_at ON reminders(remind_at) WHERE completed = 0;
  `);
}

export async function down(db: Database): Promise<void> {
  // Drop the reminders table on rollback
  db.exec(`
    DROP INDEX IF EXISTS idx_reminders_remind_at;
    DROP INDEX IF EXISTS idx_reminders_contact_id;
    DROP TABLE IF EXISTS reminders;
  `);
} 