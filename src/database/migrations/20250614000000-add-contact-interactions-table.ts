/**
 * Migration: add-contact-interactions-table
 * Created at: 2025-06-14
 * 
 * This migration adds the contact_interactions table for tracking email and calendar interactions,
 * and adds a last_contacted field to the contacts table.
 */
import { Database } from 'better-sqlite3';

export async function up(db: Database): Promise<void> {
  console.log('Running migration: add-contact-interactions-table (up)');

  // Add last_contacted field to contacts table if it doesn't exist
  try {
    // Check if last_contacted column exists
    const columns = db.prepare("PRAGMA table_info(contacts)").all() as any[];
    const hasLastContacted = columns.some(col => col.name === 'last_contacted');
    
    if (!hasLastContacted) {
      db.exec(`
        ALTER TABLE contacts 
        ADD COLUMN last_contacted DATETIME NULL;
      `);
      console.log('Added last_contacted column to contacts table');
    } else {
      console.log('last_contacted column already exists in contacts table');
    }
  } catch (error) {
    console.log('Error adding last_contacted column:', error);
    // Continue with migration even if this fails
  }

  // Create the contact_interactions table
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_interactions (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      interaction_type TEXT NOT NULL CHECK (interaction_type IN ('email_sent', 'email_received', 'meeting', 'calendar_event')),
      interaction_date DATETIME NOT NULL,
      metadata TEXT, -- JSON data containing subject, from, to, message_id, etc.
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES contacts (id) ON DELETE CASCADE
    );
  `);
  console.log('Created contact_interactions table');

  // Create indexes for efficient querying
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contact_interactions_contact_id 
    ON contact_interactions(contact_id);
  `);
  console.log('Created index on contact_interactions.contact_id');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contact_interactions_date 
    ON contact_interactions(interaction_date);
  `);
  console.log('Created index on contact_interactions.interaction_date');

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contact_interactions_type 
    ON contact_interactions(interaction_type);
  `);
  console.log('Created index on contact_interactions.interaction_type');

  // Create composite index for efficient contact + date queries
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contact_interactions_contact_date 
    ON contact_interactions(contact_id, interaction_date DESC);
  `);
  console.log('Created composite index on contact_interactions(contact_id, interaction_date)');

  // Create index on contacts.last_contacted for efficient sorting
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contacts_last_contacted 
    ON contacts(last_contacted);
  `);
  console.log('Created index on contacts.last_contacted');

  console.log('Migration completed successfully');
}

export async function down(db: Database): Promise<void> {
  console.log('Running migration: add-contact-interactions-table (down)');

  // Drop all indexes first
  db.exec(`DROP INDEX IF EXISTS idx_contact_interactions_contact_id;`);
  db.exec(`DROP INDEX IF EXISTS idx_contact_interactions_date;`);
  db.exec(`DROP INDEX IF EXISTS idx_contact_interactions_type;`);
  db.exec(`DROP INDEX IF EXISTS idx_contact_interactions_contact_date;`);
  db.exec(`DROP INDEX IF EXISTS idx_contacts_last_contacted;`);
  console.log('Dropped contact_interactions indexes');

  // Drop the contact_interactions table
  db.exec(`DROP TABLE IF EXISTS contact_interactions;`);
  console.log('Dropped contact_interactions table');

  // Note: We don't drop the last_contacted column from contacts table
  // as SQLite doesn't support dropping columns easily, and it's safer to leave it
  console.log('Note: last_contacted column remains in contacts table (SQLite limitation)');

  console.log('Migration rollback completed successfully');
}