const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const logger = require('../utils/logger');
const { sqlEscape } = require('../utils/dbHelpers');

// Handle running outside of Electron
let app;
try {
  // Try to load electron directly
  const { app: electronApp } = require('electron');
  app = electronApp;
} catch (error) {
  // Create mock app for running in Node.js environment
  app = {
    getPath: (name) => {
      if (name === 'userData') {
        return path.join(process.cwd(), 'userData');
      }
      return '';
    }
  };
  console.log('DatabaseService: Running with mock Electron app');
}

/**
 * DatabaseService handles all database operations with encryption
 */
class DatabaseService {
  // Static property to track if instance is already created (Singleton pattern)
  static instance = null;
  
  // Database connection states
  static CONNECTION_STATES = {
    DISCONNECTED: 'disconnected',
    CONNECTED: 'connected',
    CONNECTING: 'connecting',
    ERROR: 'error'
  };

  /**
   * Get the singleton instance of DatabaseService
   * @param {string} dbPath - Path to the database file
   * @param {string} encryptionKeyPath - Path to the encryption key file
   * @returns {DatabaseService} - The singleton instance
   */
  static getInstance(dbPath, encryptionKeyPath) {
    if (!DatabaseService.instance) {
      DatabaseService.instance = new DatabaseService(dbPath, encryptionKeyPath);
    }
    return DatabaseService.instance;
  }

  constructor(dbPath, encryptionKeyPath) {
    // If instance exists, return it (enforce singleton pattern)
    if (DatabaseService.instance) {
      return DatabaseService.instance;
    }

    this.dbPath = dbPath || path.join(app.getPath('userData'), 'database.db');
    this.encryptionKeyPath = encryptionKeyPath || path.join(app.getPath('userData'), 'encryption.key');
    this.db = null;
    this.encryptionKey = null;
    this.initialized = false;
    this.initializing = false;
    this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
    this.connectionAttempts = 0;
    this.maxConnectionAttempts = 3;
    this.testMode = process.env.NODE_ENV === 'test';
    
    // Store instance in static property (singleton pattern)
    DatabaseService.instance = this;
  }

  /**
   * Initialize the database service
   * @param {Object} options - Initialization options
   * @returns {Promise<boolean>} - True if initialization was successful
   */
  async initialize(options = {}) {
    if (this.initialized) return true;
    if (this.initializing) return false;
    
    this.initializing = true;
    
    try {
      logger.info('Initializing database service');
      
      // Create database directory if it doesn't exist
      const dbDir = path.dirname(this.dbPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
        logger.info(`Created database directory: ${dbDir}`);
      }
      
      // Check if we're in test mode
      if (this.testMode) {
        logger.info('Running in test mode');
        // If in test mode and file exists, make a copy
        if (fs.existsSync(this.dbPath)) {
          const backupPath = `${this.dbPath}.backup`;
          fs.copyFileSync(this.dbPath, backupPath);
          logger.info(`Backup created at ${backupPath}`);
        }
      }
      
      // Check file permissions before trying to open the database
      await this.ensureDatabaseFilePermissions();
      
      // Initialize encryption
      await this.initializeEncryption();
      
      // Open database connection
      await this.connect();
      
      // Initialize schema (creates tables if they don't exist)
      await this.initializeSchema();
      
      this.initialized = true;
      this.initializing = false;
      logger.info('Database service initialized successfully');
      return true;
    } catch (error) {
      this.connectionState = DatabaseService.CONNECTION_STATES.ERROR;
      this.initializing = false;
      logger.error('Failed to initialize database service', { error: error.message, stack: error.stack });
      throw error;
    }
  }

