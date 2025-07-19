import type { Umzug } from 'umzug';
import type { Database } from 'better-sqlite3';

export async function up({ context }: { context: Database }) {
  const db = context;
  
  // Check if description column exists before adding it
  const tableInfo = db.pragma('table_info(contacts)') as any[];
  const existingColumns = new Set(tableInfo.map((col: any) => col.name));
  
  console.log('Existing columns in contacts table:', Array.from(existingColumns));
  
  // Add description column if it doesn't exist
  if (!existingColumns.has('description')) {
    console.log('Adding description column to contacts table');
    db.exec('ALTER TABLE contacts ADD COLUMN description TEXT');
  } else {
    console.log('Description column already exists in contacts table');
  }
  
  console.log('Migration completed: Added description column to contacts table');
}

export async function down({ context }: { context: Database }) {
  const db = context;
  
  // SQLite doesn't support DROP COLUMN directly, so we'd need to recreate the table
  // For now, we'll leave the column as it is since removing it could cause data loss
  console.log('Down migration: Keeping description column (SQLite limitation)');
}