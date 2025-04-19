import { join, dirname } from 'path';
import fs from 'fs';
import crypto from 'crypto';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { SCHEMA_VERSION, TABLES, INDEXES, VIEWS } from '../utils/dbSchema.js';
import { logger } from '../utils/logger.js';
import { sqlEscape, serializeForStorage, deserializeFromStorage } from '../utils/dbHelpers.js';
import { app } from 'electron';

// Get the current file's directory
const dbServiceFilePath = fileURLToPath(import.meta.url);
const dbServiceDirPath = dirname(dbServiceFilePath);

// Electron app instance reference
let appInstance = null;

/**
 * DatabaseService handles all database operations with encryption
 * Implements singleton pattern to ensure only one database connection exists
 */
export default class DatabaseService {
  static _instance = null;

  constructor() {
    if (DatabaseService._instance) {
      return DatabaseService._instance;
    }
    
    this.db = null;
    this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
    this.dbPath = null;
    this.keyPath = null;
    this.encryptionKey = null;
    this.initialized = false;
    this.initializing = false;
    this.maxConnectionAttempts = 3;
    this.connectionAttempts = 0;
    
    DatabaseService._instance = this;
  }

  /**
   * Get the singleton instance of DatabaseService
   * @returns {DatabaseService} The singleton instance
   */
  static getInstance() {
    if (!DatabaseService._instance) {
      DatabaseService._instance = new DatabaseService();
    }
    return DatabaseService._instance;
  }

  /**
   * Set the database and encryption key paths
   * @param {string} dbPath - Path to the database file
   * @param {string} keyPath - Path to the encryption key file
   */
  setDatabasePaths(dbPath, keyPath) {
    this.dbPath = dbPath;
    this.keyPath = keyPath;
  }

  // Database connection states
  static CONNECTION_STATES = {
    DISCONNECTED: 'disconnected',
    CONNECTING: 'connecting',
    CONNECTED: 'connected',
    ERROR: 'error'
  };

