const duckdb = require('duckdb');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { promisify } = require('util');

/**
 * DatabaseService handles all database operations with encryption
 */
class DatabaseService {
  // Static property to track if instance is already created (Singleton pattern)
  static instance = null;
  
  // Connection status tracking
  static connectionStates = {
    DISCONNECTED: 'disconnected',
    CONNECTING: 'connecting',
    CONNECTED: 'connected',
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

    this.dbPath = dbPath;
    this.encryptionKeyPath = encryptionKeyPath;
    this.db = null;
    this.encryptionKey = null;
    this.initialized = false;
    this.initializing = false;
    this.connectionState = DatabaseService.connectionStates.DISCONNECTED;
    this.connectionAttempts = 0;
    this.maxConnectionAttempts = 3;
    this.connectionTimeout = 5000; // 5 seconds timeout
    this.lastError = null;
    
    // Set the instance
    DatabaseService.instance = this;
  }

  /**
   * Initialize the database connection and ensure tables exist
   * @returns {Promise<void>}
   */
  async initialize() {
    // Prevent multiple initialization attempts
    if (this.initialized) {
      return Promise.resolve();
    }
    
    if (this.initializing) {
      // Wait until initialization is complete
      return new Promise((resolve, reject) => {
        const checkInterval = setInterval(() => {
          if (this.initialized) {
            clearInterval(checkInterval);
            resolve();
          } else if (this.connectionState === DatabaseService.connectionStates.ERROR) {
            clearInterval(checkInterval);
            reject(new Error(`Database initialization failed: ${this.lastError?.message || 'Unknown error'}`));
          } else if (!this.initializing) {
            clearInterval(checkInterval);
            reject(new Error('Database initialization interrupted'));
          }
        }, 100);
      });
    }
    
    this.initializing = true;
    this.connectionState = DatabaseService.connectionStates.CONNECTING;
    
    try {
      // Load or generate encryption key
      this.encryptionKey = this.loadOrGenerateEncryptionKey();
      
      // Create a new database connection if it doesn't exist
      await this.connect();
      
      // Initialize the database schema
      await this.initializeSchema();
      
      console.log('Database initialized successfully');
      this.initialized = true;
      this.connectionState = DatabaseService.connectionStates.CONNECTED;
      this.connectionAttempts = 0; // Reset connection attempts counter
    } catch (error) {
      console.error('Error initializing database:', error);
      this.initialized = false;
      this.connectionState = DatabaseService.connectionStates.ERROR;
      this.lastError = error;
      throw error;
    } finally {
      this.initializing = false;
    }
  }

