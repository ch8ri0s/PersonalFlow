#!/usr/bin/env node

/**
 * Cleanup script to remove duplicate contact methods
 * This script removes duplicate email/phone entries for the same contact
 */

const Database = require('better-sqlite3');
const path = require('path');
const os = require('os');

function findDatabasePath() {
  // Try common locations including Application Support
  const possiblePaths = [
    path.join(os.homedir(), 'Library', 'Application Support', 'PersonalFlow CRM', 'database.db'),
    path.join(os.homedir(), 'Library', 'Application Support', 'PersonalFlow CRM', 'personalflow.db'),
    path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'database.db'),
    path.join(os.homedir(), 'Library', 'Application Support', 'personalflow', 'personalflow.db'),
    path.join(os.homedir(), '.personalflow', 'database.db'),
    path.join(os.homedir(), '.personalflow', 'personalflow.db'),
    path.join(process.cwd(), 'database.db'),
    path.join(process.cwd(), 'personalflow.db')
  ];

  for (const dbPath of possiblePaths) {
    try {
      const db = new Database(dbPath);
      db.close();
      return dbPath;
    } catch (error) {
      continue;
    }
  }

  throw new Error('Could not find database file');
}

async function cleanupDuplicates() {
  const dbPath = findDatabasePath();
  console.log(`📂 Using database: ${dbPath}`);
  
  const db = new Database(dbPath);
  
  try {
    // Enable foreign keys
    db.exec('PRAGMA foreign_keys = ON;');
    
    console.log('🔍 Finding duplicate contact methods...');
    
    // Find duplicates (same contact_id, method_type, and value)
    const duplicates = db.prepare(`
      SELECT contact_id, method_type, value, COUNT(*) as count
      FROM contact_methods 
      GROUP BY contact_id, method_type, value 
      HAVING COUNT(*) > 1
    `).all();
    
    console.log(`Found ${duplicates.length} sets of duplicates`);
    
    if (duplicates.length === 0) {
      console.log('✅ No duplicates found!');
      return;
    }
    
    // For each duplicate group, keep the first one and delete the rest
    for (const duplicate of duplicates) {
      console.log(`🧹 Cleaning up ${duplicate.count} duplicates for ${duplicate.method_type}: ${duplicate.value}`);
      
      // Get all IDs for this duplicate group
      const ids = db.prepare(`
        SELECT id FROM contact_methods 
        WHERE contact_id = ? AND method_type = ? AND value = ?
        ORDER BY created_at ASC
      `).all(duplicate.contact_id, duplicate.method_type, duplicate.value);
      
      // Keep the first one, delete the rest
      const idsToDelete = ids.slice(1).map(row => row.id);
      
      if (idsToDelete.length > 0) {
        const placeholders = idsToDelete.map(() => '?').join(',');
        db.prepare(`DELETE FROM contact_methods WHERE id IN (${placeholders})`).run(...idsToDelete);
        console.log(`   Deleted ${idsToDelete.length} duplicate records`);
      }
    }
    
    console.log('✅ Cleanup completed!');
    
    // Show final stats
    const totalMethods = db.prepare('SELECT COUNT(*) as count FROM contact_methods').get().count;
    console.log(`📊 Total contact methods remaining: ${totalMethods}`);
    
  } catch (error) {
    console.error('❌ Error during cleanup:', error);
  } finally {
    db.close();
  }
}

cleanupDuplicates().catch(console.error);