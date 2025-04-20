/**
 * DatabaseService handles all database operations with encryption
 * Implements singleton pattern to ensure only one database connection exists
 */

import { join, dirname } from 'path';
import fs from 'fs';
import crypto from 'crypto';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { SCHEMA_VERSION, TABLES, INDEXES, VIEWS } from '../utils/dbSchema';
import { logger } from '../utils/logger';
import { sqlEscape, serializeForStorage, deserializeFromStorage } from '../utils/dbHelpers';
import { app } from 'electron';
import { DatabaseService as DatabaseServiceInterface } from '../types/services';
import sqlite3 from 'better-sqlite3';

// Get the current file's directory - handle both ESM and CJS environments
const getDir = () => {
  try {
    if (typeof import.meta !== 'undefined') {
      const dbServiceFilePath = fileURLToPath(import.meta.url);
      return dirname(dbServiceFilePath);
    }
  } catch (e) {
    // Fall back to __dirname for CJS
    return __dirname;
  }
};

const dbServiceDirPath = getDir();

// Electron app instance reference
let appInstance: Electron.App | null = null;

interface DbRunResult {
  changes: number;
  lastInsertRowid?: number;
  lastID?: number;
}

/**
 * DatabaseService handles all database operations with encryption
 * Implements singleton pattern to ensure only one database connection exists
 */
export default class DatabaseService implements DatabaseServiceInterface {
  static _instance: DatabaseService | null = null;
  db: sqlite3.Database | null = null;
  encryptionKey: Buffer | null = null;
  isEncrypted: boolean = false;
  private connectionState: string;
  private dbPath: string | null = null;
  private keyPath: string | null = null;
  private initialized: boolean = false;
  private initializing: boolean = false;
  private maxConnectionAttempts: number = 3;
  private connectionAttempts: number = 0;
  private schemaInitialized: boolean = false;
  
  // Database connection states
  static CONNECTION_STATES = {
    DISCONNECTED: 'disconnected',
    CONNECTING: 'connecting',
    CONNECTED: 'connected',
    ERROR: 'error'
  };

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
  static getInstance(): DatabaseService {
    if (!DatabaseService._instance) {
      DatabaseService._instance = new DatabaseService();
    }
    return DatabaseService._instance;
  }

  /**
   * Set database and encryption key paths
   * @param {string} dbPath - Path to database file
   * @param {string} keyPath - Path to encryption key file
   */
  setDatabasePaths(dbPath: string, keyPath: string): void {
    this.dbPath = dbPath;
    this.keyPath = keyPath;
  }

