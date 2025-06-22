/**
 * Check backup files for contacts
 */
const Database = require('better-sqlite3');
const path = require('path');

console.log('🔍 Checking backup files for contacts...\n');

const backupFiles = [
  "/Users/olivier/Library/Application Support/personalflow/database.sqlite.backup-2025-04-20T08-43-40.734Z",
  "/Users/olivier/Library/Application Support/personalflow/database.sqlite.backup-2025-04-20T08-46-33.701Z",
  "/Users/olivier/Library/Application Support/personalflow/database.sqlite.backup-2025-04-20T08-49-49.356Z",
  "/Users/olivier/Library/Application Support/personalflow/database.sqlite.backup-2025-04-20T08-57-11.038Z",
  "/Users/olivier/Library/Application Support/personalflow/database.sqlite.backup-2025-04-20T09-00-49.764Z"
];

function checkBackupFile(backupPath) {
  console.log(`📋 Checking backup: ${path.basename(backupPath)}`);
  
  try {
    const db = new Database(backupPath);
    
    // Check all tables that might contain contacts
    const tables = db.prepare(`
      SELECT name FROM sqlite_master 
      WHERE type='table' 
      ORDER BY name
    `).all();
    
    console.log(`   All tables: ${tables.map(t => t.name).join(', ')}`);
    
    // Look for contacts or people tables
    const contactTables = tables.filter(t => 
      t.name.includes('contact') || 
      t.name.includes('people') || 
      t.name.includes('person')
    );
    
    if (contactTables.length > 0) {
      console.log(`   Contact-related tables: ${contactTables.map(t => t.name).join(', ')}`);
      
      for (const table of contactTables) {
        const count = db.prepare(`SELECT COUNT(*) as count FROM ${table.name}`).get();
        console.log(`   - ${table.name}: ${count.count} records`);
        
        if (count.count > 0) {
          // Show sample data
          const sample = db.prepare(`SELECT * FROM ${table.name} LIMIT 3`).all();
          console.log(`     Sample data from ${table.name}:`);
          sample.forEach((row, i) => {
            console.log(`       ${i + 1}:`, row);
          });
        }
      }
    }
    
    // Also check for any table with data
    console.log(`   Tables with data:`);
    for (const table of tables) {
      try {
        const count = db.prepare(`SELECT COUNT(*) as count FROM ${table.name}`).get();
        if (count.count > 0) {
          console.log(`     - ${table.name}: ${count.count} records`);
        }
      } catch (error) {
        // Skip tables we can't query
      }
    }
    
    db.close();
    console.log('');
    
  } catch (error) {
    console.log(`   ❌ Error accessing backup: ${error.message}\n`);
  }
}

// Check the most recent backup first
console.log('Checking most recent backup first...');
checkBackupFile(backupFiles[backupFiles.length - 1]);

// If no contacts found, check others
console.log('Checking other backups...');
for (let i = backupFiles.length - 2; i >= 0; i--) {
  checkBackupFile(backupFiles[i]);
}

console.log('🔍 Backup investigation complete!');