  /**
   * Ensure the database file has the correct permissions
   */
  async ensureDatabaseFilePermissions() {
    try {
      // Check if database file exists
      const fileExists = fs.existsSync(this.dbPath);
      
      if (fileExists) {
        try {
          // Try to check file permissions
          const stats = fs.statSync(this.dbPath);
          
          // On non-Windows platforms, check permissions
          if (process.platform !== 'win32') {
            const mode = stats.mode;
            const isReadable = (mode & fs.constants.S_IRUSR) !== 0;
            const isWritable = (mode & fs.constants.S_IWUSR) !== 0;
            
            if (!isReadable || !isWritable) {
              logger.warn(`Database file has incorrect permissions: ${this.dbPath}`);
              
              // Try to fix permissions (owner read/write)
              fs.chmodSync(this.dbPath, 0o600);
              logger.info('Fixed database file permissions to 0o600');
            }
          }
          
          // Ensure we can actually read the file
          fs.accessSync(this.dbPath, fs.constants.R_OK | fs.constants.W_OK);
          logger.info('Database file permissions verified');
        } catch (error) {
          logger.error('Error checking database file permissions', { error: error.message });
          
          // Attempt to recover by recreating the file
          try {
            logger.warn('Attempting to delete and recreate database file');
            
            // Make a backup if possible
            try {
              const backupPath = `${this.dbPath}.old`;
              fs.copyFileSync(this.dbPath, backupPath);
              logger.info(`Created backup at ${backupPath}`);
            } catch (backupError) {
              logger.warn('Could not create backup before recreating database file', { error: backupError.message });
            }
            
            // Remove and recreate
            fs.unlinkSync(this.dbPath);
            fs.writeFileSync(this.dbPath, '', { mode: 0o600 });
            logger.info('Successfully recreated database file');
          } catch (recreateError) {
            logger.error('Failed to recreate database file', { error: recreateError.message });
            throw new Error(`Cannot access or create database file: ${recreateError.message}`);
          }
        }
      } else {
        // Create empty file with appropriate permissions
        logger.info(`Creating new database file: ${this.dbPath}`);
        fs.writeFileSync(this.dbPath, '', { mode: 0o600 });
        logger.info('Created new database file with correct permissions');
      }
      
      return true;
    } catch (error) {
      logger.error('Fatal error ensuring database file permissions', { error: error.message });
      throw error;
    }
  }

  /**
   * Initialize database encryption
   */
  async initializeEncryption() {
    try {
      // Check if encryption key exists
      if (!fs.existsSync(this.encryptionKeyPath)) {
        // Create directory if it doesn't exist
        const keyDir = path.dirname(this.encryptionKeyPath);
        if (!fs.existsSync(keyDir)) {
          fs.mkdirSync(keyDir, { recursive: true });
        }
        
        // Generate new encryption key
        this.encryptionKey = crypto.randomBytes(32);
        fs.writeFileSync(this.encryptionKeyPath, this.encryptionKey, { mode: 0o600 }); // rw-------
        logger.info('Generated new encryption key');
      } else {
        // Read existing encryption key
        this.encryptionKey = fs.readFileSync(this.encryptionKeyPath);
        logger.info('Loaded existing encryption key');
      }
    } catch (error) {
      logger.error('Error initializing encryption', { error: error.message });
      throw new Error(`Failed to initialize encryption: ${error.message}`);
    }
  }

  /**
   * Connect to the database
   */
  async connect() {
    if (this.db !== null) {
      return;
    }
    
    this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTING;
    this.connectionAttempts++;
    
    try {
      logger.info(`Attempting to connect to database (attempt ${this.connectionAttempts}/${this.maxConnectionAttempts})`);
      
      // Create database connection
      this.db = await new Promise((resolve, reject) => {
        const db = new sqlite3.Database(this.dbPath, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE, (err) => {
          if (err) {
            reject(err);
          } else {
            resolve(db);
          }
        });
      });
      
      // Enable foreign keys
      await this.dbRun('PRAGMA foreign_keys = ON');
      
      // Set busy timeout to prevent "database is locked" errors
      await this.dbRun('PRAGMA busy_timeout = 5000');
      
      // Journal mode to WAL for better concurrency
      await this.dbRun('PRAGMA journal_mode = WAL');
      
      this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTED;
      this.connectionAttempts = 0;
      logger.info('Successfully connected to database');
    } catch (error) {
      this.connectionState = DatabaseService.CONNECTION_STATES.ERROR;
      logger.error(`Failed to connect to database (attempt ${this.connectionAttempts}/${this.maxConnectionAttempts})`, { error: error.message });
      
      if (this.connectionAttempts < this.maxConnectionAttempts) {
        logger.info('Retrying database connection...');
        
        // Short delay before retry
        await new Promise(resolve => setTimeout(resolve, 500));
        
        return this.connect();
      } else {
        throw new Error(`Failed to connect to database after ${this.maxConnectionAttempts} attempts: ${error.message}`);
      }
    }
  }

