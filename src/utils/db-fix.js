/**
 * Simple Database Fix Script
 */
const fs = require('fs');
const path = require('path');
const sqlite3 = require('sqlite3').verbose();

// Define paths
const userData = path.join(process.cwd(), 'userData');
const dbPath = path.join(userData, 'database.db');
const encryptionKeyPath = path.join(userData, 'encryption.key');

console.log('Database Fix Utility');
console.log(`Using userData path: ${userData}`);
console.log(`Database path: ${dbPath}`);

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
        console.error('Failed to fix permissions:', error.message);
      }
    }
  } catch (error) {
    console.error('Error checking database file:', error.message);
  }
} else {
  console.log('Database file does not exist yet. Will be created.');
}

// Create encryption key if it doesn't exist
if (!fs.existsSync(encryptionKeyPath)) {
  try {
    const crypto = require('crypto');
    const encryptionKey = crypto.randomBytes(32);
    
    // Ensure directory exists
    const keyDir = path.dirname(encryptionKeyPath);
    if (!fs.existsSync(keyDir)) {
      fs.mkdirSync(keyDir, { recursive: true });
    }
    
    fs.writeFileSync(encryptionKeyPath, encryptionKey, { mode: 0o600 });
    console.log('Generated new encryption key');
  } catch (error) {
    console.error('Error creating encryption key:', error.message);
  }
}

// Connect to database and create tables
const db = new sqlite3.Database(dbPath, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
    process.exit(1);
  }
  
  console.log('Connected to database');
  
  // Create tables
  createTables(db)
    .then(() => {
      console.log('Tables created or verified');
      db.close();
      console.log('Database connection closed');
    })
    .catch(error => {
      console.error('Error creating tables:', error.message);
      db.close();
      process.exit(1);
    });
});

/**
 * Create all required tables
 */
async function createTables(db) {
  return new Promise((resolve, reject) => {
    // Enable foreign keys
    db.run('PRAGMA foreign_keys = ON', function(err) {
      if (err) {
        console.warn('Warning: Could not enable foreign keys:', err.message);
      }
      
      // Create settings table
      db.run(`
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT,
          encrypted INTEGER DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `, function(err) {
        if (err) {
          return reject(new Error(`Failed to create settings table: ${err.message}`));
        }
        
        console.log('Settings table created or exists');
        
        // Create contacts table
        db.run(`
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
        `, function(err) {
          if (err) {
            return reject(new Error(`Failed to create contacts table: ${err.message}`));
          }
          
          console.log('Contacts table created or exists');
          
          // Create reminders table
          db.run(`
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
          `, function(err) {
            if (err) {
              return reject(new Error(`Failed to create reminders table: ${err.message}`));
            }
            
            console.log('Reminders table created or exists');
            
            // Create notes table
            db.run(`
              CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                contact_id TEXT,
                content TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
              )
            `, function(err) {
              if (err) {
                return reject(new Error(`Failed to create notes table: ${err.message}`));
              }
              
              console.log('Notes table created or exists');
              
              // Create attachments table
              db.run(`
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
              `, function(err) {
                if (err) {
                  return reject(new Error(`Failed to create attachments table: ${err.message}`));
                }
                
                console.log('Attachments table created or exists');
                resolve();
              });
            });
          });
        });
      });
    });
  });
}

/**
 * Format file size in human-readable format
 */
function formatFileSize(bytes) {
  if (bytes < 1024) {
    return bytes + ' bytes';
  } else if (bytes < 1024 * 1024) {
    return (bytes / 1024).toFixed(2) + ' KB';
  } else {
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }
} 