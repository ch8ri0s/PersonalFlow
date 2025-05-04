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
    return dirname(fileURLToPath(import.meta.url));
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

  private db: sqlite3.Database | null = null;
  private encryptionKey: Buffer | null = null;
  private connectionState: DatabaseConnectionState = 'disconnected';
  private dbPath: string | null = null;
  private keyPath: string | null = null;
  private initialized = false;
  private initializing = false;
  private schemaInitialized = false;
  private migrator: Umzug | null = null;

  /**
   * Constructor accepts test overrides for paths
   */
  constructor(testOverrides?: { dbPath?: string; keyPath?: string }) {
    if (DatabaseService._instance) {
      return DatabaseService._instance;
    }

    if (testOverrides) {
      this.dbPath = testOverrides.dbPath || null;
      this.keyPath = testOverrides.keyPath || null;
    }

    DatabaseService._instance = this;
  }

  /**
   * Singleton accessor
   */
  static getInstance(): DatabaseService {
    if (!DatabaseService._instance) {
      DatabaseService._instance = new DatabaseService();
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
    if (this.initialized || this.initializing) return false;

    this.initializing = true;
    this.connectionState = 'connecting';
    logger.info('Initializing DatabaseService...');

    try {
      this._initAppInstance();
      this._resolvePaths();
      this._ensureDatabaseDirectory();
      this._loadEncryptionKey();
      this._connect();
      this._initializeSchema();

      if (this.db) {
        this.migrator = createMigrator(this.db);
        logger.info('Migration system initialized');
      }

      this.initialized = true;
      this.connectionState = 'connected';
      logger.info('DatabaseService initialized successfully.');
      return true;
    } catch (error: any) {
      this.connectionState = 'error';
      logger.error('DatabaseService failed to initialize.', {
        error: error.message,
      });
      throw error;
    } finally {
      this.initializing = false;
    }
  }

  /**
   * Checks if DB connection is ready
   */
  isConnected(): boolean {
    return this.connectionState === 'connected';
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
  private _connect() {
    if (!this.dbPath) throw new Error('Missing dbPath');

    const options: sqlite3.Options = {
      verbose: process.env.NODE_ENV === 'development' ? console.log : undefined,
      timeout: 10000,
    };

    this.db = new Database(this.dbPath, options);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.connectionState = 'connected';
  }

  /**
   * Sets up schema: tables, indexes, views
   */
  private _initializeSchema() {
    if (!this.db) throw new Error('DB not open');

    const tx = this.db.transaction(() => {
      this.db!.exec(
        `CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY, value TEXT)`
      );

      const currentVersion = this.db!.prepare(
        `SELECT value FROM schema_meta WHERE key = 'schema_version'`
      ).get()?.value;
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

  dbRun(sql: string, params: any[] = []): DbRunResult {
    if (!this.db) throw new Error('Database not connected');
    return this.db.prepare(sql).run(...params) as DbRunResult;
  }

  dbAll(sql: string, params: any[] = []): any[] {
    if (!this.db) throw new Error('Database not connected');
    return this.db.prepare(sql).all(...params);
  }

  dbGet(sql: string, params: any[] = []): any {
    if (!this.db) throw new Error('Database not connected');
    return this.db.prepare(sql).get(...params);
  }

  prepare<T = any>(sql: string): sqlite3.Statement<T> {
    if (!this.db) throw new Error('Database not connected');
    return this.db.prepare<T>(sql);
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

  insert(table: string, data: Record<string, any>): string {
    const keys = Object.keys(data);
    const placeholders = keys.map(() => '?').join(', ');
    const sql = `INSERT INTO ${table} (${keys.join(
      ', '
    )}) VALUES (${placeholders})`;
    const result = this.dbRun(sql, Object.values(data));
    return result.lastInsertRowid?.toString() || '';
  }

  update(table: string, id: string, data: Record<string, any>): boolean {
    const setClause = Object.keys(data)
      .map((k) => `${k} = ?`)
      .join(', ');
    const values = [...Object.values(data), id];
    const sql = `UPDATE ${table} SET ${setClause} WHERE id = ?`;
    return this.dbRun(sql, values).changes > 0;
  }

  delete(table: string, id: string): boolean {
    const result = this.dbRun(`DELETE FROM ${table} WHERE id = ?`, [id]);
    return result.changes > 0;
  }

  getById(table: string, id: string): any {
    return this.dbGet(`SELECT * FROM ${table} WHERE id = ?`, [id]);
  }

  getAll(table: string, conditions?: Record<string, any>): any[] {
    let sql = `SELECT * FROM ${table}`;
    const params: any[] = [];

    if (conditions) {
      const clauses = Object.entries(conditions).map(([k, v]) => {
        params.push(v);
        return `${k} = ?`;
      });
      sql += ` WHERE ${clauses.join(' AND ')}`;
    }

    return this.dbAll(sql, params);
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
      logger.info('Running pending migrations...');
      const migrations = await this.migrator.up();

      if (migrations.length === 0) {
        logger.info('No pending migrations to run');
      } else {
        logger.info(`Successfully ran ${migrations.length} migrations`);
        migrations.forEach((migration) => {
          logger.info(`Ran migration: ${migration.name}`);
        });
      }
    } catch (error) {
      logger.error('Failed to run migrations', error);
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
      logger.info('Reverting last migration...');
      const result = await this.migrator.down();
      if (result.length > 0) {
        logger.info(`Reverted migration: ${result[0].name}`);
      } else {
        logger.info('No migrations to revert');
      }
    } catch (error) {
      logger.error('Failed to revert migration', error);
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
      logger.error('Failed to get pending migrations', error);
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
      return await this.migrator.executed();
    } catch (error) {
      logger.error('Failed to get executed migrations', error);
      throw error;
    }
  }
}
