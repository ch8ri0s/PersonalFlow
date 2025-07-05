/**
 * Database Schema Fix Script
 * 
 * This script fixes the database schema issues by:
 * 1. Completing incomplete migrations
 * 2. Cleaning up legacy data properly
 * 3. Ensuring all required tables exist
 * 4. Fixing the contact_details view
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

const dbPath = path.join(process.cwd(), 'userData', 'database.db');

console.log('🔧 Starting database schema fix...');
console.log(`Database path: ${dbPath}`);

// Check if database exists
if (!fs.existsSync(dbPath)) {
  console.error('❌ Database file not found!');
  process.exit(1);
}

const db = new Database(dbPath);

try {
  // Begin transaction
  db.exec('BEGIN TRANSACTION');

  console.log('📋 Checking current schema...');
  
  // Get current tables
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  console.log('Current tables:', tables.map(t => t.name));

  // 1. Create missing linkedin_credentials table
  console.log('🔐 Creating linkedin_credentials table...');
  db.exec(`
    CREATE TABLE IF NOT EXISTS linkedin_credentials (
      id TEXT PRIMARY KEY DEFAULT (hex(randomblob(16))),
      email TEXT NOT NULL,
      password_encrypted TEXT,
      session_cookies TEXT,
      is_active BOOLEAN DEFAULT 1,
      last_login DATETIME,
      login_attempts INTEGER DEFAULT 0,
      account_status TEXT DEFAULT 'active',
      two_factor_enabled BOOLEAN DEFAULT 0,
      backup_codes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // 2. Ensure contact_methods table exists with correct schema
  console.log('📧 Ensuring contact_methods table...');
  db.exec(`
    CREATE TABLE IF NOT EXISTS contact_methods (
      id TEXT PRIMARY KEY,
      contact_id TEXT NOT NULL,
      method_type TEXT NOT NULL,
      subtype TEXT,
      value TEXT NOT NULL,
      is_primary BOOLEAN DEFAULT 0,
      metadata JSON,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
      CHECK (method_type IN ('email', 'phone', 'meeting', 'address', 'social'))
    )
  `);

  // 3. Create contact_methods indexes
  console.log('📊 Creating contact_methods indexes...');
  const indexes = [
    'CREATE INDEX IF NOT EXISTS idx_contact_methods_contact_id ON contact_methods(contact_id)',
    'CREATE INDEX IF NOT EXISTS idx_contact_methods_method_type ON contact_methods(method_type)',
    'CREATE INDEX IF NOT EXISTS idx_contact_methods_value ON contact_methods(value)',
    'CREATE INDEX IF NOT EXISTS idx_contact_methods_primary ON contact_methods(method_type, is_primary)',
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_contact_methods_primary_per_type ON contact_methods(contact_id, method_type) WHERE is_primary = 1'
  ];
  
  indexes.forEach(sql => db.exec(sql));

  // 4. Migrate data from legacy tables if they exist
  console.log('🔄 Migrating legacy data...');
  
  // Check for contact_emails table
  const hasContactEmails = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='contact_emails'").get();
  if (hasContactEmails) {
    console.log('  📧 Migrating contact_emails...');
    const emailCount = db.prepare('SELECT COUNT(*) as count FROM contact_emails').get().count;
    console.log(`  Found ${emailCount} emails to migrate`);
    
    if (emailCount > 0) {
      db.exec(`
        INSERT OR IGNORE INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, created_at, updated_at)
        SELECT 
          id,
          contact_id,
          'email' as method_type,
          COALESCE(type, 'work') as subtype,
          email as value,
          COALESCE(is_primary, 0) as is_primary,
          created_at,
          CURRENT_TIMESTAMP as updated_at
        FROM contact_emails
      `);
      console.log('  ✅ Migrated contact_emails');
    }
  }

  // Check for contact_phones table
  const hasContactPhones = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='contact_phones'").get();
  if (hasContactPhones) {
    console.log('  📱 Migrating contact_phones...');
    const phoneCount = db.prepare('SELECT COUNT(*) as count FROM contact_phones').get().count;
    console.log(`  Found ${phoneCount} phones to migrate`);
    
    if (phoneCount > 0) {
      db.exec(`
        INSERT OR IGNORE INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, created_at, updated_at)
        SELECT 
          id,
          contact_id,
          'phone' as method_type,
          COALESCE(type, 'work') as subtype,
          phone as value,
          COALESCE(is_primary, 0) as is_primary,
          created_at,
          CURRENT_TIMESTAMP as updated_at
        FROM contact_phones
      `);
      console.log('  ✅ Migrated contact_phones');
    }
  }

  // 5. Check contacts table schema and remove legacy columns
  console.log('🏗️  Checking contacts table schema...');
  const contactsInfo = db.prepare('PRAGMA table_info(contacts)').all();
  const contactColumns = contactsInfo.map(col => col.name);
  console.log('Contacts columns:', contactColumns);

  // Check if contacts table has legacy email/phone columns that need migration
  const hasLegacyEmail = contactColumns.includes('email');
  const hasLegacyPhone = contactColumns.includes('phone');

  if (hasLegacyEmail || hasLegacyPhone) {
    console.log('  🔄 Migrating legacy contact fields...');
    
    // Build the migration query dynamically based on what columns exist
    let selectFields = ['id'];
    if (hasLegacyEmail) selectFields.push('email');
    if (hasLegacyPhone) selectFields.push('phone');
    
    const contactsWithLegacyData = db.prepare(`
      SELECT ${selectFields.join(', ')} FROM contacts 
      WHERE ${hasLegacyEmail ? 'email IS NOT NULL' : 'phone IS NOT NULL'}
      ${hasLegacyEmail && hasLegacyPhone ? 'OR phone IS NOT NULL' : ''}
    `).all();

    console.log(`  Found ${contactsWithLegacyData.length} contacts with legacy data`);

    for (const contact of contactsWithLegacyData) {
      // Migrate email if it exists and is not already in contact_methods
      if (hasLegacyEmail && contact.email) {
        const emailExists = db.prepare(
          'SELECT id FROM contact_methods WHERE contact_id = ? AND method_type = "email" AND value = ?'
        ).get(contact.id, contact.email);
        
        if (!emailExists) {
          const emailId = require('crypto').randomUUID();
          db.prepare(`
            INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, created_at, updated_at)
            VALUES (?, ?, 'email', 'work', ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          `).run(emailId, contact.id, contact.email);
        }
      }
      
      // Migrate phone if it exists and is not already in contact_methods
      if (hasLegacyPhone && contact.phone) {
        const phoneExists = db.prepare(
          'SELECT id FROM contact_methods WHERE contact_id = ? AND method_type = "phone" AND value = ?'
        ).get(contact.id, contact.phone);
        
        if (!phoneExists) {
          const phoneId = require('crypto').randomUUID();
          db.prepare(`
            INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, created_at, updated_at)
            VALUES (?, ?, 'phone', 'work', ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          `).run(phoneId, contact.id, contact.phone);
        }
      }
    }
    console.log('  ✅ Migrated legacy contact fields');
  }

  // 6. Create/update contact_details view
  console.log('👁️  Creating contact_details view...');
  db.exec('DROP VIEW IF EXISTS contact_details');
  db.exec(`
    CREATE VIEW contact_details AS
    SELECT 
      c.id,
      c.first_name,
      c.last_name,
      c.notes,
      c.last_contacted,
      c.created_at,
      c.updated_at,
      primary_email.value as email,
      primary_phone.value as phone,
      GROUP_CONCAT(CASE WHEN cm.method_type = 'email' THEN cm.value END, '; ') as all_emails,
      GROUP_CONCAT(CASE WHEN cm.method_type = 'phone' THEN cm.value END, '; ') as all_phones
    FROM contacts c
    LEFT JOIN contact_methods primary_email ON c.id = primary_email.contact_id 
      AND primary_email.method_type = 'email' AND primary_email.is_primary = 1
    LEFT JOIN contact_methods primary_phone ON c.id = primary_phone.contact_id 
      AND primary_phone.method_type = 'phone' AND primary_phone.is_primary = 1
    LEFT JOIN contact_methods cm ON c.id = cm.contact_id
    GROUP BY c.id, c.first_name, c.last_name, c.notes, c.last_contacted, c.created_at, c.updated_at, primary_email.value, primary_phone.value
  `);

  // 7. Ensure reminders table exists and has correct structure
  console.log('⏰ Checking reminders table...');
  
  // Check current reminders table structure
  const remindersInfo = db.prepare('PRAGMA table_info(reminders)').all();
  const reminderColumns = remindersInfo.map(col => col.name);
  console.log('Reminders columns:', reminderColumns);
  
  // The table exists but may need column updates
  if (reminderColumns.includes('reminder_date') && !reminderColumns.includes('remind_at')) {
    console.log('  🔄 Updating reminders table column names for consistency...');
    // Create new table with correct schema and migrate data
    db.exec(`
      CREATE TABLE reminders_new (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        remind_at DATETIME NOT NULL,
        is_completed BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);
    
    // Migrate existing data
    db.exec(`
      INSERT INTO reminders_new (id, contact_id, title, description, remind_at, is_completed, created_at, updated_at)
      SELECT 
        id,
        contact_id,
        title,
        description,
        reminder_date as remind_at,
        completed as is_completed,
        created_at,
        updated_at
      FROM reminders
    `);
    
    // Replace old table
    db.exec('DROP TABLE reminders');
    db.exec('ALTER TABLE reminders_new RENAME TO reminders');
    
    console.log('  ✅ Updated reminders table schema');
  } else if (!reminderColumns.length) {
    // Create table if it doesn't exist
    console.log('  📝 Creating reminders table...');
    db.exec(`
      CREATE TABLE reminders (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT,
        remind_at DATETIME NOT NULL,
        is_completed BOOLEAN DEFAULT 0,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);
    console.log('  ✅ Created reminders table');
  } else {
    console.log('  ✅ Reminders table already has correct structure');
  }

  // Create reminders indexes
  console.log('📊 Creating reminders indexes...');
  db.exec('CREATE INDEX IF NOT EXISTS idx_reminders_contact_id ON reminders(contact_id)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_reminders_remind_at ON reminders(remind_at)');
  db.exec('CREATE INDEX IF NOT EXISTS idx_reminders_completed ON reminders(is_completed)');

  // 8. Clean up legacy tables (only if migration was successful)
  const methodsCount = db.prepare('SELECT COUNT(*) as count FROM contact_methods').get().count;
  if (methodsCount > 0) {
    console.log('🧹 Cleaning up legacy tables...');
    if (hasContactEmails) {
      db.exec('DROP TABLE IF EXISTS contact_emails');
      console.log('  🗑️  Dropped contact_emails table');
    }
    if (hasContactPhones) {
      db.exec('DROP TABLE IF EXISTS contact_phones');
      console.log('  🗑️  Dropped contact_phones table');
    }
  }

  // 9. Update schema statistics
  console.log('📊 Schema statistics:');
  const finalTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
  console.log('Final tables:', finalTables.map(t => t.name));
  
  const contactCount = db.prepare('SELECT COUNT(*) as count FROM contacts').get().count;
  const methodCount = db.prepare('SELECT COUNT(*) as count FROM contact_methods').get().count;
  console.log(`Contacts: ${contactCount}, Contact Methods: ${methodCount}`);

  // Commit transaction
  db.exec('COMMIT');
  console.log('✅ Database schema fix completed successfully!');

} catch (error) {
  console.error('❌ Error fixing database schema:', error);
  db.exec('ROLLBACK');
  throw error;
} finally {
  db.close();
} 