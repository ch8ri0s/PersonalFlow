const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');
const fs = require('fs');

// Debug database connection to identify the SQLITE_ERROR cause
async function debugDatabaseConnection() {
  console.log('=== Database Connection Debug ===');
  
  // Test different possible database paths
  const possiblePaths = [
    path.join(os.homedir(), 'Library/Application Support/personalflow/database.db'),
    path.join(os.homedir(), 'Library/Application Support/personalflow-crm/database.db'),
    path.join(os.homedir(), 'Library/Application Support/Electron/database.db'),
    path.join(process.cwd(), 'userData', 'database.db')
  ];

  for (const dbPath of possiblePaths) {
    console.log(`\n--- Testing: ${dbPath} ---`);
    
    if (!fs.existsSync(dbPath)) {
      console.log('❌ File does not exist');
      continue;
    }
    
    try {
      const db = new Database(dbPath);
      console.log('✅ Database connection successful');
      
      // Test basic query
      const contactCount = db.prepare('SELECT COUNT(*) as count FROM contacts').get();
      console.log(`📊 Contact count: ${contactCount.count}`);
      
      // Test contact_methods table
      const methodCount = db.prepare('SELECT COUNT(*) as count FROM contact_methods').get();
      console.log(`📊 Contact methods count: ${methodCount.count}`);
      
      // Test the problematic query with one of the failing contact IDs
      const contactId = '4c98f734-9ea1-42c7-a9c6-3b68004c1ba7';
      try {
        const stmt = db.prepare('SELECT * FROM contact_methods WHERE contact_id = ? ORDER BY method_type, is_primary DESC, created_at ASC');
        const results = stmt.all(contactId);
        console.log(`✅ Contact methods query successful: ${results.length} results`);
        
        // Test with binding different ways
        const stmt2 = db.prepare('SELECT * FROM contact_methods WHERE contact_id = ?');
        const results2 = stmt2.all([contactId]);
        console.log(`✅ Alternative query binding successful: ${results2.length} results`);
        
      } catch (queryError) {
        console.log(`❌ Contact methods query failed:`, queryError.message);
        console.log(`   Error code: ${queryError.code}`);
      }
      
      // Test database pragmas and settings
      try {
        const journalMode = db.pragma('journal_mode', { simple: true });
        const foreignKeys = db.pragma('foreign_keys', { simple: true });
        const busyTimeout = db.pragma('busy_timeout', { simple: true });
        
        console.log(`⚙️  Journal mode: ${journalMode}`);
        console.log(`⚙️  Foreign keys: ${foreignKeys}`);
        console.log(`⚙️  Busy timeout: ${busyTimeout}`);
        
      } catch (pragmaError) {
        console.log(`❌ Pragma queries failed:`, pragmaError.message);
      }
      
      db.close();
      console.log('✅ Database closed successfully');
      
    } catch (error) {
      console.log(`❌ Database connection failed:`, error.message);
      console.log(`   Error code: ${error.code}`);
      console.log(`   Error errno: ${error.errno}`);
    }
  }
  
  console.log('\n=== Debug Complete ===');
}

debugDatabaseConnection().catch(console.error); 