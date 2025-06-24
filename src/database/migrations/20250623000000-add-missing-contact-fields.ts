import type { Umzug } from 'umzug';
import type { Database } from 'better-sqlite3';

export async function up({ context }: { context: Database }) {
  const db = context;
  
  // Check if columns exist before adding them
  const tableInfo = db.pragma('table_info(contacts)') as any[];
  const existingColumns = new Set(tableInfo.map((col: any) => col.name));
  
  console.log('Existing columns in contacts table:', Array.from(existingColumns));
  
  // Add missing columns if they don't exist
  if (!existingColumns.has('email')) {
    console.log('Adding email column to contacts table');
    db.exec('ALTER TABLE contacts ADD COLUMN email TEXT');
  }
  
  if (!existingColumns.has('phone')) {
    console.log('Adding phone column to contacts table');
    db.exec('ALTER TABLE contacts ADD COLUMN phone TEXT');
  }
  
  if (!existingColumns.has('company')) {
    console.log('Adding company column to contacts table');
    db.exec('ALTER TABLE contacts ADD COLUMN company TEXT');
  }
  
  if (!existingColumns.has('last_contacted')) {
    console.log('Adding last_contacted column to contacts table');
    db.exec('ALTER TABLE contacts ADD COLUMN last_contacted DATETIME');
  }
  
  console.log('Migration completed: Added missing contact fields');
}

export async function down({ context }: { context: Database }) {
  const db = context;
  
  // SQLite doesn't support DROP COLUMN directly, so we'd need to recreate the table
  // For now, we'll leave the columns as they are since removing them could cause data loss
  console.log('Down migration: Keeping added columns (SQLite limitation)');
}