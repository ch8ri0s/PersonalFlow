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
  async initialize(): Promise<boolean> {
    if (this.initialized) {
      return true;
    }

    if (this.connectionState !== 'disconnected') {
      logger.warn('DatabaseService is already connected');
      return false;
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
      return true;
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
  async dbRun<T = any>(sql: string, params: any[] = []): Promise<{ changes: number; lastInsertRowid?: number }> {
    this._ensureConnected();
    try {
      const stmt = this.db!.prepare(sql);
      const result = stmt.run(...params);
      return {
        changes: result.changes,
        lastInsertRowid: Number(result.lastInsertRowid)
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
  async dbAll<T = any>(sql: string, params: any[] = []): Promise<T[]> {
    this._ensureConnected();
    try {
      const stmt = this.db!.prepare(sql);
      return stmt.all(...params) as T[];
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
  async dbGet<T = any>(sql: string, params: any[] = []): Promise<T | undefined> {
    this._ensureConnected();
    try {
      const stmt = this.db!.prepare(sql);
      const result = stmt.get(...params);
      return result as T | undefined;
    } catch (error: any) {
      this.lastError = error;
      logger.error('Error executing SQL query:', { sql, params, error });
      throw error;
    }
  }

  /**
   * Prepare a SQL statement
   */
  prepare<T extends Record<string, any>>(sql: string): sqlite3.Statement<T> {
    this._ensureConnected();
    try {
      return this.db!.prepare(sql);
    } catch (error) {
      this.lastError = error as Error;
      logger.error('Error preparing SQL statement:', { 
        sql, 
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  }

  beginTransaction(): void {
    if (!this.db) throw new Error('Database not connected');
    this.db.exec('BEGIN TRANSACTION');
  }

  commitTransaction(): void {
    if (!this.db) throw new Error('Database not connected');
    this.db.exec('COMMIT');
  }

  rollbackTransaction(): void {
    if (!this.db) throw new Error('Database not connected');
    this.db.exec('ROLLBACK');
  }

  // ──────────────────────
  // CRUD Helpers
  // ──────────────────────

  async insert(table: string, data: Record<string, any>): Promise<string> {
    const keys = Object.keys(data);
    const placeholders = keys.map(() => '?').join(', ');
    const sql = `INSERT INTO ${table} (${keys.join(', ')}) VALUES (${placeholders})`;
    const result = await this.dbRun(sql, Object.values(data));
    return result.lastInsertRowid?.toString() || '';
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