  /**
   * Create or reuse a database connection
   * @returns {Promise<any>} - Database connection
   */
  async connect() {
    // If we already have a valid connection, return it
    if (this.db && this.connectionState === DatabaseService.connectionStates.CONNECTED) {
      return this.db;
    }
    
    // Track connection attempts
    this.connectionAttempts++;
    this.connectionState = DatabaseService.connectionStates.CONNECTING;
    
    try {
      // Create a new database connection with timeout
      this.db = await new Promise((resolve, reject) => {
        // Set timeout to prevent hanging
        const timer = setTimeout(() => {
          reject(new Error(`Database connection timed out after ${this.connectionTimeout}ms`));
        }, this.connectionTimeout);
        
        try {
          // Ensure directory exists
          const dbDir = path.dirname(this.dbPath);
          if (!fs.existsSync(dbDir)) {
            fs.mkdirSync(dbDir, { recursive: true });
          }
          
          // Create new connection
          const db = new duckdb.Database(this.dbPath);
          
          // Clear timeout and resolve
          clearTimeout(timer);
          resolve(db);
        } catch (err) {
          clearTimeout(timer);
          reject(err);
        }
      });
      
      // Convert callback-based API to promises
      const originalDbRun = promisify(this.db.run.bind(this.db));
      const originalDbAll = promisify(this.db.all.bind(this.db));
      const originalDbGet = promisify(this.db.get.bind(this.db));
      
      // Create a wrapper for dbRun that includes logging and reconnection
      this.dbRun = async (sql, params = []) => {
        try {
          console.log('DatabaseService.dbRun - Executing SQL:', sql);
          
          // Check if the database connection is still valid
          if (!this.db || this.connectionState !== DatabaseService.connectionStates.CONNECTED) {
            // Try to reconnect
            if (this.connectionAttempts < this.maxConnectionAttempts) {
              console.log(`Connection lost, reconnecting (attempt ${this.connectionAttempts})...`);
              await this.connect();
            } else {
              throw new Error(`Failed to connect after ${this.maxConnectionAttempts} attempts`);
            }
          }
          
          // Check if we have parameters
          if (params && params.length > 0) {
            console.log('DatabaseService.dbRun - With parameters:', params.map(p => 
              typeof p === 'string' && p.length > 100 ? `${p.substring(0, 20)}...(truncated)` : p
            ));
            return await originalDbRun(sql, params);
          } else {
            // For DDL statements like CREATE TABLE, don't pass parameters array
            console.log('DatabaseService.dbRun - No parameters provided');
            return await new Promise((resolve, reject) => {
              this.db.run(sql, function(err) {
                if (err) reject(err);
                else resolve(this);
              });
            });
          }
        } catch (error) {
          console.error('DatabaseService.dbRun - Error executing SQL:', error);
          console.error('DatabaseService.dbRun - SQL was:', sql);
          if (params && params.length > 0) {
            console.error('DatabaseService.dbRun - Parameters were:', params.map(p => 
              typeof p === 'string' && p.length > 100 ? `${p.substring(0, 20)}...(truncated)` : p
            ));
          } else {
            console.error('DatabaseService.dbRun - Parameters were: []');
          }
          
          // Update connection state if it's a connection error
          if (error.code === 'DUCKDB_NODEJS_ERROR' && error.errorType === 'Connection') {
            this.connectionState = DatabaseService.connectionStates.DISCONNECTED;
          }
          
          throw error;
        }
      };
      
      // Also wrap dbAll and dbGet with reconnection logic
      this.dbAll = async (sql, params = []) => {
        try {
          // Check connection before executing
          if (!this.db || this.connectionState !== DatabaseService.connectionStates.CONNECTED) {
            if (this.connectionAttempts < this.maxConnectionAttempts) {
              console.log(`Connection lost, reconnecting (attempt ${this.connectionAttempts})...`);
              await this.connect();
            } else {
              throw new Error(`Failed to connect after ${this.maxConnectionAttempts} attempts`);
            }
          }
          
          // Check if we have parameters
          if (params && params.length > 0) {
            return await originalDbAll(sql, params);
          } else {
            // For direct SQL queries without parameters
            return await new Promise((resolve, reject) => {
              this.db.all(sql, function(err, rows) {
                if (err) reject(err);
                else resolve(rows);
              });
            });
          }
        } catch (error) {
          // Update connection state if it's a connection error
          if (error.code === 'DUCKDB_NODEJS_ERROR' && error.errorType === 'Connection') {
            this.connectionState = DatabaseService.connectionStates.DISCONNECTED;
          }
          throw error;
        }
      };
      
      this.dbGet = async (sql, params = []) => {
        try {
          // Check connection before executing
          if (!this.db || this.connectionState !== DatabaseService.connectionStates.CONNECTED) {
            if (this.connectionAttempts < this.maxConnectionAttempts) {
              console.log(`Connection lost, reconnecting (attempt ${this.connectionAttempts})...`);
              await this.connect();
            } else {
              throw new Error(`Failed to connect after ${this.maxConnectionAttempts} attempts`);
            }
          }
          
          return await originalDbGet(sql, params);
        } catch (error) {
          // Update connection state if it's a connection error
          if (error.code === 'DUCKDB_NODEJS_ERROR' && error.errorType === 'Connection') {
            this.connectionState = DatabaseService.connectionStates.DISCONNECTED;
          }
          throw error;
        }
      };
      
      this.connectionState = DatabaseService.connectionStates.CONNECTED;
      this.lastError = null;
      return this.db;
    } catch (error) {
      this.connectionState = DatabaseService.connectionStates.ERROR;
      this.lastError = error;
      console.error('Database connection error:', error);
      
      // If we've reached max attempts, give up
      if (this.connectionAttempts >= this.maxConnectionAttempts) {
        throw new Error(`Failed to connect to database after ${this.maxConnectionAttempts} attempts: ${error.message}`);
      }
      
      // Otherwise, retry after a delay
      await new Promise(resolve => setTimeout(resolve, 1000));
      return this.connect();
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
   * Initialize the database schema if it doesn't exist
   */
  async initializeSchema() {
    try {
      // Create contacts table
      await this.dbRun(`
        CREATE TABLE IF NOT EXISTS contacts (
          id VARCHAR PRIMARY KEY,
          full_name VARCHAR NOT NULL,
          email VARCHAR,
          phone VARCHAR,
          company VARCHAR,
          job_title VARCHAR,
          linkedin_url VARCHAR,
          profile_image_path VARCHAR,
          notes TEXT,
          encrypted BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      
      // Create notes table
      await this.dbRun(`
        CREATE TABLE IF NOT EXISTS notes (
          id VARCHAR PRIMARY KEY,
          contact_id VARCHAR NOT NULL,
          content TEXT,
          encrypted BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (contact_id) REFERENCES contacts(id)
        )
      `);
      
      // Create attachments table
      await this.dbRun(`
        CREATE TABLE IF NOT EXISTS attachments (
          id VARCHAR PRIMARY KEY,
          contact_id VARCHAR NOT NULL,
          file_name VARCHAR NOT NULL,
          file_path VARCHAR NOT NULL,
          file_type VARCHAR,
          file_size INTEGER,
          encrypted BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (contact_id) REFERENCES contacts(id)
        )
      `);
      
      // Create reminders table
      await this.dbRun(`
        CREATE TABLE IF NOT EXISTS reminders (
          id VARCHAR PRIMARY KEY,
          contact_id VARCHAR NOT NULL,
          title VARCHAR NOT NULL,
          description TEXT,
          due_date TIMESTAMP NOT NULL,
          completed BOOLEAN DEFAULT FALSE,
          encrypted BOOLEAN DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          FOREIGN KEY (contact_id) REFERENCES contacts(id)
        )
      `);
      
      // Create settings table
      await this.dbRun(`
        CREATE TABLE IF NOT EXISTS settings (
          key VARCHAR PRIMARY KEY,
          value TEXT,
          encrypted BOOLEAN DEFAULT FALSE,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      
      // Create sync_log table
      await this.dbRun(`
        CREATE TABLE IF NOT EXISTS sync_log (
          id VARCHAR PRIMARY KEY,
          operation VARCHAR NOT NULL,
          entity_type VARCHAR NOT NULL,
          entity_id VARCHAR NOT NULL,
          timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          synced BOOLEAN DEFAULT FALSE
        )
      `);
    } catch (error) {
      console.error('Error initializing schema:', error);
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
   * Add an entry to the sync log
   * @param {string} operation - Operation type (INSERT, UPDATE, DELETE)
   * @param {string} entityType - Entity type (contact, note, attachment, reminder)
   * @param {string} entityId - Entity ID
   */
  async addToSyncLog(operation, entityType, entityId) {
    try {
      const id = crypto.randomUUID();
      
      // Using direct SQL construction to avoid parameter counting issues
      const escapedOperation = this.sqlEscape(operation);
      const escapedEntityType = this.sqlEscape(entityType);
      const escapedEntityId = this.sqlEscape(entityId);
      
      await this.dbRun(`
        INSERT INTO sync_log (id, operation, entity_type, entity_id, timestamp, synced)
        VALUES ('${id}', '${escapedOperation}', '${escapedEntityType}', '${escapedEntityId}', CURRENT_TIMESTAMP, FALSE)
      `);
      
      console.log(`Added to sync log: ${operation} ${entityType} ${entityId}`);
    } catch (error) {
      console.error('Error adding to sync log:', error);
      // Don't throw here to prevent disrupting the main operation
    }
  }
  
  /**
   * Helper method to escape SQL string values
   * @param {string} str - String to escape
   * @returns {string} - Escaped string
   */
  sqlEscape(str) {
    if (!str) return '';
    return String(str).replace(/'/g, "''");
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
    return this.connectionState === DatabaseService.connectionStates.CONNECTED;
  }

  /**
   * Gracefully close the database connection
   */
  async close() {
    if (this.db) {
      return new Promise((resolve) => {
        this.db.close(() => {
          this.db = null;
          this.connectionState = DatabaseService.connectionStates.DISCONNECTED;
          this.initialized = false;
          resolve();
        });
      });
    }
    return Promise.resolve();
  }
}

module.exports = DatabaseService; 