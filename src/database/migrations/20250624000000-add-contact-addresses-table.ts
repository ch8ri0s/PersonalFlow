/**
 * Migration: Add contact_addresses table
 * Created at: 2025-06-24T00:00:00.000Z
 */
import { Database } from 'better-sqlite3';

export async function up({ context }: { context: Database }) {
  const db = context;
  
  console.log('Adding contact_addresses table...');
  
  // Create contact_addresses table
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_addresses (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      street TEXT,
      city TEXT,
      state TEXT,
      postal_code TEXT,
      country TEXT,
      type TEXT NOT NULL DEFAULT 'work',
      is_primary BOOLEAN DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
      CHECK (type IN ('work', 'home', 'mailing', 'other'))
    )
  `);
  
  // Create indexes for performance
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_contact_addresses_contact ON contact_addresses(contact_id);
    CREATE INDEX IF NOT EXISTS idx_contact_addresses_type ON contact_addresses(type);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_primary_address ON contact_addresses(contact_id) WHERE is_primary = 1;
  `);
  
  // Check if contacts table has an old 'address' column to migrate
  const tableInfo = db.prepare('PRAGMA table_info(contacts)').all();
  const hasAddressColumn = tableInfo.some((col: any) => col.name === 'address');
  
  if (hasAddressColumn) {
    console.log('Migrating existing address data from contacts table...');
    
    // Migrate existing address data
    db.exec(`
      INSERT INTO contact_addresses (id, contact_id, street, type, is_primary, created_at)
      SELECT 
        hex(randomblob(16)) as id,
        id as contact_id,
        address as street,
        'work' as type,
        1 as is_primary,
        COALESCE(created_at, datetime('now')) as created_at
      FROM contacts 
      WHERE address IS NOT NULL AND address != ''
    `);
    
    console.log('Migrated existing address data to contact_addresses table');
  }
  
  console.log('Migration completed: Added contact_addresses table');
}

export async function down({ context }: { context: Database }) {
  const db = context;
  
  console.log('Removing contact_addresses table...');
  
  // Drop indexes first
  db.exec(`
    DROP INDEX IF EXISTS idx_contact_addresses_contact;
    DROP INDEX IF EXISTS idx_contact_addresses_type;
    DROP INDEX IF EXISTS idx_contact_primary_address;
  `);
  
  // Drop table
  db.exec('DROP TABLE IF EXISTS contact_addresses');
  
  console.log('Migration rollback completed: Removed contact_addresses table');
} 