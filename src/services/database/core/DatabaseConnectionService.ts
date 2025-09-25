// @ts-nocheck
/**
 * DatabaseConnectionService - Database Connection Management
 * 
 * Handles database connection lifecycle, initialization, and connection state management.
 * Follows the modular pattern used by Contact, Gmail, and KnowledgeGraph services.
 */

import { join, dirname } from 'path';
import fs from 'fs';
import os from 'os';
import Database from 'better-sqlite3-multiple-ciphers';
import { fileURLToPath } from 'url';
import { SCHEMA_VERSION, TABLES, INDEXES, VIEWS } from '../../../utils/dbSchema';
import { logger } from '../../../utils/logger';
import { app } from 'electron';
import { Umzug } from 'umzug';
import { createMigrator } from '../../../database/migrationConfig';
import {
  DatabaseConnectionState,
  DatabasePaths,
  DatabaseTestOverrides,
  DatabaseConnection,
  DatabaseServiceBase,
  Database as DatabaseType
} from '../types';

/**
 * Helper to determine directory from current module
 */
const getDir = () => {
  try {
    return dirname(__filename);
  } catch {
    return __dirname;
  }
};

let appInstance: Electron.App | null = null;

export class DatabaseConnectionService implements DatabaseConnection, DatabaseServiceBase {
  private db: Database | null = null;
  private connectionState: DatabaseConnectionState = 'disconnected';
  private dbPath: string | null = null;
  private keyPath: string | null = null; // Legacy - kept for migration
  private initialized = false;
  private schemaInitialized = false;
  private lastError: Error | null = null;
  private migrator: Umzug | null = null;

  constructor(testOverrides?: DatabaseTestOverrides) {
    if (testOverrides) {
      this.dbPath = testOverrides.dbPath || null;
      this.keyPath = testOverrides.keyPath || null;
    }
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.info('DatabaseConnectionService already initialized');
      return;
    }

    if (this.connectionState === 'connecting') {
      throw new Error('DatabaseConnectionService initialization already in progress');
    }

    this.connectionState = 'connecting';
    logger.info('Initializing DatabaseConnectionService...');

    try {
      // Initialize app and paths
      this._initAppInstance();
      this._resolvePaths();
      this._ensureDatabaseDirectory();
      
      logger.info('Database initialization paths resolved', {
        dbPath: this.dbPath,
        hasAppInstance: !!appInstance,
        platform: process.platform
      });

      // Connect to database with retries
      let retries = 3;
      while (retries > 0) {
        try {
          await this._connect();
          break;
        } catch (error) {
          retries--;
          if (retries === 0) throw error;
          logger.warn(`Database connection failed, retrying... (${retries} attempts left)`);
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }

      if (!this.db) {
        throw new Error('Failed to establish database connection');
      }

      // Setup migrator only in development/CLI mode
      // In the Electron app, migrations should be run via CLI commands
      try {
        this.migrator = createMigrator(this.db);
        logger.info('Migration system initialized in connection service');
      } catch (error) {
        logger.warn('Migration system not available in production app - use CLI for migrations');
        this.migrator = null;
      }

      this.initialized = true;
      this.connectionState = 'connected';
      logger.info('DatabaseConnectionService initialized successfully');
    } catch (error: any) {
      this.connectionState = 'error';
      this.lastError = error;
      logger.error('DatabaseConnectionService initialization failed:', { error: error.message });
      throw error;
    }
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  isConnected(): boolean {
    return this.connectionState === 'connected' && 
           this.db !== null && 
           this.initialized;
  }

  getDatabase(): Database {
    if (!this.isConnected() || !this.db) {
      throw new Error('Database not connected. Call initialize() first.');
    }
    return this.db;
  }

  getMigrator(): Umzug | null {
    return this.migrator;
  }

  getConnectionState(): DatabaseConnectionState {
    return this.connectionState;
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.connectionState = 'disconnected';
      this.initialized = false;
      this.schemaInitialized = false;
      logger.info('Database connection closed');
    }
  }

  async resetDatabase(): Promise<void> {
    this.close();
    if (this.dbPath && fs.existsSync(this.dbPath)) {
      fs.unlinkSync(this.dbPath);
      logger.info('Database file deleted');
    }
    this.initialized = false;
    this.schemaInitialized = false;
  }

  getDatabasePath(): string | null {
    return this.dbPath;
  }

  setDatabasePaths(dbPath: string, keyPath?: string): void {
    this.dbPath = dbPath;
    this.keyPath = keyPath;
  }

  getLastError(): Error | null {
    return this.lastError;
  }

  clearLastError(): void {
    this.lastError = null;
  }

  async initializeSchema(): Promise<void> {
    if (this.schemaInitialized) {
      return;
    }

    this._ensureConnected();
    
    try {
      this.db!.exec('BEGIN TRANSACTION');
      await this._initializeSchema();
      this.db!.exec('COMMIT');
      this.schemaInitialized = true;
      logger.info('Schema initialized successfully');
    } catch (error) {
      this.db!.exec('ROLLBACK');
      throw error;
    }
  }

  isSchemaInitialized(): boolean {
    return this.schemaInitialized;
  }

