/**
 * Investigate missing contacts and find where they are
 */
const Database = require('better-sqlite3');
const path = require('path');

// Check both possible database locations
const APP_DB = "/Users/olivier/Library/Application Support/personalflow/database.sqlite";
const PROJECT_DB = path.join(process.cwd(), 'userData', 'database.db');

console.log('🔍 Investigating missing contacts...\n');

function checkDatabase(dbPath, name) {
  console.log(`📋 Checking ${name}: ${dbPath}`);
  
  try {
    const db = new Database(dbPath);
    
    // Check all tables that might contain contacts
    const tables = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND (name LIKE '%contact%' OR name LIKE '%people%')
      ORDER BY name
    `).all();
    
    console.log(`   Tables found: ${tables.map(t => t.name).join(', ')}`);
    
    for (const table of tables) {
      const count = db.prepare(`SELECT COUNT(*) as count FROM ${table.name}`).get();
      console.log(`   - ${table.name}: ${count.count} records`);
      
      if (count.count > 0) {
        // Show sample data structure
        const sample = db.prepare(`SELECT * FROM ${table.name} LIMIT 1`).get();
        console.log(`     Sample structure:`, Object.keys(sample));
        
        // If this looks like contacts, show first few
        if (table.name.includes('contact') || table.name.includes('people')) {
          const contacts = db.prepare(`SELECT * FROM ${table.name} LIMIT 3`).all();
          console.log(`     Sample data:`, contacts);
        }
      }
    }
    
    // Check for backup tables
    const backupTables = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' AND name LIKE '%backup%'
    `).all();
    
    if (backupTables.length > 0) {
      console.log(`   Backup tables: ${backupTables.map(t => t.name).join(', ')}`);
      for (const table of backupTables) {
        const count = db.prepare(`SELECT COUNT(*) as count FROM ${table.name}`).get();
        console.log(`   - ${table.name}: ${count.count} records`);
      }
    }
    
    db.close();
    console.log('');
    
  } catch (error) {
    console.log(`   ❌ Error accessing database: ${error.message}\n`);
  }
}

// Check if there are backup files
console.log('🔍 Checking for backup files...');
const fs = require('fs');
const backupDir = "/Users/olivier/Library/Application Support/personalflow/backups";
if (fs.existsSync(backupDir)) {
  const backups = fs.readdirSync(backupDir);
  console.log(`   Found backups: ${backups.join(', ')}`);
  
  // Check latest backup
  if (backups.length > 0) {
    const latestBackup = backups.sort().pop();
    const backupPath = path.join(backupDir, latestBackup);
    checkDatabase(backupPath, 'Latest Backup');
  }
} else {
  console.log('   No backup directory found\n');
}

// Check main database files
checkDatabase(APP_DB, 'Application Database');

if (fs.existsSync(PROJECT_DB)) {
  checkDatabase(PROJECT_DB, 'Project Database');
} else {
  console.log(`📋 Project Database: ${PROJECT_DB} - Does not exist\n`);
}

// Check for other database files in app support
const appSupportDir = "/Users/olivier/Library/Application Support/personalflow";
const files = fs.readdirSync(appSupportDir).filter(f => f.includes('database') || f.endsWith('.db') || f.endsWith('.sqlite'));
console.log(`🗂️  All database-related files in app support:`);
files.forEach(file => {
  const filePath = path.join(appSupportDir, file);
  const stats = fs.statSync(filePath);
  console.log(`   - ${file} (${Math.round(stats.size / 1024)} KB, modified: ${stats.mtime.toISOString()})`);
});

console.log('\n🔍 Investigation complete!');