  /**
   * Initialize the database service
   * @param {Object} options - Initialization options
   * @returns {Promise<boolean>} - True if initialization was successful
   */
  async initialize(options = {}) {
    if (this.initialized) return true;
    if (this.initializing) return false;
    
    this.initializing = true;
    this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTING;
    logger.info('Initializing database service (using better-sqlite3)...');
    
    try {
      // Initialize app instance synchronously if possible
      this._initAppInstanceSync();

      // Set default paths if not provided
      if (!this.dbPath) {
        this.dbPath = join(appInstance.getPath('userData'), 'database.sqlite');
      }
      
      if (!this.keyPath) {
        this.keyPath = join(appInstance.getPath('userData'), '.key');
      }
      
      // Create database directory if it doesn't exist
      const dbDir = dirname(this.dbPath);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
        logger.info(`Created database directory: ${dbDir}`);
      }
      
      // Ensure file permissions (synchronous checks inside)
      this.ensureDatabaseFilePermissionsSync();
      
      // Initialize encryption (synchronous file reads)
      this.initializeEncryptionSync();
      
      // Open database connection (synchronous)
      this.connectSync();
      
      // Initialize schema (synchronous exec)
      this.initializeSchemaSync();
      
      this.initialized = true;
      this.initializing = false;
      this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTED;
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
   * Initialize the Electron app instance synchronously
   * @private
   */
  _initAppInstanceSync() {
    if (appInstance) return;
    try {
      // Assuming app is already available in main process
      appInstance = app;
      if (!appInstance) throw new Error('Electron app not available');
    } catch (err) {
      // Fallback for non-Electron environments (e.g., testing)
      console.log('DatabaseService: Running with mock Electron app');
      appInstance = {
        getPath: () => join(dbServiceDirPath, '..', '..', 'data')
      };
    }
  }
  
  // Renamed to Sync and adapted
  ensureDatabaseFilePermissionsSync() {
    try {
      const fileExists = fs.existsSync(this.dbPath);
      if (fileExists) {
        try {
          fs.accessSync(this.dbPath, fs.constants.R_OK | fs.constants.W_OK);
          // Simplified permission check/fix for brevity, focus on access first
          logger.info('Database file permissions verified');
        } catch (error) {
          logger.error('Error checking database file permissions', { error: error.message });
          // Simplified recovery - better-sqlite3 might create it
          logger.warn('Attempting to connect, better-sqlite3 might create/fix file.');
        }
      } else {
        logger.info(`Database file does not exist, better-sqlite3 will create it: ${this.dbPath}`);
      }
      return true;
    } catch (error) {
      logger.error('Fatal error ensuring database file permissions', { error: error.message });
      throw error;
    }
  }

  // Renamed to Sync and adapted
  initializeEncryptionSync() {
    try {
      if (!fs.existsSync(this.keyPath)) {
        const keyDir = dirname(this.keyPath);
        if (!fs.existsSync(keyDir)) {
          fs.mkdirSync(keyDir, { recursive: true });
        }
        this.encryptionKey = crypto.randomBytes(32);
        fs.writeFileSync(this.keyPath, this.encryptionKey, { mode: 0o600 });
        logger.info('Generated new encryption key');
      } else {
        this.encryptionKey = fs.readFileSync(this.keyPath);
        logger.info('Loaded existing encryption key');
      }
      if (!this.encryptionKey || this.encryptionKey.length !== 32) {
        throw new Error('Invalid encryption key loaded or generated.');
      }
    } catch (error) {
      logger.error('Failed to initialize encryption', { error: error.message });
      throw error;
    }
  }

  // Renamed to Sync and adapted
  connectSync() {
    if (this.db && this.db.open) {
      logger.info('Database connection already open.');
      this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTED;
      return;
    }

    logger.info('Attempting to connect to database (using better-sqlite3)...');
    try {
      // Options: enable WAL mode for better concurrency, verbose logging
      const options = {
        // fileMustExist: true, // Set to true if creation should fail
        verbose: process.env.NODE_ENV === 'development' ? logger.debug : null, // Log statements in dev
        timeout: 10000 // 10 seconds timeout for acquiring locks
      };
      logger.info(`*** DatabaseService: About to call 'new Database(${this.dbPath})' ***`);
      this.db = new Database(this.dbPath, options);
      logger.info("*** DatabaseService: 'new Database()' call completed. ***");
      this.db.pragma('journal_mode = WAL'); // Recommended for better-sqlite3
      this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTED;
      this.connectionAttempts = 0; // Reset attempts on success
    } catch (error) {
      logger.error(`Database connection failed: ${error.message}`);
      this.connectionState = DatabaseService.CONNECTION_STATES.ERROR;
      this.db = null;
      throw error; // Re-throw to be caught by initialize
    }
  }

  // Renamed to Sync and adapted
  initializeSchemaSync() {
    if (!this.db) throw new Error('Database not connected');
    logger.info('DatabaseService.initializeSchemaSync - Initializing database schema');
    
    try {
      // Use transaction for schema setup
      const setupSchema = this.db.transaction(() => {
        // Check current schema version
        this.db.exec("CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY, value TEXT)");
        const versionRow = this.db.prepare("SELECT value FROM schema_meta WHERE key = 'schema_version'").get();
        const currentVersion = versionRow ? parseInt(versionRow.value, 10) : 0;

        logger.info(`Current schema version: ${currentVersion}. Required: ${SCHEMA_VERSION}`);

        if (currentVersion < SCHEMA_VERSION) {
          logger.info('Schema requires update or initialization.');
          // Apply migrations if currentVersion > 0 (implement migration logic later if needed)
          // For now, just create tables if version is 0 or less than required

          logger.info('Creating tables...');
          TABLES.forEach(sql => {
            try {
              this.db.exec(sql);
              // Extract table name for logging (simple parsing)
              const tableNameMatch = sql.match(/CREATE TABLE(?: IF NOT EXISTS)?\s*(\w+)/i);
              if (tableNameMatch) logger.debug(`Ensured table exists: ${tableNameMatch[1]}`);
            } catch (tableError) {
              logger.error(`Error executing table SQL: ${tableError.message}. SQL: ${sql}`);
              throw tableError; // Throw within transaction to trigger rollback
            }
          });

          logger.info('Creating indexes...');
          INDEXES.forEach(sql => {
            try {
              this.db.exec(sql);
              const indexNameMatch = sql.match(/CREATE INDEX(?: IF NOT EXISTS)?\s*(\w+)/i);
              if (indexNameMatch) logger.debug(`Ensured index exists: ${indexNameMatch[1]}`);
            } catch (indexError) {
              logger.warn(`Error creating index (might already exist): ${indexError.message}. SQL: ${sql}`);
              // Don't necessarily throw for index errors if table creation was ok
            }
          });
          
          logger.info('Creating views...');
          VIEWS.forEach(sql => {
             try {
               this.db.exec(sql);
               const viewNameMatch = sql.match(/CREATE VIEW(?: IF NOT EXISTS)?\s*(\w+)/i);
               if (viewNameMatch) logger.debug(`Ensured view exists: ${viewNameMatch[1]}`);
             } catch (viewError) {
               logger.error(`Error creating view: ${viewError.message}. SQL: ${sql}`);
               throw viewError; 
             }
           });

          // Update schema version meta information
          const stmt = this.db.prepare("INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)");
          stmt.run('schema_version', SCHEMA_VERSION.toString());
          stmt.run('last_updated', new Date().toISOString());
          logger.info(`Schema updated to version ${SCHEMA_VERSION}`);
        } else {
          logger.info('Schema is up to date.');
        }
      });
      
      // Execute the transaction
      setupSchema();
      
      logger.info('Schema initialization/verification complete.');

    } catch (error) {
      logger.error('Failed to initialize or verify database schema', { error: error.message });
      throw error;
    }
  }

  // Renamed to Sync and adapted
  closeSync() {
    if (this.db && this.db.open) {
      try {
        this.db.close();
        this.db = null;
        this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
        logger.info('Database connection closed successfully.');
      } catch (error) {
        logger.error('Error closing database connection:', { error: error.message });
      }
    } else {
      logger.info('Database connection already closed or not initialized.');
    }
  }

  /**
   * Encrypt data using the encryption key
   * @param {string} data - Data to encrypt
   * @returns {string} - Encrypted data
   */
  encrypt(data) {
    if (!this.encryptionKey) throw new Error('Encryption key not initialized');
    if (data === null || data === undefined) return data;
    try {
      const iv = crypto.randomBytes(16);
      const cipher = crypto.createCipheriv('aes-256-cbc', this.encryptionKey, iv);
      let encrypted = cipher.update(JSON.stringify(data), 'utf8', 'hex');
      encrypted += cipher.final('hex');
      return iv.toString('hex') + encrypted; // Prepend IV
    } catch (error) {
      logger.error('Encryption failed:', error);
      throw new Error('Encryption failed');
    }
  }

  /**
   * Decrypt data using the encryption key
   * @param {string} data - Encrypted data
   * @returns {string} - Decrypted data
   */
  decrypt(data) {
    if (!this.encryptionKey) throw new Error('Encryption key not initialized');
    if (typeof data !== 'string' || data.length < 32) return data; // Basic check for IV
    try {
      const iv = Buffer.from(data.slice(0, 32), 'hex');
      const encryptedText = data.slice(32);
      const decipher = crypto.createDecipheriv('aes-256-cbc', this.encryptionKey, iv);
      let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
      decrypted += decipher.final('utf8');
      return JSON.parse(decrypted);
    } catch (error) {
      logger.error('Decryption failed - possibly not encrypted or invalid key/data:', error);
      // Return original data if decryption fails (might be plain text)
      return data; 
    }
  }

  /**
   * Save a contact to the database
   * @param {Object} contactData - Contact information
   * @returns {Promise<Object>} - Saved contact
   */
  saveContact(contactData) {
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
      const existingContact = this.dbGet(
        'SELECT id FROM contacts WHERE id = ?', 
        [contactData.id]
      );
      
      if (existingContact) {
        // Update existing contact
        this.dbRun(`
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
        this.dbRun(`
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
      this.addToSyncLog('UPSERT', 'contact', contactData.id);
      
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
  getContacts() {
    try {
      const encryptedContacts = this.dbAll('SELECT * FROM contacts');
      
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
  addToSyncLog(operation, entityType, entityId) {
    try {
      const now = new Date().toISOString();
      const deviceId = this.getDeviceId();
      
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
      
      this.dbRun(query, [operation, entityType, entityId, now, deviceId]);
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
    if (!this.db || !this.db.open) throw new Error('Database not connected');
    try {
      const stmt = this.db.prepare(sql);
      const result = stmt.run(params);
      return result;
    } catch (error) {
      logger.error('dbRun Error:', { sql, params, error: error.message });
      throw error;
    }
  }

  /**
   * Execute a SQL query that returns multiple rows
   */
  dbAll(sql, params = []) {
    if (!this.db || !this.db.open) throw new Error('Database not connected');
    try {
      const stmt = this.db.prepare(sql);
      const rows = stmt.all(params);
      return rows;
    } catch (error) {
      logger.error('dbAll Error:', { sql, params, error: error.message });
      throw error;
    }
  }

  /**
   * Execute a SQL query that returns a single row
   */
  dbGet(sql, params = []) {
    if (!this.db || !this.db.open) throw new Error('Database not connected');
    try {
      const stmt = this.db.prepare(sql);
      const row = stmt.get(params);
      return row;
    } catch (error) {
      logger.error('dbGet Error:', { sql, params, error: error.message });
      throw error;
    }
  }

  /**
   * Reset and recreate the user_profiles table
   * @returns {Promise<boolean>} - True if successful
   */
  async resetUserProfilesTable() {
    try {
      logger.info('DatabaseService.resetUserProfilesTable - Dropping and recreating user_profiles table');
      
      // Drop the table if it exists
      this.dbRun(`DROP TABLE IF EXISTS user_profiles`);
      
      // Create the table with the updated schema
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
      const tables = this.dbAll("SELECT name FROM sqlite_master WHERE type='table'");
      const tableNames = tables.map(t => t.name);
      
      // Required tables
      const requiredTables = [
        'settings', 'people', 'companies', 'deals', 'partnerships',
        'activities', 'notes', 'tags', 'people_companies', 'deal_participants',
        'partnership_entities', 'entity_tags', 'sync_log'
      ];
      const missingTables = requiredTables.filter(table => !tableNames.includes(table));
      
      // Check columns for each table
      const tableSchemas = {};
      
      for (const table of tableNames) {
        if (requiredTables.includes(table)) {
          const columns = this.dbAll(`PRAGMA table_info(${table})`);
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

  // Entity Management Methods

  async createEntity(table, data) {
    const columns = Object.keys(data).join(', ');
    const placeholders = Object.keys(data).map(() => '?').join(', ');
    const values = Object.values(data);

    const query = `INSERT INTO ${table} (${columns}) VALUES (${placeholders})`;
    const result = await this.dbRun(query, values);
    return result.lastID;
  }

  async updateEntity(table, id, data) {
    const updates = Object.keys(data).map(key => `${key} = ?`).join(', ');
    const values = [...Object.values(data), id];

    const query = `UPDATE ${table} SET ${updates}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`;
    const result = await this.dbRun(query, values);
    return result.changes;
  }

  async deleteEntity(table, id) {
    const query = `DELETE FROM ${table} WHERE id = ?`;
    const result = await this.dbRun(query, [id]);
    return result.changes;
  }

  // Relationship Management Methods

  async createRelationship(table, data) {
    return this.createEntity(table, data);
  }

  async removeRelationship(table, id) {
    return this.deleteEntity(table, id);
  }

  // Complex Query Methods

  async getPersonWithRelations(personId) {
    return this.db.prepare(`
      SELECT 
        p.*,
        json_group_array(DISTINCT json_object(
          'company_id', pc.company_id,
          'company_name', c.name,
          'role', pc.role,
          'is_primary', pc.is_primary
        )) as companies,
        json_group_array(DISTINCT t.name) as tags
      FROM people p
      LEFT JOIN people_companies pc ON p.id = pc.person_id
      LEFT JOIN companies c ON pc.company_id = c.id
      LEFT JOIN entity_tags et ON p.id = et.entity_id AND et.entity_type = 'person'
      LEFT JOIN tags t ON et.tag_id = t.id
      WHERE p.id = ?
      GROUP BY p.id
    `).get(personId);
  }

  async getCompanyWithRelations(companyId) {
    return this.db.prepare(`
      SELECT 
        c.*,
        json_group_array(DISTINCT json_object(
          'person_id', p.id,
          'name', p.first_name || ' ' || p.last_name,
          'role', pc.role
        )) as people,
        json_group_array(DISTINCT t.name) as tags
      FROM companies c
      LEFT JOIN people_companies pc ON c.id = pc.company_id
      LEFT JOIN people p ON pc.person_id = p.id
      LEFT JOIN entity_tags et ON c.id = et.entity_id AND et.entity_type = 'company'
      LEFT JOIN tags t ON et.tag_id = t.id
      WHERE c.id = ?
      GROUP BY c.id
    `).get(companyId);
  }

  async getDealWithParticipants(dealId) {
    return this.db.prepare(`
      SELECT 
        d.*,
        json_group_array(DISTINCT json_object(
          'type', dp.entity_type,
          'id', dp.entity_id,
          'role', dp.role,
          'name', CASE 
            WHEN dp.entity_type = 'person' THEN (
              SELECT first_name || ' ' || last_name FROM people WHERE id = dp.entity_id
            )
            WHEN dp.entity_type = 'company' THEN (
              SELECT name FROM companies WHERE id = dp.entity_id
            )
          END
        )) as participants
      FROM deals d
      LEFT JOIN deal_participants dp ON d.id = dp.deal_id
      WHERE d.id = ?
      GROUP BY d.id
    `).get(dealId);
  }

  async getActivityTimeline(entityType, entityId, limit = 20, offset = 0) {
    return this.db.prepare(`
      SELECT 
        a.*,
        json_object(
          'type', a.entity_type,
          'id', a.entity_id,
          'name', CASE 
            WHEN a.entity_type = 'person' THEN (
              SELECT first_name || ' ' || last_name FROM people WHERE id = a.entity_id
            )
            WHEN a.entity_type = 'company' THEN (
              SELECT name FROM companies WHERE id = a.entity_id
            )
          END
        ) as entity
      FROM activities a
      WHERE a.entity_type = ? AND a.entity_id = ?
      ORDER BY a.created_at DESC
      LIMIT ? OFFSET ?
    `).all(entityType, entityId, limit, offset);
  }

  // Utility Methods

  async ensureFilePermissions(dbPath) {
    // Implementation remains the same
  }

  async getDeviceId() {
    // Implementation remains the same
  }

  /**
   * Shutdown the database service
   * @returns {Promise<void>}
   */
  async shutdown() {
    logger.info('Shutting down Database service...');
    this.closeSync();
  }
} 
module.exports = DatabaseService; 
module.exports = DatabaseService; 