#!/usr/bin/env node

/**
 * Database Reset Script
 * Deletes the existing database file and migration tracking to start fresh
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const appName = 'personalflow';
const userDataPath = path.join(os.homedir(), 'Library', 'Application Support', appName);
const dbPath = path.join(userDataPath, 'database.db');
const walPath = path.join(userDataPath, 'database.db-wal');
const shmPath = path.join(userDataPath, 'database.db-shm');

console.log('🔄 Resetting PersonalFlow database...');
console.log(`📁 User data path: ${userDataPath}`);

// Delete database files if they exist
const filesToDelete = [dbPath, walPath, shmPath];

let deletedCount = 0;
filesToDelete.forEach(filePath => {
  if (fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
      console.log(`✅ Deleted: ${path.basename(filePath)}`);
      deletedCount++;
    } catch (error) {
      console.error(`❌ Failed to delete ${path.basename(filePath)}: ${error.message}`);
    }
  }
});

if (deletedCount === 0) {
  console.log('ℹ️  No database files found to delete.');
} else {
  console.log(`✨ Deleted ${deletedCount} database file(s).`);
}

console.log('');
console.log('✅ Database reset complete!');
console.log('');
console.log('Next steps:');
console.log('1. Run: npm run migration:up');
console.log('2. The new schema migration (20250731000000-reset-to-graph-schema.ts) will create the fresh schema');