  /**
   * Initialize database schema
   */
  async initializeSchema() {
    try {
      logger.info('Initializing database schema');
      
      // Create settings table
      await this.dbRun(`
        CREATE TABLE IF NOT EXISTS settings (
          key TEXT PRIMARY KEY,
          value TEXT,
          encrypted INTEGER DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      
      // Create contacts table
      await this.dbRun(`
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
      
      // Create reminders table
      await this.dbRun(`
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
      
      // Create notes table
      await this.dbRun(`
        CREATE TABLE IF NOT EXISTS notes (
          id TEXT PRIMARY KEY,
          contact_id TEXT,
          content TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
        )
      `);
      
      // Create attachments table
      await this.dbRun(`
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
      
      logger.info('Database schema initialization completed successfully');
      return true;
    } catch (error) {
      logger.error('Error initializing database schema', { error: error.message, sql: error.sql });
      throw new Error(`Failed to initialize database schema: ${error.message}`);
    }
  }

  /**
   * Close the database connection
   */
  async close() {
    if (this.db === null) {
      return;
    }
    
    return new Promise((resolve, reject) => {
      this.db.close((err) => {
        if (err) {
          logger.error('Error closing database connection', { error: err });
          reject(err);
        } else {
          this.db = null;
          this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
          logger.info('Closed database connection');
          resolve();
        }
      });
    });
  }

  /**
   * Encrypt data using the encryption key
   * @param {string} data - Data to encrypt
   * @returns {string} - Encrypted data
   */
  encrypt(data) {
    if (!data) return data;
    
    try {
      const iv = crypto.randomBytes(16);
      const cipher = crypto.createCipheriv('aes-256-cbc', this.encryptionKey, iv);
      const encrypted = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
      return iv.toString('hex') + ':' + encrypted.toString('hex');
    } catch (error) {
      logger.error('Error encrypting data', { error });
      throw new Error(`Failed to encrypt data: ${error.message}`);
    }
  }

  /**
   * Decrypt data using the encryption key
   * @param {string} data - Encrypted data
   * @returns {string} - Decrypted data
   */
  decrypt(data) {
    if (!data) return data;
    
    try {
      const parts = data.split(':');
      const iv = Buffer.from(parts[0], 'hex');
      const encryptedData = Buffer.from(parts[1], 'hex');
      const decipher = crypto.createDecipheriv('aes-256-cbc', this.encryptionKey, iv);
      const decrypted = Buffer.concat([decipher.update(encryptedData), decipher.final()]);
      return decrypted.toString('utf8');
    } catch (error) {
      logger.error('Error decrypting data', { error });
      throw new Error(`Failed to decrypt data: ${error.message}`);
    }
  }

  /**
   * Save a contact to the database
   * @param {Object} contactData - Contact information
   * @returns {Promise<Object>} - Saved contact
   */
  async saveContact(contactData) {
    try {
      // Generate UUID if not provided
      if (!contactData.id) {
        contactData.id = crypto.randomUUID();
      }
      
      // Encrypt sensitive fields
      const encryptedName = this.encrypt(contactData.full_name);
      const encryptedEmail = contactData.email ? this.encrypt(contactData.email) : null;
      const encryptedPhone = contactData.phone ? this.encrypt(contactData.phone) : null;
      const encryptedCompany = contactData.company ? this.encrypt(contactData.company) : null;
      const encryptedJobTitle = contactData.job_title ? this.encrypt(contactData.job_title) : null;
      const encryptedNotes = contactData.notes ? this.encrypt(contactData.notes) : null;
      
      // Check if contact exists
      const existingContact = await this.dbGet(
        'SELECT id FROM contacts WHERE id = ?', 
        [contactData.id]
      );
      
      if (existingContact) {
        // Update existing contact
        await this.dbRun(`
          UPDATE contacts 
          SET full_name = ?, email = ?, phone = ?, company = ?, 
              job_title = ?, linkedin_url = ?, notes = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `, [
          encryptedName, encryptedEmail, encryptedPhone, encryptedCompany,
          encryptedJobTitle, contactData.linkedin_url, encryptedNotes, contactData.id
        ]);
      } else {
        // Insert new contact
        await this.dbRun(`
          INSERT INTO contacts (
            id, full_name, email, phone, company, job_title, 
            linkedin_url, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
        `, [
          contactData.id, encryptedName, encryptedEmail, encryptedPhone,
          encryptedCompany, encryptedJobTitle, contactData.linkedin_url, encryptedNotes
        ]);
      }
      
      // Add to sync log
      await this.addToSyncLog('UPSERT', 'contact', contactData.id);
      
      return { id: contactData.id, ...contactData };
    } catch (error) {
      console.error('Error saving contact:', error);
      throw error;
    }
  }

  /**
   * Get all contacts
   * @returns {Promise<Array>} - List of contacts
   */
  async getContacts() {
    try {
      const encryptedContacts = await this.dbAll('SELECT * FROM contacts');
      
      // Decrypt contact information
      return encryptedContacts.map(contact => {
        return {
          id: contact.id,
          full_name: this.decrypt(contact.full_name),
          email: contact.email ? this.decrypt(contact.email) : null,
          phone: contact.phone ? this.decrypt(contact.phone) : null,
          company: contact.company ? this.decrypt(contact.company) : null,
          job_title: contact.job_title ? this.decrypt(contact.job_title) : null,
          linkedin_url: contact.linkedin_url,
          profile_image_path: contact.profile_image_path,
          notes: contact.notes ? this.decrypt(contact.notes) : null,
          created_at: contact.created_at,
          updated_at: contact.updated_at
        };
      });
    } catch (error) {
      console.error('Error getting contacts:', error);
      throw error;
    }
  }

  /**
   * Add an operation to the sync log
   * @param {string} operation - The operation type (CREATE, UPDATE, DELETE)
   * @param {string} entityType - The entity type (contact, note, reminder, etc.)
   * @param {string} entityId - The entity ID
   */
  async addToSyncLog(operation, entityType, entityId) {
    try {
      const now = new Date().toISOString();
      const deviceId = await this.getDeviceId();
      
      const escapedOperation = sqlEscape(operation);
      const escapedEntityType = sqlEscape(entityType);
      const escapedEntityId = sqlEscape(entityId);
      
      const query = `
        INSERT INTO sync_log (
          operation,
          entity_type,
          entity_id,
          timestamp,
          device_id
        )
        VALUES (?, ?, ?, ?, ?)
      `;
      
      await this.dbRun(query, [operation, entityType, entityId, now, deviceId]);
      logger.info(`Added to sync log: ${operation} ${entityType} ${entityId}`);
    } catch (error) {
      logger.error('Error adding to sync log:', { error });
      // Don't throw here to prevent disrupting the main operation
    }
  }

  /**
   * Get current connection state
   * @returns {string} - Connection state
   */
  getConnectionState() {
    return this.connectionState;
  }

  /**
   * Check if the database is connected
   * @returns {boolean} - True if connected
   */
  isConnected() {
    return this.connectionState === DatabaseService.CONNECTION_STATES.CONNECTED;
  }

  /**
   * Reset the database - WARNING: This will delete all data
   * @param {boolean} backup - Whether to backup the database before resetting
   * @returns {Promise<boolean>} - True if successful
   */
  async resetDatabase(backup = true) {
    try {
      logger.info('DatabaseService.resetDatabase - Starting database reset');
      
      // Create backup first
      const backupPath = `${this.dbPath}.backup-${new Date().toISOString().replace(/:/g, '-')}`;
      
      // Only backup if the database file exists
      if (fs.existsSync(this.dbPath)) {
        fs.copyFileSync(this.dbPath, backupPath);
        logger.info(`DatabaseService.resetDatabase - Database backed up to ${backupPath}`);
        
        // Close the connection before deleting
        await this.close();
        
        // Delete the database file
        fs.unlinkSync(this.dbPath);
        logger.info(`DatabaseService.resetDatabase - Database file deleted`);
      } else {
        logger.info(`DatabaseService.resetDatabase - No database file to backup or delete`);
      }
      
      // Reset state
      this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
      this.schemaInitialized = false;
      this.initialized = false;
      this.connectionRetries = 0;
      
      // Reinitialize the database
      await this.initialize();
      
      logger.info('DatabaseService.resetDatabase - Database reset completed successfully');
      return { success: true, message: 'Database reset successful', backupPath };
    } catch (error) {
      logger.error(`DatabaseService.resetDatabase - Error resetting database: ${error.message}`, error);
      return { success: false, message: `Failed to reset database: ${error.message}` };
    }
  }

  /**
   * Execute a SQL query that doesn't return data
   */
  dbRun(sql, params = []) {
    return new Promise(async (resolve, reject) => {
      try {
        if (!this.db || this.connectionState !== DatabaseService.CONNECTION_STATES.CONNECTED) {
          await this.connect();
        }
        
        this.db.run(sql, params, function(err) {
          if (err) {
            logger.error(`DatabaseService.dbRun - Error executing SQL: ${err.message}`, { sql, params, error: err });
            reject(err);
            return;
          }
          
          resolve({ changes: this.changes, lastID: this.lastID });
        });
      } catch (error) {
        logger.error(`DatabaseService.dbRun - Error executing SQL: ${error.message}`, { sql, params, error });
        reject(error);
      }
    });
  }

  /**
   * Execute a SQL query that returns multiple rows
   */
  dbAll(sql, params = []) {
    return new Promise(async (resolve, reject) => {
      try {
        if (!this.db || this.connectionState !== DatabaseService.CONNECTION_STATES.CONNECTED) {
          await this.connect();
        }
        
        this.db.all(sql, params, (err, rows) => {
          if (err) {
            logger.error(`DatabaseService.dbAll - Error executing SQL: ${err.message}`, { sql, params, error: err });
            reject(err);
            return;
          }
          
          resolve(rows || []);
        });
      } catch (error) {
        logger.error(`DatabaseService.dbAll - Error executing SQL: ${error.message}`, { sql, params, error });
        reject(error);
      }
    });
  }

  /**
   * Execute a SQL query that returns a single row
   */
  dbGet(sql, params = []) {
    return new Promise(async (resolve, reject) => {
      try {
        if (!this.db || this.connectionState !== DatabaseService.CONNECTION_STATES.CONNECTED) {
          await this.connect();
        }
        
        this.db.get(sql, params, (err, row) => {
          if (err) {
            logger.error(`DatabaseService.dbGet - Error executing SQL: ${err.message}`, { sql, params, error: err });
            reject(err);
            return;
          }
          
          resolve(row || null);
        });
      } catch (error) {
        logger.error(`DatabaseService.dbGet - Error executing SQL: ${error.message}`, { sql, params, error });
        reject(error);
      }
    });
  }

  /**
   * Reset and recreate the user_profiles table
   * @returns {Promise<boolean>} - True if successful
   */
  async resetUserProfilesTable() {
    try {
      logger.info('DatabaseService.resetUserProfilesTable - Dropping and recreating user_profiles table');
      
      // Drop the table if it exists
      await this.dbRun(`DROP TABLE IF EXISTS user_profiles`);
      
      // Create the table with the updated schema
      await this.dbRun(`
        CREATE TABLE IF NOT EXISTS user_profiles (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          email TEXT,
          name TEXT,
          preferences TEXT,
          onboarding_completed INTEGER DEFAULT 0,
          onboarding_step INTEGER DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      
      logger.info('DatabaseService.resetUserProfilesTable - Successfully reset user_profiles table');
      return true;
    } catch (error) {
      logger.error('DatabaseService.resetUserProfilesTable - Error resetting user_profiles table:', error);
      return false;
    }
  }

  /**
   * Validate database schema
   * @returns {Promise<Object>} - Schema validation result
   */
  async validateSchema() {
    try {
      logger.info('DatabaseService.validateSchema - Validating database schema');
      
      // Get a list of all tables
      const tables = await this.dbAll("SELECT name FROM sqlite_master WHERE type='table'");
      const tableNames = tables.map(t => t.name);
      
      // Required tables
      const requiredTables = ['settings', 'contacts', 'reminders', 'notes', 'attachments'];
      const missingTables = requiredTables.filter(table => !tableNames.includes(table));
      
      // Check columns for each table
      const tableSchemas = {};
      
      for (const table of tableNames) {
        if (requiredTables.includes(table)) {
          const columns = await this.dbAll(`PRAGMA table_info(${table})`);
          tableSchemas[table] = columns.map(col => ({
            name: col.name,
            type: col.type
          }));
        }
      }
      
      return {
        valid: missingTables.length === 0,
        tables: tableNames,
        missingTables,
        tableSchemas
      };
    } catch (error) {
      logger.error(`DatabaseService.validateSchema - Error validating schema: ${error.message}`, error);
      throw error;
    }
  }
}

module.exports = DatabaseService; 