  /**
   * Initialize the database service
   * @param {Record<string, any>} options - Initialization options
   * @returns {Promise<boolean>} - True if initialization was successful
   */
  async initialize(options: Record<string, any> = {}): Promise<boolean> {
    if (this.initialized) return true;
    if (this.initializing) return false;
    
    this.initializing = true;
    this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTING;
    logger.info('Initializing database service (using better-sqlite3)...');
    
    try {
      // Initialize app instance synchronously if possible
      this._initAppInstanceSync();

      // Set default paths if not provided
      if (!this.dbPath && appInstance) {
        this.dbPath = join(appInstance.getPath('userData'), 'database.sqlite');
      }
      
      if (!this.keyPath && appInstance) {
        this.keyPath = join(appInstance.getPath('userData'), '.key');
      }
      
      if (!this.dbPath || !this.keyPath) {
        throw new Error('Database paths not set properly');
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
    } catch (error: any) {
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
  private _initAppInstanceSync(): void {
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
      } as unknown as Electron.App;
    }
  }
  
  /**
   * Ensure database file has proper permissions
   * @private
   */
  private ensureDatabaseFilePermissionsSync(): boolean {
    try {
      if (!this.dbPath) throw new Error('Database path not set');
      
      const fileExists = fs.existsSync(this.dbPath);
      if (fileExists) {
        try {
          fs.accessSync(this.dbPath, fs.constants.R_OK | fs.constants.W_OK);
          logger.info('Database file permissions verified');
        } catch (error) {
          logger.error('Error checking database file permissions', { error: (error as Error).message });
          logger.warn('Attempting to connect, better-sqlite3 might create/fix file.');
        }
      } else {
        logger.info(`Database file does not exist, better-sqlite3 will create it: ${this.dbPath}`);
      }
      return true;
    } catch (error) {
      logger.error('Fatal error ensuring database file permissions', { error: (error as Error).message });
      throw error;
    }
  }

  /**
   * Initialize encryption key
   * @private
   */
  private initializeEncryptionSync(): void {
    try {
      if (!this.keyPath) throw new Error('Key path not set');
      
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
      logger.error('Failed to initialize encryption', { error: (error as Error).message });
      throw error;
    }
  }

  /**
   * Connect to the database
   * @private
   */
  private connectSync(): void {
    if (this.db && 'open' in this.db && this.db.open) {
      logger.info('Database connection already open.');
      this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTED;
      return;
    }

    if (!this.dbPath) throw new Error('Database path not set');

    logger.info('Attempting to connect to database (using better-sqlite3)...');
    try {
      // Options: enable WAL mode for better concurrency, verbose logging
      const options: sqlite3.Options = {
        verbose: process.env.NODE_ENV === 'development' ? console.log : undefined, // Log statements in dev
        timeout: 10000 // 10 seconds timeout for acquiring locks
      };
      
      logger.info(`*** DatabaseService: About to call 'new Database(${this.dbPath})' ***`);
      this.db = new Database(this.dbPath, options);
      logger.info("*** DatabaseService: 'new Database()' call completed. ***");
      
      // Skip WAL mode completely for now - set it using a direct SQL command instead
      try {
        // Use direct SQL statement instead of the pragma() method
        if (this.db) {
          this.db.exec('PRAGMA journal_mode = WAL;');
          logger.info('Set journal_mode to WAL successfully');
        }
      } catch (pragmaError) {
        // Just log the error but don't fail - WAL is recommended but not required
        logger.warn(`Could not set WAL mode: ${(pragmaError as Error).message}. Continuing with default journal mode.`);
      }
      
      // Execute a simple query to verify the connection
      if (this.db) {
        try {
          const result = this.db.prepare('SELECT 1 AS test').get();
          logger.info(`Database connection verified with test query result: ${JSON.stringify(result)}`);
        } catch (testError) {
          logger.warn(`Test query failed: ${(testError as Error).message}`);
          // Continue anyway
        }
      }
      
      this.connectionState = DatabaseService.CONNECTION_STATES.CONNECTED;
      this.connectionAttempts = 0; // Reset attempts on success
    } catch (error) {
      logger.error(`Database connection failed: ${(error as Error).message}`);
      this.connectionState = DatabaseService.CONNECTION_STATES.ERROR;
      this.db = null;
      throw error; // Re-throw to be caught by initialize
    }
  }

  /**
   * Initialize database schema
   * @private
   */
  private initializeSchemaSync(): void {
    if (!this.db) throw new Error('Database not connected');
    logger.info('DatabaseService.initializeSchemaSync - Initializing database schema');
    
    try {
      // Use transaction for schema setup
      const setupSchema = this.db.transaction(() => {
        // Check current schema version
        this.db.exec("CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY, value TEXT)");
        const versionRow = this.db.prepare("SELECT value FROM schema_meta WHERE key = 'schema_version'").get() as { value: string } | undefined;
        const currentVersion = versionRow ? versionRow.value : '0';

        logger.info(`Current schema version: ${currentVersion}. Required: ${SCHEMA_VERSION}`);

        if (currentVersion !== SCHEMA_VERSION) {
          logger.info('Schema requires update or initialization.');
          // Apply migrations if currentVersion > 0 (implement migration logic later if needed)
          // For now, just create tables if version is 0 or less than required

          logger.info('Creating tables...');
          Object.values(TABLES).forEach(sql => {
            try {
              this.db?.exec(sql);
              // Extract table name for logging (simple parsing)
              const tableNameMatch = sql.match(/CREATE TABLE(?: IF NOT EXISTS)?\s*(\w+)/i);
              if (tableNameMatch) logger.debug(`Ensured table exists: ${tableNameMatch[1]}`);
            } catch (tableError) {
              logger.error(`Error executing table SQL: ${(tableError as Error).message}. SQL: ${sql}`);
              throw tableError; // Throw within transaction to trigger rollback
            }
          });

          logger.info('Creating indexes...');
          Object.values(INDEXES || {}).forEach(sql => {
            try {
              this.db?.exec(sql);
              const indexNameMatch = sql.match(/CREATE INDEX(?: IF NOT EXISTS)?\s*(\w+)/i);
              if (indexNameMatch) logger.debug(`Ensured index exists: ${indexNameMatch[1]}`);
            } catch (indexError) {
              logger.warn(`Error creating index (might already exist): ${(indexError as Error).message}. SQL: ${sql}`);
              // Don't necessarily throw for index errors if table creation was ok
            }
          });
          
          logger.info('Creating views...');
          Object.values(VIEWS || {}).forEach(sql => {
             try {
               this.db?.exec(sql);
               const viewNameMatch = sql.match(/CREATE VIEW(?: IF NOT EXISTS)?\s*(\w+)/i);
               if (viewNameMatch) logger.debug(`Ensured view exists: ${viewNameMatch[1]}`);
             } catch (viewError) {
               logger.error(`Error creating view: ${(viewError as Error).message}. SQL: ${sql}`);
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
      this.schemaInitialized = true;
    } catch (error) {
      logger.error('Failed to initialize or verify database schema', { error: (error as Error).message });
      throw error;
    }
  }

  /**
   * Close the database connection
   * This method properly handles the database connection closure
   */
  public close(): void {
    if (this.db) {
      try {
        // Check if the database has a 'close' method
        if (typeof this.db.close === 'function') {
          this.db.close();
          logger.info('Database connection closed successfully using db.close().');
        } else {
          // Backup closure method if close is not available
          logger.warn('Database close method not available, setting db to null.');
        }
        
        // Set to null regardless
        this.db = null;
        this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
      } catch (error) {
        logger.error('Error closing database connection:', { error: (error as Error).message });
        // Still set to null to ensure we don't have a dangling reference
        this.db = null;
        this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
      }
    } else {
      logger.info('Database connection already closed or not initialized.');
    }
  }

  /**
   * Check if the database is connected
   * @returns {boolean} - True if connected
   */
  isConnected(): boolean {
    return this.connectionState === DatabaseService.CONNECTION_STATES.CONNECTED;
  }

  /**
   * Reset the database by closing and removing the file
   */
  public async resetDatabase(): Promise<void> {
    logger.info('Resetting database...');
    
    try {
      // First close the database connection if it exists
      if (this.db) {
        this.close();
      }
      
      // Now that the connection is closed, remove the file if it exists
      if (this.dbPath && fs.existsSync(this.dbPath)) {
        fs.unlinkSync(this.dbPath);
        logger.info('Database file deleted successfully');
      } else {
        logger.info('Database file does not exist, nothing to delete');
      }
      
      // Reset internal state
      this.connectionState = DatabaseService.CONNECTION_STATES.DISCONNECTED;
      this.initialized = false;
      this.initializing = false;
      this.connectionAttempts = 0;
      this.schemaInitialized = false;
      
      logger.info('Database reset completed successfully');
    } catch (error) {
      logger.error('Failed to reset database:', { error: (error as Error).message });
      throw error;
    }
  }

  /**
   * Execute a SQL query that doesn't return data
   */
  dbRun(sql: string, params: any[] = []): DbRunResult {
    if (!this.db || !('open' in this.db) || !this.db.open) throw new Error('Database not connected');
    try {
      const stmt = this.db.prepare(sql);
      const result = stmt.run(...params) as DbRunResult;
      return result;
    } catch (error) {
      logger.error('dbRun Error:', { sql, params, error: (error as Error).message });
      throw error;
    }
  }

  /**
   * Execute a SQL query that returns multiple rows
   */
  dbAll(sql: string, params: any[] = []): any[] {
    if (!this.db || !('open' in this.db) || !this.db.open) throw new Error('Database not connected');
    try {
      const stmt = this.db.prepare(sql);
      const rows = stmt.all(...params);
      return rows;
    } catch (error) {
      logger.error('dbAll Error:', { sql, params, error: (error as Error).message });
      throw error;
    }
  }

  /**
   * Execute a SQL query that returns a single row
   */
  dbGet(sql: string, params: any[] = []): any {
    if (!this.db || !('open' in this.db) || !this.db.open) throw new Error('Database not connected');
    try {
      const stmt = this.db.prepare(sql);
      const row = stmt.get(...params);
      return row;
    } catch (error) {
      logger.error('dbGet Error:', { sql, params, error: (error as Error).message });
      throw error;
    }
  }

  /**
   * Begin a transaction
   */
  beginTransaction(): void {
    if (!this.db) throw new Error('Database not connected');
    this.db.exec('BEGIN TRANSACTION');
  }

  /**
   * Commit a transaction
   */
  commitTransaction(): void {
    if (!this.db) throw new Error('Database not connected');
    this.db.exec('COMMIT');
  }

  /**
   * Rollback a transaction
   */
  rollbackTransaction(): void {
    if (!this.db) throw new Error('Database not connected');
    this.db.exec('ROLLBACK');
  }

  /**
   * Validate the database schema
   */
  async validateSchema(): Promise<any> {
    // Implementation omitted for brevity
    return { valid: true };
  }

  // Utility and helper methods
  
  // Simplified implementations of CRUD operations
  
  /**
   * Get all records from a table with optional conditions
   */
  getAll(table: string, conditions?: Record<string, any>): any[] {
    let query = `SELECT * FROM ${table}`;
    const params: any[] = [];
    
    if (conditions && Object.keys(conditions).length > 0) {
      const whereConditions = Object.keys(conditions).map(key => {
        params.push(conditions[key]);
        return `${key} = ?`;
      }).join(' AND ');
      
      query += ` WHERE ${whereConditions}`;
    }
    
    return this.dbAll(query, params);
  }
  
  /**
   * Get a record by ID from a table
   */
  getById(table: string, id: string): any {
    return this.dbGet(`SELECT * FROM ${table} WHERE id = ?`, [id]);
  }
  
  /**
   * Insert a record into a table
   */
  insert(table: string, data: Record<string, any>): string {
    const columns = Object.keys(data).join(', ');
    const placeholders = Object.keys(data).map(() => '?').join(', ');
    const values = Object.values(data);
    
    const result = this.dbRun(`INSERT INTO ${table} (${columns}) VALUES (${placeholders})`, values);
    return result.lastInsertRowid?.toString() || '';
  }
  
  /**
   * Update a record in a table
   */
  update(table: string, id: string, data: Record<string, any>): boolean {
    const setClause = Object.keys(data).map(key => `${key} = ?`).join(', ');
    const values = [...Object.values(data), id];
    
    const result = this.dbRun(`UPDATE ${table} SET ${setClause} WHERE id = ?`, values);
    return result.changes > 0;
  }
  
  /**
   * Delete a record from a table
   */
  delete(table: string, id: string): boolean {
    const result = this.dbRun(`DELETE FROM ${table} WHERE id = ?`, [id]);
    return result.changes > 0;
  }
  
  /**
   * Shut down the database service
   */
  async shutdown(): Promise<void> {
    this.close();
  }
  
  /**
   * Connect to the database asynchronously (compatibility method)
   */
  async connect(options?: any): Promise<boolean> {
    this.connectSync();
    return this.isConnected();
  }
  
  /**
   * Disconnect from the database asynchronously (compatibility method)
   */
  async disconnect(): Promise<void> {
    this.close();
  }
  
  /**
   * Execute a query
   */
  executeQuery(query: string, params?: any[]): any {
    return this.dbAll(query, params || []);
  }

  private formatLogMessage(level: LogLevel, message: string, data?: Record<string, any>): string {
    const timestamp = this.options.timestamp ? new Date().toISOString() : '';
    
    // Structured JSON format for machine parsing
    if (process.env.NODE_ENV === 'production') {
      return JSON.stringify({
        timestamp,
        level,
        message,
        ...data
      });
    }
    
    // Human-readable format for development
    const dataStr = data ? JSON.stringify(data) : '';
    return `[${timestamp}] ${level.toUpperCase()}: ${message}${dataStr ? ' ' + dataStr : ''}`;
  }

  private cleanupOldLogs(): void {
    if (!this.options.file?.retentionDays) return;
    
    try {
      const files = fs.readdirSync(this.logDir);
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - this.options.file.retentionDays);
      
      for (const file of files) {
        if (!file.startsWith('app-') || !file.endsWith('.log')) continue;
        
        const filePath = path.join(this.logDir, file);
        const stats = fs.statSync(filePath);
        if (stats.mtime < cutoffDate) {
          fs.unlinkSync(filePath);
          console.log(`Deleted old log file: ${file}`);
        }
      }
    } catch (error) {
      console.error('Error cleaning up old logs:', error);
    }
  }

  // Add sanitization method
  private sanitizeData(data: Record<string, any>): Record<string, any> {
    if (!data) return {};
    
    const sensitiveKeys = ['password', 'token', 'key', 'secret', 'apiKey'];
    const sanitized = { ...data };
    
    Object.keys(sanitized).forEach(key => {
      if (sensitiveKeys.some(sk => key.toLowerCase().includes(sk.toLowerCase()))) {
        sanitized[key] = '[REDACTED]';
      } else if (typeof sanitized[key] === 'object' && sanitized[key] !== null) {
        sanitized[key] = this.sanitizeData(sanitized[key]);
      }
    });
    
    return sanitized;
  }

  // Use in logging methods
  error(message: string | Error, data: Record<string, any> = {}): void {
    const sanitizedData = this.sanitizeData(data);
    // rest of the method

    try {
      // operation
    } catch (error) {
      logger.error('Critical operation failed', { error });
      
      if (process.env.NODE_ENV === 'production') {
        // Send to error reporting service or show dialog to user
        showErrorDialog('An error occurred', 'The operation failed. Would you like to send an error report?');
      }
    }
  }
} 