const sqlite3 = require('sqlite3').verbose();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');
const { app } = require('electron');
const logger = require('../utils/logger');
const { sqlEscape } = require('../utils/dbHelpers');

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
    this.encryptionKeyPath = encryptionKeyPath;
    this.db = null;
    this.encryptionKey = null;
    this.initialized = false;
    this.initializing = false;
    this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
    this.connectionAttempts = 0;
    this.maxConnectionAttempts = 3;
    this.connectionTimeout = 5000; // 5 seconds timeout
    this.lastError = null;
    this.schemaInitialized = false;
    this.connectionRetries = 0;
    this.maxRetries = 3;
    
    // Set the instance
    DatabaseService.instance = this;
  }

  /**
   * Initialize the database connection and ensure tables exist
   * @returns {Promise<void>}
   */
  async initialize() {
    try {
      logger.info('DatabaseService.initialize - Starting database initialization');
      
      // Check if database directory exists, create it if not
      const dbDir = path.dirname(this.dbPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
        logger.info(`DatabaseService.initialize - Created database directory: ${dbDir}`);
      }

      // Connect to database
      await this.connect();
      
      // Initialize schema if not already done
      if (!this.schemaInitialized) {
        await this.initializeSchema();
        this.schemaInitialized = true;
      }
      
      this.initialized = true;
      logger.info('DatabaseService.initialize - Database initialization completed successfully');
      return true;
    } catch (error) {
      this.connectionState = DatabaseService.CONNECTION_STATES.ERROR;
      logger.error(`DatabaseService.initialize - Error initializing database: ${error.message}`, error);
      throw new Error(`Failed to initialize database: ${error.message}`);
    }
  }

  /**
   * Create or reuse a database connection
   * @returns {Promise<any>} - Database connection
   */
  async connect() {
    if (this.connectionState === DatabaseService.CONNECTION_STATES.CONNECTED && this.db) {
      return true;
    }

    try {
      this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTING;
      logger.info(`DatabaseService.connect - Connecting to database at ${this.dbPath}`);
      
      // Close any existing connection
      if (this.db) {
        await this.close();
      }
      
      // Create a new database connection with promise wrapper
      return new Promise((resolve, reject) => {
        this.db = new sqlite3.Database(this.dbPath, (err) => {
          if (err) {
            this.connectionState = DatabaseService.CONNECTION_STATES.ERROR;
            logger.error(`DatabaseService.connect - Failed to connect to database: ${err.message}`, err);
            reject(new Error(`Failed to connect to database: ${err.message}`));
            return;
          }
          
          this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTED;
          logger.info('DatabaseService.connect - Connected to database successfully');
          resolve(true);
        });
      });
    } catch (error) {
      this.connectionState = DatabaseService.CONNECTION_STATES.ERROR;
      logger.error(`DatabaseService.connect - Error connecting to database: ${error.message}`, error);
      
      // Implement retry logic
      if (this.connectionRetries < this.maxRetries) {
        this.connectionRetries++;
        logger.info(`DatabaseService.connect - Retrying connection (${this.connectionRetries}/${this.maxRetries})`);
        return this.connect();
      }
      
      throw new Error(`Failed to connect to database after ${this.maxRetries} attempts: ${error.message}`);
    }
  }

  /**
   * Load existing encryption key or generate a new one
   */
  loadOrGenerateEncryptionKey() {
    try {
      // Check if key file exists
      if (fs.existsSync(this.encryptionKeyPath)) {
        // Load existing key
        return fs.readFileSync(this.encryptionKeyPath);
      } else {
        // Ensure directory exists
        const keyDir = path.dirname(this.encryptionKeyPath);
        if (!fs.existsSync(keyDir)) {
          fs.mkdirSync(keyDir, { recursive: true });
        }
        
        // Generate a new key (32 bytes for AES-256)
        const key = crypto.randomBytes(32);
        
        // Save the key to disk
        fs.writeFileSync(this.encryptionKeyPath, key, { mode: 0o600 }); // Restricted permissions
        
        return key;
      }
    } catch (error) {
      console.error('Error managing encryption key:', error);
      throw error;
    }
  }

  /**
   * Initialize the database schema
   */
  async initializeSchema() {
    try {
      let retries = 0;
      const maxRetries = 3;
      
      while (retries < maxRetries) {
        try {
          console.log('Initializing database schema...');
          
          // Enable foreign keys
          this.dbRun('PRAGMA foreign_keys = ON;');
          
          // Create contacts table
          this.dbRun(`
            CREATE TABLE IF NOT EXISTS contacts (
              id TEXT PRIMARY KEY,
              first_name TEXT,
              last_name TEXT,
              email TEXT,
              phone TEXT,
              organization_id TEXT,
              job_title TEXT,
              address TEXT,
              birthday TEXT,
              linkedin_url TEXT,
              twitter_url TEXT,
              website TEXT,
              tags TEXT,
              custom_fields TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            )
          `);
          
          // Create notes table
          this.dbRun(`
            CREATE TABLE IF NOT EXISTS notes (
              id TEXT PRIMARY KEY,
              contact_id TEXT NOT NULL,
              content TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
            )
          `);
          
          // Create attachments table
          this.dbRun(`
            CREATE TABLE IF NOT EXISTS attachments (
              id TEXT PRIMARY KEY,
              contact_id TEXT NOT NULL,
              file_name TEXT,
              file_path TEXT,
              file_type TEXT,
              file_size INTEGER,
              description TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
            )
          `);
          
          // Create reminders table
          this.dbRun(`
            CREATE TABLE IF NOT EXISTS reminders (
              id TEXT PRIMARY KEY,
              contact_id TEXT NOT NULL,
              title TEXT NOT NULL,
              description TEXT,
              reminder_date TEXT NOT NULL,
              completed INTEGER DEFAULT 0,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL,
              FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE
            )
          `);
          
          // Create settings table
          this.dbRun(`
            CREATE TABLE IF NOT EXISTS settings (
              key TEXT PRIMARY KEY,
              value TEXT,
              updated_at TEXT NOT NULL
            )
          `);
          
          // Create sync_log table
          this.dbRun(`
            CREATE TABLE IF NOT EXISTS sync_log (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              action TEXT NOT NULL,
              entity_type TEXT NOT NULL,
              entity_id TEXT NOT NULL,
              timestamp TEXT NOT NULL,
              synced INTEGER DEFAULT 0
            )
          `);
          
          // Create user_profiles table
          this.dbRun(`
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
          
          // Create organizations table
          this.dbRun(`
            CREATE TABLE IF NOT EXISTS organizations (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              website TEXT,
              industry TEXT,
              description TEXT,
              created_at TEXT NOT NULL,
              updated_at TEXT NOT NULL
            )
          `);
          
          // Verify all tables were created
          const tables = await this.dbAll("SELECT name FROM sqlite_master WHERE type='table'");
          if (tables && Array.isArray(tables)) {
            console.log('Tables created:', tables.map(t => t.name).join(', '));
          } else {
            console.log('Tables created but verification returned unexpected result');
          }
          
          console.log('Schema initialization complete');
          return true;
        } catch (error) {
          retries++;
          console.error(`Schema initialization failed (attempt ${retries}/${maxRetries}):`, error);
          
          if (retries >= maxRetries) {
            throw error;
          }
          
          // Wait before retrying
          await new Promise(resolve => setTimeout(resolve, 1000));
          
          // Try to close and reconnect to the database
          try {
            this.close();
            await this.connect();
          } catch (reconnectError) {
            console.error('Error reconnecting to database:', reconnectError);
          }
        }
      }
    } catch (error) {
      console.error('Failed to initialize schema after multiple attempts:', error);
      throw error;
    }
  }

  /**
   * Encrypt data using the encryption key
   * @param {string|object} data - Data to encrypt
   * @returns {string} - Encrypted data as base64 string
   */
  encrypt(data) {
    try {
      // Handle null/undefined values
      if (data === null || data === undefined) {
        return '';
      }
      
      // Convert empty strings to a standardized format
      if (data === '') {
        return 'EMPTY:';
      }
      
      // Convert objects to JSON strings
      if (typeof data === 'object') {
        data = JSON.stringify(data);
      }
      
      // Generate a random initialization vector
      const iv = crypto.randomBytes(16);
      
      // Create a cipher using AES-256-CBC with the key and IV
      const cipher = crypto.createCipheriv('aes-256-cbc', this.encryptionKey, iv);
      
      // Encrypt the data
      let encrypted = cipher.update(data, 'utf8', 'base64');
      encrypted += cipher.final('base64');
      
      // Prepend the IV to the encrypted data (IV is needed for decryption)
      return iv.toString('hex') + ':' + encrypted;
    } catch (error) {
      console.error('Encryption error:', error);
      // Return empty string on encryption error rather than failing
      return '';
    }
  }

  /**
   * Decrypt data using the encryption key
   * @param {string} encryptedData - Encrypted data with IV
   * @returns {string|object} - Decrypted data
   */
  decrypt(encryptedData) {
    try {
      // Handle null/undefined/empty values
      if (!encryptedData) {
        return '';
      }
      
      // Handle our special empty string marker
      if (encryptedData === 'EMPTY:') {
        return '';
      }
      
      // Split the IV from the encrypted data
      const parts = encryptedData.split(':');
      
      // Verify we have valid parts
      if (parts.length !== 2) {
        console.warn('Invalid encrypted data format:', encryptedData);
        return '';
      }
      
      const ivPart = parts[0];
      const encryptedPart = parts[1];
      
      // Verify IV is valid hex
      if (!/^[0-9a-f]+$/i.test(ivPart) || ivPart.length !== 32) {
        console.warn('Invalid IV format:', ivPart);
        return '';
      }
      
      const iv = Buffer.from(ivPart, 'hex');
      
      // Create a decipher using AES-256-CBC with the key and IV
      const decipher = crypto.createDecipheriv('aes-256-cbc', this.encryptionKey, iv);
      
      // Decrypt the data
      let decrypted = decipher.update(encryptedPart, 'base64', 'utf8');
      decrypted += decipher.final('utf8');
      
      // Try to parse as JSON if possible
      try {
        return JSON.parse(decrypted);
      } catch (e) {
        // Return as string if not valid JSON
        return decrypted;
      }
    } catch (error) {
      console.error('Decryption error:', error);
      // Return empty value on decryption error rather than failing
      return '';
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
   * Gracefully close the database connection
   */
  async close() {
    return new Promise((resolve, reject) => {
      if (!this.db) {
        this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
        resolve(true);
        return;
      }
      
      this.db.close((err) => {
        if (err) {
          logger.error(`DatabaseService.close - Error closing database connection: ${err.message}`, err);
          reject(err);
          return;
        }
        
        this.db = null;
        this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
        this.connectionRetries = 0;
        logger.info('DatabaseService.close - Database connection closed successfully');
        resolve(true);
      });
    });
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
}

module.exports = DatabaseService; 