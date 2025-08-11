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
import Database from 'better-sqlite3';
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
        appInstance = app;
      } catch (error) {
        logger.warn('Electron app instance not available, using fallback paths');
      }
    }
  }

  private _resolvePaths(): void {
    if (!this.dbPath) {
      let userData: string;
      
      if (appInstance) {
        // Production: Use Electron's userData path
        userData = appInstance.getPath('userData');
      } else {
        // Development fallback: Use proper Application Support directory
        const appName = 'personalflow'; // Match the package.json name
        userData = join(os.homedir(), 'Library', 'Application Support', appName);
      }
      
      this.dbPath = join(userData, 'database.db');
      this.keyPath = this.keyPath || join(userData, 'encryption.key'); // Legacy path for migration
      
      // Debug: Log the actual paths being used
      logger.debug('Resolved database paths', { 
        dbPath: this.dbPath, 
        keyPath: this.keyPath,
        userData,
        hasAppInstance: !!appInstance
      });
    }
  }

  private _ensureDatabaseDirectory(): void {
    if (!this.dbPath) {
      throw new Error('Database path not resolved');
    }
    
    const dbDir = dirname(this.dbPath);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
      logger.info('Created database directory:', dbDir);
    }
  }

  private async _connect(): Promise<void> {
    if (!this.dbPath) {
      throw new Error('Database path not set');
    }

    logger.info('Connecting to database:', this.dbPath);

    // Create database instance
    this.db = new Database(this.dbPath, {
      verbose: (message?: any) => {
        logger.debug('SQLite:', message);
      }
    });

    // Enable database encryption in production if SQLCipher is available
    if (process.env.NODE_ENV === 'production' && this.isSQLCipherAvailable()) {
      try {
        // Get encryption key from secure storage
        const { DatabaseEncryptionService } = await import('../security/DatabaseEncryptionService');
        const encryptionService = new DatabaseEncryptionService();
        await encryptionService.initialize();
        
        // Use the raw key for SQLCipher PRAGMA
        const encryptionKey = (encryptionService as any).encryptionKey;
        if (encryptionKey) {
          this.db.pragma(`key = '${encryptionKey.toString('hex')}'`);
          
          // Verify the database can be opened with this key by running a simple query
          try {
            this.db.prepare('SELECT 1').get();
            logger.info('Database encryption enabled with SQLCipher');
          } catch (error) {
            logger.warn('Database may be unencrypted, attempting without key');
            // If it fails, the database might not be encrypted yet
            // Continue without key and let application-level encryption handle it
          }
        }
      } catch (error: any) {
        logger.warn('SQLCipher encryption setup failed, continuing without DB-level encryption:', { 
          error: error.message,
          fallback: 'Application-level encryption will be used'
        });
      }
    } else if (process.env.NODE_ENV === 'production') {
      logger.info('Production mode detected but SQLCipher not available - using application-level encryption only');
    }

    // Enable WAL mode for better concurrency
    this.db.pragma('journal_mode = WAL');

    // Set busy timeout
    this.db.pragma('busy_timeout = 30000');

    // Enable foreign keys
    this.db.pragma('foreign_keys = ON');

    // Set page size
    this.db.pragma('page_size = 4096');

    // Set cache size
    this.db.pragma('cache_size = -64000');

    // Set synchronous mode
    this.db.pragma('synchronous = NORMAL');

    // Set temp store to memory
    this.db.pragma('temp_store = MEMORY');

    // Set mmap size
    this.db.pragma('mmap_size = 268435456');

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