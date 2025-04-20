/**
 * Simple Database Fix Script
 */
import fs from 'fs';
import path from 'path';
import sqlite3 from 'better-sqlite3';
import crypto from 'crypto';

// Define paths
const userData = path.join(process.cwd(), 'userData');
const dbPath = path.join(userData, 'database.db');
const encryptionKeyPath = path.join(userData, 'encryption.key');

console.log('Database Fix Utility');
console.log(`Using userData path: ${userData}`);
console.log(`Database path: ${dbPath}`);

/**
 * Format file size in human-readable format
 */
function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return bytes + ' bytes';
  } else if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(2) + ' KB';
  } else {
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }
}

/**
 * Create all required tables
 */
async function createTables(db: sqlite3.Database): Promise<void> {
  // Enable foreign keys
  db.pragma('foreign_keys = ON');
  
  try {
    // Create settings table
    db.exec(`
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT,
        encrypted INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('Settings table created or exists');
    
    // Create contacts table
    db.exec(`
      CREATE TABLE IF NOT EXISTS contacts (
        id TEXT PRIMARY KEY,
        first_name TEXT,
        last_name TEXT,
        email TEXT,
        phone TEXT,
        company TEXT,
        job_title TEXT,
        notes TEXT,
        linkedin TEXT,
        twitter TEXT,
        website TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log('Contacts table created or exists');
    
    // Create reminders table
    db.exec(`
      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        title TEXT NOT NULL,
        description TEXT,
        reminder_date TIMESTAMP,
        completed INTEGER DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);
    console.log('Reminders table created or exists');
    
    // Create notes table
    db.exec(`
      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        content TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);
    console.log('Notes table created or exists');
    
    // Create attachments table
    db.exec(`
      CREATE TABLE IF NOT EXISTS attachments (
        id TEXT PRIMARY KEY,
        contact_id TEXT,
        filename TEXT,
        original_filename TEXT,
        mime_type TEXT,
        size INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
      )
    `);
    console.log('Attachments table created or exists');
  } catch (error) {
    const err = error as Error;
    console.error('Error creating tables:', err.message);
    throw err;
  }
}

// Main function
async function main(): Promise<void> {
  // Ensure userData directory exists
  if (!fs.existsSync(userData)) {
    fs.mkdirSync(userData, { recursive: true });
    console.log(`Created userData directory: ${userData}`);
  }

  // Check if database file exists
  if (fs.existsSync(dbPath)) {
    try {
      const stats = fs.statSync(dbPath);
      console.log(`Database file exists (${formatFileSize(stats.size)})`);
      
      // Check permissions
      let permissionsDesc = '';
      
      try {
        fs.accessSync(dbPath, fs.constants.R_OK);
        permissionsDesc += 'Readable: Yes | ';
      } catch (e) {
        permissionsDesc += 'Readable: No | ';
      }
      
      try {
        fs.accessSync(dbPath, fs.constants.W_OK);
        permissionsDesc += 'Writable: Yes';
      } catch (e) {
        permissionsDesc += 'Writable: No';
      }
      
      console.log(`Database file permissions: ${permissionsDesc}`);
      
      // If permissions are wrong, fix them
      if (permissionsDesc.includes('No')) {
        try {
          console.log('Attempting to fix permissions...');
          fs.chmodSync(dbPath, 0o600);
          console.log('Fixed database file permissions');
        } catch (error) {
          const err = error as Error;
          console.error('Failed to fix permissions:', err.message);
        }
      }
    } catch (error) {
      const err = error as Error;
      console.error('Error checking database file:', err.message);
    }
  } else {
    console.log('Database file does not exist yet. Will be created.');
  }

  // Create encryption key if it doesn't exist
  if (!fs.existsSync(encryptionKeyPath)) {
    try {
      const encryptionKey = crypto.randomBytes(32);
      
      // Ensure directory exists
      const keyDir = path.dirname(encryptionKeyPath);
      if (!fs.existsSync(keyDir)) {
        fs.mkdirSync(keyDir, { recursive: true });
      }
      
      fs.writeFileSync(encryptionKeyPath, encryptionKey, { mode: 0o600 });
      console.log('Generated new encryption key');
    } catch (error) {
      const err = error as Error;
      console.error('Error creating encryption key:', err.message);
    }
  }

  // Connect to database and create tables
  try {
    const db = sqlite3(dbPath, { fileMustExist: false });
    console.log('Connected to database');
    
    await createTables(db);
    db.close();
    console.log('Database connection closed');
  } catch (error) {
    const err = error as Error;
    console.error('Error with database operations:', err.message);
    process.exit(1);
  }
}

// Run the main function if this file is executed directly
if (require.main === module) {
  main().catch((error) => {
    console.error('Unhandled error:', error);
    process.exit(1);
  });
}

export { main as fixDatabase }; 