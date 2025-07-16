/**
 * Fix production database script
 * Targets the actual production database in macOS Application Support
 */
const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');

// Production database path
const dbPath = path.join(
  os.homedir(),
  'Library/Application Support/personalflow/database.db'
);

console.log(`🔧 Fixing production database: ${dbPath}`);

try {
  const db = new Database(dbPath);
  
  console.log('📋 Current tables before fix:');
  const tablesBefore = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  tablesBefore.forEach(table => console.log(`  - ${table.name}`));
  
  // Check and create missing tables
  console.log('\n🔍 Checking for missing tables...');
  
  // 1. Check and create reminders table
  const reminderExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='reminders'").get();
  if (!reminderExists) {
    console.log('Creating reminders table...');
    db.exec(`
      CREATE TABLE reminders (
        id TEXT PRIMARY KEY,
        contact_id TEXT NOT NULL,
        remind_at INTEGER NOT NULL,
        note TEXT,
        is_completed BOOLEAN NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
        updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);
    
    // Create indexes for reminders
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_reminders_contact_id ON reminders(contact_id);
      CREATE INDEX IF NOT EXISTS idx_reminders_remind_at ON reminders(remind_at);
      CREATE INDEX IF NOT EXISTS idx_reminders_is_completed ON reminders(is_completed);
    `);
    
    console.log('✅ Reminders table created successfully');
  } else {
    console.log('✅ Reminders table already exists');
  }
  
  // 2. Check and create linkedin_credentials table
  const linkedinExists = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='linkedin_credentials'").get();
  if (!linkedinExists) {
    console.log('Creating linkedin_credentials table...');
    db.exec(`
      CREATE TABLE linkedin_credentials (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        password TEXT,
        cookies TEXT,
        session_data TEXT,
        is_active BOOLEAN NOT NULL DEFAULT 1,
        last_used_at INTEGER,
        created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now')),
        updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
      )
    `);
    
    // Create indexes for linkedin_credentials
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_linkedin_credentials_email ON linkedin_credentials(email);
      CREATE INDEX IF NOT EXISTS idx_linkedin_credentials_is_active ON linkedin_credentials(is_active);
    `);
    
    console.log('✅ LinkedIn credentials table created successfully');
  } else {
    console.log('✅ LinkedIn credentials table already exists');
  }
  
  // 3. Check contact_methods table and ensure it has proper data
  const contactMethodsCount = db.prepare("SELECT COUNT(*) as count FROM contact_methods").get();
  console.log(`📊 Contact methods count: ${contactMethodsCount.count}`);
  
  // 4. Check contact_emails table and migrate if needed
  const contactEmailsCount = db.prepare("SELECT COUNT(*) as count FROM contact_emails").get();
  console.log(`📊 Contact emails count: ${contactEmailsCount.count}`);
  
  if (contactEmailsCount.count > 0 && contactMethodsCount.count === 0) {
    console.log('📧 Migrating contact emails to contact_methods...');
    db.exec(`
      INSERT INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, created_at, updated_at)
      SELECT 
        'email-' || id as id,
        contact_id,
        'email' as method_type,
        COALESCE(type, 'work') as subtype,
        email as value,
        COALESCE(is_primary, 0) as is_primary,
        COALESCE(created_at, strftime('%s', 'now')) as created_at,
        COALESCE(updated_at, strftime('%s', 'now')) as updated_at
      FROM contact_emails
    `);
    console.log('✅ Contact emails migrated to contact_methods');
  }
  
  // 5. Check contact_phones table and migrate if needed
  const contactPhonesCount = db.prepare("SELECT COUNT(*) as count FROM contact_phones").get();
  console.log(`📊 Contact phones count: ${contactPhonesCount.count}`);
  
  if (contactPhonesCount.count > 0) {
    console.log('📱 Migrating contact phones to contact_methods...');
    db.exec(`
      INSERT OR IGNORE INTO contact_methods (id, contact_id, method_type, subtype, value, is_primary, created_at, updated_at)
      SELECT 
        'phone-' || id as id,
        contact_id,
        'phone' as method_type,
        COALESCE(type, 'work') as subtype,
        phone as value,
        COALESCE(is_primary, 0) as is_primary,
        COALESCE(created_at, strftime('%s', 'now')) as created_at,
        COALESCE(updated_at, strftime('%s', 'now')) as updated_at
      FROM contact_phones
    `);
    console.log('✅ Contact phones migrated to contact_methods');
  }
  
  // 6. Verify final state
  console.log('\n📋 Final table list:');
  const tablesAfter = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all();
  tablesAfter.forEach(table => console.log(`  - ${table.name}`));
  
  console.log('\n📊 Final counts:');
  const contactsCount = db.prepare("SELECT COUNT(*) as count FROM contacts").get();
  const finalContactMethodsCount = db.prepare("SELECT COUNT(*) as count FROM contact_methods").get();
  const remindersCount = db.prepare("SELECT COUNT(*) as count FROM reminders").get();
  
  console.log(`  - Contacts: ${contactsCount.count}`);
  console.log(`  - Contact methods: ${finalContactMethodsCount.count}`);
  console.log(`  - Reminders: ${remindersCount.count}`);
  
  db.close();
  console.log('\n✅ Production database fix completed successfully!');
  
} catch (error) {
  console.error('❌ Error fixing production database:', error);
  process.exit(1);
} 