  // ──────────────────────
  // Private Methods
  // ──────────────────────

  private isSQLCipherAvailable(): boolean {
    try {
      // Try to create a test database with SQLCipher PRAGMA key
      const testDb = new Database(':memory:');
      testDb.pragma("key = 'test'");
      testDb.close();
      return true;
    } catch (error: any) {
      // If PRAGMA key fails, SQLCipher is not available
      logger.debug('SQLCipher not available:', error.message);
      return false;
    }
  }

  private _initAppInstance(): void {
    if (!appInstance) {
      try {
        // Ensure we can access the app instance
        if (typeof app !== 'undefined' && app && app.isReady && app.isReady()) {
          appInstance = app;
          logger.debug('Electron app instance acquired successfully');
        } else if (typeof app !== 'undefined' && app) {
          // App exists but might not be ready yet
          appInstance = app;
          logger.debug('Electron app instance acquired (not ready yet)');
        } else {
          throw new Error('Electron app not available');
        }
      } catch (error) {
        logger.warn('Electron app instance not available, using fallback paths:', error);
        appInstance = null;
      }
    }
  }

  private _resolvePaths(): void {
    if (!this.dbPath) {
      let userData: string;
      
      if (appInstance) {
        try {
          // Production: Use Electron's userData path (which uses the app name)
          userData = appInstance.getPath('userData');
          logger.debug('Using Electron userData path:', userData);
          
          // Log the app name for debugging
          try {
            const appName = appInstance.getName();
            logger.debug('Electron app name:', appName);
          } catch (e) {
            logger.debug('Could not get app name:', e);
          }
        } catch (error) {
          logger.warn('Failed to get userData path from app instance, using fallback:', error);
          userData = this._getFallbackUserDataPath();
        }
      } else {
        // Fallback: Use Application Support directory
        userData = this._getFallbackUserDataPath();
        logger.debug('Using fallback userData path:', userData);
      }
      
      // Use separate database for development vs production
      const isDev = process.env.NODE_ENV === 'development';
      const dbName = isDev ? 'database-dev.db' : 'database.db';
      this.dbPath = join(userData, dbName);
      this.keyPath = this.keyPath || join(userData, 'encryption.key'); // Legacy path for migration
      
      // Debug: Log the actual paths being used
      logger.debug('Resolved database paths', { 
        dbPath: this.dbPath, 
        keyPath: this.keyPath,
        userData,
        hasAppInstance: !!appInstance,
        platform: process.platform
      });
    }
  }

  private _getFallbackUserDataPath(): string {
    // Determine app name based on environment
    let appName: string;
    
    if (process.env.NODE_ENV === 'production') {
      // Production: Use the productName from package.json
      appName = 'PersonalFlow CRM';
    } else {
      // Development: Use a separate directory to avoid conflicts
      appName = 'PersonalFlow CRM Dev';
    }
    
    switch (process.platform) {
      case 'darwin': // macOS
        return join(os.homedir(), 'Library', 'Application Support', appName);
      case 'win32': // Windows
        return join(os.homedir(), 'AppData', 'Roaming', appName);
      case 'linux': // Linux
        return join(os.homedir(), '.config', appName);
      default:
        // Fallback for unknown platforms
        return join(os.homedir(), appName.toLowerCase().replace(/\s+/g, '-'));
    }
  }

