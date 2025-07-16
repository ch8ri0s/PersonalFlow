/**
 * Simple migration runner for PersonalFlow CRM
 * This script runs pending migrations to update the database schema
 */

const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

// Database path - match what the application actually uses
const DB_PATH = process.env.DB_PATH || path.join(
  require('os').homedir(), 
  'Library/Application Support/personalflow/database.sqlite'
);

console.log('🔄 PersonalFlow CRM Migration Runner');
console.log(`📁 Database path: ${DB_PATH}`);

// Check if database exists
if (!fs.existsSync(DB_PATH)) {
  console.error('❌ Database file not found. Please run the application first to create the database.');
  process.exit(1);
}

// Connect to database
const db = new Database(DB_PATH);

// Ensure migrations table exists
db.exec(`
  CREATE TABLE IF NOT EXISTS migrations (
    name TEXT PRIMARY KEY,
    executed_at TEXT NOT NULL
  )
`);

// Check if company tracking migration has been run
const migrationName = '20241227000000-enhance-company-tracking.ts';
const existingMigration = db.prepare('SELECT name FROM migrations WHERE name = ?').get(migrationName);

if (existingMigration) {
  console.log('✅ Company tracking migration already applied');
} else {
  console.log('🚀 Running company tracking migration...');
  
  try {
    // First, check what tables exist
    console.log('🔍 Checking existing tables...');
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all();
    const tableNames = tables.map(t => t.name);
    console.log('   📋 Existing tables:', tableNames.join(', '));
    
    // Create companies table if it doesn't exist
    if (!tableNames.includes('companies')) {
      console.log('📝 Creating companies table...');
      db.exec(`
        CREATE TABLE companies (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          website TEXT,
          industry TEXT,
          domain TEXT,
          sector TEXT,
          confidence_score REAL,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )
      `);
      console.log('   ✓ Created companies table');
    } else {
      console.log('   ℹ️ companies table already exists');
    }
    
    // Create people_companies table if it doesn't exist
    if (!tableNames.includes('people_companies')) {
      console.log('📝 Creating people_companies table...');
      db.exec(`
        CREATE TABLE people_companies (
          id TEXT PRIMARY KEY,
          person_id TEXT NOT NULL,
          company_id TEXT NOT NULL,
          position TEXT,
          start_date INTEGER,
          end_date INTEGER,
          is_current BOOLEAN DEFAULT 1,
          confidence_score REAL,
          detection_method TEXT DEFAULT 'manual',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE CASCADE,
          FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
        )
      `);
      console.log('   ✓ Created people_companies table');
    } else {
      console.log('   ℹ️ people_companies table already exists');
    }
    
    // Now add missing columns to companies table if they don't exist
    console.log('📝 Adding missing columns to companies table...');
    const tableInfo = db.prepare('PRAGMA table_info(companies)').all();
    const existingColumns = tableInfo.map(col => col.name);
    
    if (!existingColumns.includes('domain')) {
      db.exec('ALTER TABLE companies ADD COLUMN domain TEXT;');
      console.log('   ✓ Added domain column');
    } else {
      console.log('   ℹ️ domain column already exists');
    }
    
    if (!existingColumns.includes('sector')) {
      db.exec('ALTER TABLE companies ADD COLUMN sector TEXT;');
      console.log('   ✓ Added sector column');
    } else {
      console.log('   ℹ️ sector column already exists');
    }
    
    if (!existingColumns.includes('confidence_score')) {
      db.exec('ALTER TABLE companies ADD COLUMN confidence_score REAL;');
      console.log('   ✓ Added confidence_score column');
    } else {
      console.log('   ℹ️ confidence_score column already exists');
    }
    
    // Add indexes
    console.log('📊 Creating indexes...');
    db.exec('CREATE INDEX IF NOT EXISTS idx_companies_domain ON companies(domain);');
    db.exec('CREATE INDEX IF NOT EXISTS idx_companies_sector ON companies(sector);');
    db.exec('CREATE INDEX IF NOT EXISTS idx_companies_industry ON companies(industry);');
    console.log('   ✓ Created performance indexes');
    
    // Check people_companies table columns
    console.log('📝 Updating people_companies table...');
    const peopleCompaniesInfo = db.prepare('PRAGMA table_info(people_companies)').all();
    const peopleCompaniesColumns = peopleCompaniesInfo.map(col => col.name);
    
    if (!peopleCompaniesColumns.includes('confidence_score')) {
      db.exec('ALTER TABLE people_companies ADD COLUMN confidence_score REAL;');
      console.log('   ✓ Added confidence_score column to people_companies');
    } else {
      console.log('   ℹ️ confidence_score column already exists in people_companies');
    }
    
    if (!peopleCompaniesColumns.includes('detection_method')) {
      db.exec("ALTER TABLE people_companies ADD COLUMN detection_method TEXT DEFAULT 'manual';");
      console.log('   ✓ Added detection_method column to people_companies');
    } else {
      console.log('   ℹ️ detection_method column already exists in people_companies');
    }
    
    // Mark migration as completed
    db.prepare('INSERT INTO migrations (name, executed_at) VALUES (?, ?)').run(
      migrationName,
      new Date().toISOString()
    );
    
    console.log('✅ Company tracking migration completed successfully!');
    
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    process.exit(1);
  }
}

// Verify the schema
console.log('🔍 Verifying database schema...');
const companiesInfo = db.prepare('PRAGMA table_info(companies)').all();
const requiredColumns = ['domain', 'sector', 'confidence_score'];
const missingColumns = requiredColumns.filter(col => 
  !companiesInfo.some(info => info.name === col)
);

if (missingColumns.length === 0) {
  console.log('✅ All required columns are present in companies table');
} else {
  console.log('⚠️ Missing columns in companies table:', missingColumns);
}

// Close database
db.close();
console.log('🎉 Migration process completed!'); 