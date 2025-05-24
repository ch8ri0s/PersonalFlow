import { join, dirname } from 'path';
import fs from 'fs';
import crypto from 'crypto';
import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { SCHEMA_VERSION, TABLES, INDEXES, VIEWS } from '../utils/dbSchema';
import { logger } from '../utils/logger';
import { app } from 'electron';
import { DatabaseService as DatabaseServiceInterface } from '../types/services';
import sqlite3 from 'better-sqlite3';
import {
  createMigrator,
  createMigrationFile,
} from '../database/migrationConfig';
import { Umzug } from 'umzug';

const ENCRYPTION_KEY_LENGTH = 32;
type DatabaseConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'error';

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
const dbServiceDirPath = getDir();

let appInstance: Electron.App | null = null;

/**
 * Result format for SQL mutation statements
 */
interface DbRunResult {
  changes: number;
  lastInsertRowid?: number;
  lastID?: number;
}

/**
 * DatabaseService
 *
 * - Singleton: only one connection allowed
 * - Handles: schema management, encryption key handling, connection lifecycle
 * - Ready for: testing, production, in-memory databases
 */
export default class DatabaseService implements DatabaseServiceInterface {
  static _instance: DatabaseService | null = null;
  private static _initializing: boolean = false;

  private db: sqlite3.Database | null = null;
  private encryptionKey: Buffer | null = null;
  private connectionState: DatabaseConnectionState = 'disconnected';
  private dbPath: string | null = null;
  private keyPath: string | null = null;
  private initialized = false;
  private schemaInitialized = false;
  private migrator: Umzug | null = null;
  private lastError: Error | null = null;

  /**
   * Constructor accepts test overrides for paths
   */
  private constructor(testOverrides?: { dbPath?: string; keyPath?: string }) {
    if (testOverrides) {
      this.dbPath = testOverrides.dbPath || null;
      this.keyPath = testOverrides.keyPath || null;
    }
  }

  /**
   * Singleton accessor
   */
  static async getInstance(): Promise<DatabaseService> {
    if (!DatabaseService._instance) {
      if (DatabaseService._initializing) {
        throw new Error('Database service is currently initializing');
      }
      DatabaseService._initializing = true;
      try {
        DatabaseService._instance = new DatabaseService();
        await DatabaseService._instance.initialize();
      } finally {
        DatabaseService._initializing = false;
      }
    }
    return DatabaseService._instance;
  }

  /**
   * Reset singleton (used for testing)
   */
  static resetSingletonForTest(): void {
    DatabaseService._instance = null;
  }

  /**
   * Get last error if any
   */
  getLastError(): Error | null {
    return this.lastError;
  }

  /**
   * Clear last error
   */
  clearLastError(): void {
    this.lastError = null;
  }

  /**
   * Explicitly set database paths
   */
  setDatabasePaths(dbPath: string, keyPath: string): void {
    this.dbPath = dbPath;
    this.keyPath = keyPath;
  }

  /**
   * Initialization entry point
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    if (this.connectionState !== 'disconnected') {
      logger.warn('DatabaseService is already connected');
      return;
    }

    this.connectionState = 'connecting';
    logger.info('Initializing DatabaseService...');

    try {
      this._initAppInstance();
      this._resolvePaths();
      this._ensureDatabaseDirectory();
      this._loadEncryptionKey();
      await this._connect();
      await this._initializeSchema();

      if (this.db) {
        this.migrator = createMigrator(this.db);
        logger.info('Migration system initialized');
      }

      this.initialized = true;
      this.connectionState = 'connected';
      this.schemaInitialized = true;
      logger.info('DatabaseService initialized successfully.');
    } catch (error: any) {
      this.connectionState = 'error';
      this.lastError = error;
      logger.error('DatabaseService failed to initialize.', {
        error: error.message,
      });
      throw error;
    }
  }

  /**
   * Checks if DB connection is ready
   */
  isConnected(): boolean {
    return this.connectionState === 'connected' && 
           this.db !== null && 
           this.initialized &&
           this.schemaInitialized;
  }