  private _ensureDatabaseDirectory(): void {
    if (!this.dbPath) {
      throw new Error('Database path not resolved');
    }
    
    const dbDir = dirname(this.dbPath);
    logger.debug('Ensuring database directory exists:', { dbDir, dbPath: this.dbPath });
    
    try {
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
        logger.info('Created database directory:', dbDir);
      } else {
        logger.debug('Database directory already exists:', dbDir);
      }
      
      // Check permissions
      try {
        fs.accessSync(dbDir, fs.constants.W_OK);
        logger.debug('Database directory is writable:', dbDir);
      } catch (error: any) {
        logger.error('Database directory is not writable:', { dbDir, error: error.message });
        throw new Error(`Database directory is not writable: ${dbDir}`);
      }
    } catch (error: any) {
      logger.error('Failed to ensure database directory:', { 
        dbDir, 
        dbPath: this.dbPath, 
        error: error.message,
        code: error.code
      });
      throw error;
    }
  }

  private async _connect(): Promise<void> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }

    logger.info('Connecting to database:', this.dbPath);

    try {
      // Create database instance
      this.db = new Database(this.dbPath, {
        verbose: (message?: any) => {
          logger.debug('SQLite:', message);
        }
      });
      logger.debug('Database connection established successfully');
    } catch (error: any) {
      logger.error('Failed to create database connection:', { 
        path: this.dbPath, 
        error: error.message,
        code: error.code 
      });
      throw new Error(`Database connection failed: ${error.message}`);
    }

    // Enable database encryption in production if SQLCipher is available
    if (process.env.NODE_ENV === 'production' && this.isSQLCipherAvailable()) {
      try {
        logger.debug('Attempting to initialize database encryption...');
        
        // Get encryption key from secure storage
        const { DatabaseEncryptionService } = await import('../security/DatabaseEncryptionService');
        const encryptionService = new DatabaseEncryptionService();
        await encryptionService.initialize();
        
        // Use the raw key for SQLCipher PRAGMA
        const encryptionKey = (encryptionService as any).encryptionKey;
        if (encryptionKey) {
          this.db!.pragma(`key = '${encryptionKey.toString('hex')}'`);
          
          // Verify the database can be opened with this key by running a simple query
          try {
            this.db!.prepare('SELECT 1').get();
            logger.info('Database encryption enabled with SQLCipher');
          } catch (error) {
            logger.warn('Database may be unencrypted, attempting without key');
            // If it fails, the database might not be encrypted yet
            // Continue without key and let application-level encryption handle it
          }
        } else {
          logger.warn('No encryption key available, continuing without database encryption');
        }
      } catch (error: any) {
        logger.warn('SQLCipher encryption setup failed, continuing without DB-level encryption:', { 
          error: error.message,
          stack: error.stack,
          fallback: 'Application-level encryption will be used'
        });
        // Don't fail initialization - continue without encryption
      }
    } else if (process.env.NODE_ENV === 'production') {
      logger.info('Production mode detected but SQLCipher not available - using application-level encryption only');
    } else {
      logger.debug('Development mode - skipping database encryption');
    }

    // Enable WAL mode for better concurrency
    if (this.db) {
      try {
        this.db.pragma('journal_mode = WAL');
        logger.debug('WAL mode enabled for database');
      } catch (error: any) {
        logger.warn('Failed to enable WAL mode:', error.message);
        // Continue anyway - this is not critical
      }
    } else {
      throw new Error('Database connection is null after initialization');
    }

    // Set busy timeout
    try {
      this.db.pragma('busy_timeout = 30000');
      logger.debug('Database busy timeout set to 30 seconds');
    } catch (error: any) {
      logger.warn('Failed to set busy timeout:', error.message);
      // Continue anyway - this is not critical
    }

    // Enable foreign keys
    try {
      this.db.pragma('foreign_keys = ON');
      logger.debug('Foreign key constraints enabled');
    } catch (error: any) {
      logger.warn('Failed to enable foreign key constraints:', error.message);
      // Continue anyway - this could affect data integrity but won't prevent startup
    }

    // Set page size
    try {
      this.db.pragma('page_size = 4096');
      logger.debug('Database page size set to 4096');
    } catch (error: any) {
      logger.warn('Failed to set page size:', error.message);
      // Continue anyway - this is optimization, not critical
    }

    // Set cache size
    try {
      this.db.pragma('cache_size = -64000');
      logger.debug('Database cache size set to 64MB');
    } catch (error: any) {
      logger.warn('Failed to set cache size:', error.message);
      // Continue anyway - this is optimization, not critical
    }

    logger.info('Database connection initialized successfully with all settings applied');

    // Set synchronous mode
    try {
      this.db.pragma('synchronous = NORMAL');
      logger.debug('Database synchronous mode set to NORMAL');
    } catch (error: any) {
      logger.warn('Failed to set synchronous mode:', error.message);
      // Continue anyway - this affects performance but not functionality
    }

    // Set temp store to memory
    try {
      this.db.pragma('temp_store = MEMORY');
      logger.debug('Database temp store set to MEMORY');
    } catch (error: any) {
      logger.warn('Failed to set temp store:', error.message);
      // Continue anyway - this is optimization
    }

    // Set mmap size
    try {
      this.db.pragma('mmap_size = 268435456');
      logger.debug('Database mmap size set to 256MB');
    } catch (error: any) {
      logger.warn('Failed to set mmap size:', error.message);
      // Continue anyway - this is optimization
    }

    logger.info('Database connection established');
  }

  private async _initializeSchema(): Promise<void> {
    if (!this.db) {
      throw new Error('Database not connected');
    }

    logger.info('Initializing database schema...');

    // Create tables
    Object.values(TABLES).forEach(table => {
      this.db!.exec(table);
    });

    // Create indexes
    Object.values(INDEXES).forEach(index => {
      this.db!.exec(index);
    });

    // Create views
    Object.values(VIEWS).forEach(view => {
      this.db!.exec(view);
    });

    // Set schema version
    this.db.pragma(`user_version = ${SCHEMA_VERSION}`);

    logger.info('Schema initialized successfully');
  }

  private _ensureConnected(): void {
    if (!this.isConnected()) {
      const error = new Error('Database not connected or not fully initialized. Call initialize() first.');
      this.lastError = error;
      throw error;
    }

    if (this.lastError) {
      this.clearLastError();
    }
  }

  async isNewDatabase(): Promise<boolean> {
    this._ensureConnected();
    
    try {
      // Check if any core tables exist using direct SQL
      const tables = await this.db!.prepare(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name IN ('contacts', 'organizations', 'interactions')
      `).all();
      
      // If no core tables exist, it's a new database
      if (tables.length === 0) {
        return true;
      }
      
      return false;
    } catch (error) {
      // If we can't check tables, assume it's new
      logger.warn('Could not check for existing tables, assuming new database');
      return true;
    }
  }
} 