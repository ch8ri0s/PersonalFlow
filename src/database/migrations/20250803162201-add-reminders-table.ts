/**
 * Migration: add-reminders-table
 * Created at: 2025-08-03T16:22:01.631Z
 */
import { Database } from 'better-sqlite3';
import { logger } from '../../utils/logger';

export async function up(db: Database): Promise<void> {
  logger.info('🔄 Creating reminders table...');
  
  db.exec(`
    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY NOT NULL,
      contact_id TEXT REFERENCES contacts(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT,
      remind_at DATETIME NOT NULL,
      completed BOOLEAN DEFAULT false,
      completed_at DATETIME,
      repeat_interval TEXT,
      next_reminder_date DATETIME,
      metadata TEXT, -- JSON as TEXT
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
    
    -- Indexes for performance
    CREATE INDEX IF NOT EXISTS idx_reminders_contact_id ON reminders(contact_id);
    CREATE INDEX IF NOT EXISTS idx_reminders_remind_at ON reminders(remind_at);
    CREATE INDEX IF NOT EXISTS idx_reminders_completed ON reminders(completed);
    CREATE INDEX IF NOT EXISTS idx_reminders_upcoming ON reminders(completed, remind_at);
  `);
  
  logger.info('✅ Reminders table created successfully!');
}

export async function down(db: Database): Promise<void> {
  logger.info('🔄 Rolling back reminders table...');
  
  db.exec(`
    DROP TABLE IF EXISTS reminders;
  `);
  
  logger.info('✅ Reminders table rollback completed');
}