  /**
   * Initializes the Electron app instance
   */
  private _initAppInstance() {
    if (!appInstance) {
      try {
        appInstance = app;
      } catch {
        appInstance = {
          getPath: () => join(dbServiceDirPath, '..', '..', 'data'),
        } as unknown as Electron.App;
      }
    }
  }

  /**
   * Resolves default paths if not manually set
   */
  private _resolvePaths() {
    if (!this.dbPath && appInstance) {
      this.dbPath = join(appInstance.getPath('userData'), 'database.sqlite');
    }
    if (!this.keyPath && appInstance) {
      this.keyPath = join(appInstance.getPath('userData'), '.key');
    }
    if (!this.dbPath || !this.keyPath) {
      throw new Error('Database paths not properly configured.');
    }
  }

  /**
   * Ensures database directory exists
   */
  private _ensureDatabaseDirectory() {
    const dbDir = dirname(this.dbPath!);
    if (!fs.existsSync(dbDir)) {
      fs.mkdirSync(dbDir, { recursive: true });
    }
  }

  /**
   * Loads or creates a local encryption key
   */
  private _loadEncryptionKey() {
    const keyFile = this.keyPath!;
    if (fs.existsSync(keyFile)) {
      const key = fs.readFileSync(keyFile);
      if (key.length !== ENCRYPTION_KEY_LENGTH)
        throw new Error('Invalid encryption key');
      this.encryptionKey = key;
    } else {
      const key = crypto.randomBytes(ENCRYPTION_KEY_LENGTH);
      fs.writeFileSync(keyFile, key, { mode: 0o600 });
      this.encryptionKey = key;
    }
  }

  /**
   * Connects to SQLite using better-sqlite3
   */
  private async _connect() {
    if (!this.dbPath) {
      throw new Error('Missing dbPath');
    }

    try {
      const options: sqlite3.Options = {
        verbose: process.env.NODE_ENV === 'development' ? console.log : undefined,
        timeout: 10000,
      };

      this.db = new Database(this.dbPath, options);
      this.db.exec('PRAGMA journal_mode = WAL;');
      this.connectionState = 'connected';
    } catch (error) {
      this.lastError = error as Error;
      logger.error('Error connecting to database:', { 
        error: error instanceof Error ? error.message : String(error),
        dbPath: this.dbPath 
      });
      throw error;
    }
  }

