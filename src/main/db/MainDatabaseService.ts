/**
 * Main Database Service for PersonalFlow CRM
 * Simplified database interface for single-user desktop app
 */

import type BetterSqlite3 from 'better-sqlite3';
import { getDatabaseConstructor } from '../../database/sqliteLoader';
import { logger } from '../../utils/logger';
import { paths } from '../../electron/appSetup';
import { createMigrator } from '../../database/migrationConfig';

export class MainDatabaseService {
  private _db: BetterSqlite3.Database | null = null;
  private dbPath: string;

  constructor(dbPath?: string) {
    // Use injected path or canonical default from appSetup
    this.dbPath = dbPath || paths.dbPath;
  }

  /**
   * Expose database instance as 'db' property for compatibility with DatabaseService interface
   * Required by services that access (this.db as any).db.prepare()
   */
  get db(): BetterSqlite3.Database {
    if (!this._db) {
      throw new Error('Database not initialized');
    }
    return this._db;
  }

  async initialize(): Promise<void> {
    try {
      // Get the appropriate SQLite constructor based on environment
      const DatabaseConstructor = getDatabaseConstructor();
      this._db = new DatabaseConstructor(this.dbPath);
      this._db.pragma('journal_mode = WAL');
      this._db.pragma('foreign_keys = ON');

      logger.info('Database initialized successfully', { path: this.dbPath });

      // Run pending migrations automatically
      await this.runMigrations();
    } catch (error) {
      logger.error('Failed to initialize database', error as Error);
      throw error;
    }
  }

  private async runMigrations(): Promise<void> {
    if (!this._db) {
      throw new Error('Database not initialized');
    }

    try {
      logger.info('Running database migrations...');
      const migrator = createMigrator(this._db);

      // Get pending migrations
      const pending = await migrator.pending();

      if (pending.length === 0) {
        logger.info('No pending migrations');
        return;
      }

      logger.info(`Found ${pending.length} pending migrations`);

      // Run migrations
      const results = await migrator.up();

      logger.info(`Successfully ran ${results.length} migrations`, {
        migrations: results.map((m) => m.name),
      });
    } catch (error) {
      logger.error('Failed to run migrations', error as Error);
      throw error;
    }
  }

  async close(): Promise<void> {
    if (this._db) {
      this._db.close();
      this._db = null;
      logger.info('Database closed');
    }
  }

  isConnected(): boolean {
    return this._db !== null && this._db.open;
  }

  // Simplified query methods for Knowledge Graph operations
  async query(sql: string, params?: any[]): Promise<any> {
    if (!this._db) throw new Error('Database not initialized');

    try {
      const stmt = this.db.prepare(sql);
      if (sql.trim().toUpperCase().startsWith('SELECT')) {
        return params ? stmt.all(...params) : stmt.all();
      } else {
        return params ? stmt.run(...params) : stmt.run();
      }
    } catch (error) {
      logger.error('Database query error', error as Error);
      throw error;
    }
  }

  async get(sql: string, params?: any[]): Promise<any> {
    if (!this._db) throw new Error('Database not initialized');

    try {
      const stmt = this._db.prepare(sql);
      return params ? stmt.get(...params) : stmt.get();
    } catch (error) {
      logger.error('Database get error', error as Error);
      throw error;
    }
  }

  async run(sql: string, params?: any[]): Promise<BetterSqlite3.RunResult> {
    if (!this._db) throw new Error('Database not initialized');

    try {
      const stmt = this._db.prepare(sql);
      return params ? stmt.run(...params) : stmt.run();
    } catch (error) {
      logger.error('Database run error', error as Error);
      throw error;
    }
  }

  async all(sql: string, params?: any[]): Promise<any[]> {
    if (!this._db) throw new Error('Database not initialized');

    try {
      const stmt = this._db.prepare(sql);
      return params ? stmt.all(...params) : stmt.all();
    } catch (error) {
      logger.error('Database all error', error as Error);
      throw error;
    }
  }

  // Transaction support
  transaction(fn: () => void): void {
    if (!this._db) throw new Error('Database not initialized');
    const transaction = this._db.transaction(fn);
    transaction();
  }

  // Prepare statement for reuse
  prepare(sql: string): any {
    if (!this._db) throw new Error('Database not initialized');
    return this._db.prepare(sql);
  }

  // Check if database is initialized
  isInitialized(): boolean {
    return this._db !== null;
  }
}

export default MainDatabaseService;