  /**
   * Sets up schema: tables, indexes, views
   */
  private async _initializeSchema() {
    if (!this.db) {
      throw new Error('DB not open');
    }

    try {
      const tx = this.db.transaction(() => {
        this.db!.exec(
          `CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY, value TEXT)`
        );

        const versionRow = this.db!.prepare(
          `SELECT value FROM schema_meta WHERE key = 'schema_version'`
        ).get() as { value: string } | undefined;
        
        const currentVersion = versionRow?.value;
        
        if (currentVersion !== SCHEMA_VERSION) {
          Object.values(TABLES).forEach((sql) => this.db!.exec(sql));
          Object.values(INDEXES).forEach((sql) => this.db!.exec(sql));
          Object.values(VIEWS).forEach((sql) => this.db!.exec(sql));
          this.db!.prepare(
            `INSERT OR REPLACE INTO schema_meta (key, value) VALUES (?, ?)`
          ).run('schema_version', SCHEMA_VERSION);
        }
      });

      tx();
      this.schemaInitialized = true;
    } catch (error) {
      this.lastError = error as Error;
      logger.error('Error initializing schema:', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Closes the database
   */
  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
      this.connectionState = 'disconnected';
    }
  }

  /**
   * Deletes database file and resets service state
   */
  async resetDatabase(): Promise<void> {
    this.close();
    if (this.dbPath && fs.existsSync(this.dbPath)) {
      fs.unlinkSync(this.dbPath);
    }
    this.initialized = false;
    this.schemaInitialized = false;
  }

  // ──────────────────────
  // Low-level SQL Utilities
  // ──────────────────────

  /**
   * Checks if DB connection is ready and throws if not
   */
  private _ensureConnected() {
    if (!this.isConnected()) {
      const error = new Error('Database not connected or not fully initialized. Call initialize() first.');
      this.lastError = error;
      throw error;
    }

    if (this.lastError) {
      this.clearLastError();
    }
  }

  /**
   * Execute a SQL statement that modifies data
   */
  async dbRun(sql: string, params: any[] = []): Promise<{ changes: number; lastID: number }> {
    this._ensureConnected();
    try {
      const stmt = this.db!.prepare(sql);
      const result = stmt.run(...params);
      return {
        changes: result.changes,
        lastID: Number(result.lastInsertRowid)
      };
    } catch (error) {
      this.lastError = error as Error;
      logger.error('Error executing SQL query:', { 
        sql, 
        params, 
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Execute a SQL query that returns multiple rows
   */
  async dbAll(sql: string, params: any[] = []): Promise<any[]> {
    this._ensureConnected();
    try {
      const stmt = this.db!.prepare(sql);
      return stmt.all(...params);
    } catch (error) {
      this.lastError = error as Error;
      logger.error('Error executing SQL query:', { 
        sql, 
        params, 
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Execute a SQL query that returns a single row
   */
  async dbGet(sql: string, params: any[] = []): Promise<any> {
    this._ensureConnected();
    try {
      const stmt = this.db!.prepare(sql);
      return stmt.get(...params);
    } catch (error: any) {
      this.lastError = error;
      logger.error('Error executing SQL query:', { 
        sql, 
        params, 
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Execute a SQL statement directly
   */
  async dbExec(sql: string): Promise<void> {
    this._ensureConnected();
    try {
      this.db!.exec(sql);
    } catch (error) {
      this.lastError = error as Error;
      logger.error('Error executing SQL statement:', { 
        sql, 
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Start a transaction
   */
  async beginTransaction(): Promise<void> {
    this._ensureConnected();
    await this.dbExec('BEGIN TRANSACTION');
  }

  /**
   * Commit a transaction
   */
  async commitTransaction(): Promise<void> {
    this._ensureConnected();
    await this.dbExec('COMMIT');
  }

  /**
   * Rollback a transaction
   */
  async rollbackTransaction(): Promise<void> {
    this._ensureConnected();
    await this.dbExec('ROLLBACK');
  }

  /**
   * Backup the database to a file
   */
  async backup(targetPath: string): Promise<void> {
    this._ensureConnected();
    try {
      await this.db!.backup(targetPath);
    } catch (error) {
      this.lastError = error as Error;
      logger.error('Error backing up database:', { 
        targetPath, 
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Restore the database from a file
   */
  async restore(sourcePath: string): Promise<void> {
    if (!this.db) {
      throw new Error('Database not connected');
    }

    try {
      // Close current connection
      this.db.close();
      
      // Copy backup file to current database file
      fs.copyFileSync(sourcePath, this.dbPath!);
      
      // Reconnect
      await this._connect();
    } catch (error) {
      this.lastError = error as Error;
      logger.error('Error restoring database:', { 
        sourcePath, 
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Vacuum the database
   */
  async vacuum(): Promise<void> {
    this._ensureConnected();
    await this.dbExec('VACUUM');
  }

  /**
   * Get information about a table
   */
  async getTableInfo(tableName: string): Promise<any[]> {
    return this.dbAll('PRAGMA table_info(?)', [tableName]);
  }

  /**
   * Get all table names
   */
  async getTableNames(): Promise<string[]> {
    const result = await this.dbAll(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    );
    return result.map(row => row.name);
  }

  /**
   * Get all indexes for a table
   */
  async getIndexes(tableName: string): Promise<any[]> {
    return this.dbAll('PRAGMA index_list(?)', [tableName]);
  }

  /**
   * Create an index
   */
  async createIndex(tableName: string, columnName: string, unique = false): Promise<void> {
    const indexName = `idx_${tableName}_${columnName}`;
    const sql = `CREATE ${unique ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${indexName} ON ${tableName}(${columnName})`;
    await this.dbExec(sql);
  }

  /**
   * Drop an index
   */
  async dropIndex(indexName: string): Promise<void> {
    await this.dbExec(`DROP INDEX IF EXISTS ${indexName}`);
  }

  /**
   * Get database version
   */
  async getVersion(): Promise<string> {
    const result = await this.dbGet('PRAGMA user_version');
    return result.user_version.toString();
  }

  /**
   * Get the raw database instance for services that need direct access
   * WARNING: Use with caution - this bypasses the service layer
   */
  getRawDatabase(): sqlite3.Database {
    this._ensureConnected();
    return this.db!;
  }

  /**
   * Run migrations
   */
  async migrate(targetVersion?: string): Promise<void> {
    if (!this.migrator) {
      throw new Error('Migrator not initialized');
    }

    try {
      if (targetVersion) {
        await this.migrator.up({ to: targetVersion });
      } else {
        await this.migrator.up();
      }
    } catch (error) {
      this.lastError = error as Error;
      logger.error('Error running migrations:', { 
        targetVersion,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  // ──────────────────────
  // CRUD Helpers
  // ──────────────────────

  async insert(table: string, data: Record<string, any>): Promise<string> {
    const keys = Object.keys(data);
    const placeholders = keys.map(() => '?').join(', ');
    const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`;
    const result = await this.dbRun(sql, Object.values(data));
    return result.lastID?.toString() || '';
  }

  async update(table: string, id: string, data: Record<string, any>): Promise<boolean> {
    const setClause = Object.keys(data)
      .map((key) => `${key} = ?`)
      .join(', ');
    const values = [...Object.values(data), id];
    const sql = `UPDATE ${table} SET ${setClause} WHERE id = ?`;
    const result = await this.dbRun(sql, values);
    return result.changes > 0;
  }

  async delete(table: string, id: string): Promise<boolean> {
    const result = await this.dbRun(`DELETE FROM ${table} WHERE id = ?`, [id]);
    return result.changes > 0;
  }

  async getById(table: string, id: string): Promise<any> {
    const result = await this.dbGet(`SELECT * FROM ${table} WHERE id = ?`, [id]);
    return result;
  }

  async getAll(table: string, conditions: Record<string, any> = {}): Promise<any[]> {
    const whereClause = Object.keys(conditions)
      .map((key) => `${key} = ?`)
      .join(' AND ');
    const sql = `SELECT * FROM ${table}${
      whereClause ? ` WHERE ${whereClause}` : ''
    }`;
    const params = Object.values(conditions);
    return await this.dbAll(sql, params);
  }

  /**
   * Graceful shutdown wrapper
   */
  async shutdown(): Promise<void> {
    this.close();
  }

  /**
   * Returns the current migrator instance
   */
  getMigrator(): Umzug | null {
    return this.migrator;
  }

  /**
   * Runs all pending migrations
   */
  async runMigrations(): Promise<void> {
    if (!this.migrator) {
      throw new Error('Migrator not initialized');
    }

    try {
      await this.migrator.up();
      logger.info('Migrations completed successfully');
    } catch (error) {
      logger.error('Failed to run migrations', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Reverts the most recent migration
   */
  async revertLastMigration(): Promise<void> {
    if (!this.migrator) {
      throw new Error('Migrator not initialized');
    }

    try {
      await this.migrator.down();
      logger.info('Last migration reverted successfully');
    } catch (error) {
      logger.error('Failed to revert migration', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Creates a new migration file
   *
   * @param name The descriptive name of the migration
   * @returns The path to the created migration file
   */
  createMigration(name: string): string {
    return createMigrationFile(name);
  }

  /**
   * Gets a list of pending migrations
   */
  async getPendingMigrations(): Promise<string[]> {
    if (!this.migrator) {
      throw new Error('Migrator not initialized');
    }

    try {
      const pending = await this.migrator.pending();
      return pending.map((migration) => migration.name);
    } catch (error) {
      logger.error('Failed to get pending migrations', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  /**
   * Gets a list of executed migrations
   */
  async getExecutedMigrations(): Promise<string[]> {
    if (!this.migrator) {
      throw new Error('Migrator not initialized');
    }

    try {
      const executed = await this.migrator.executed();
      return executed.map(migration => migration.name);
    } catch (error) {
      logger.error('Failed to get executed migrations', {
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }
}
