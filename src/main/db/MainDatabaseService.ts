/**
 * Main Database Service for PersonalFlow CRM
 * Simplified database interface for single-user desktop app
 */

import type BetterSqlite3 from 'better-sqlite3';
import { getDatabaseConstructor } from '../../database/sqliteLoader';
import { logger } from '../../utils/logger';
import { paths } from '../../electron/appSetup';
import { createMigrator } from '../../database/migrationConfig';
import { SecurityValidator } from '../../utils/securityValidation';

export class MainDatabaseService {
  private _db: BetterSqlite3.Database | null = null;
  private dbPath: string;
  private transactionDepth = 0;
  private savepoints: string[] = [];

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

  // Transaction support with nested transaction handling via savepoints

  /**
   * Begin a new transaction or create a savepoint for nested transactions
   * Supports nested transactions through SQLite SAVEPOINT mechanism
   */
  beginTransaction(): void {
    if (!this._db) throw new Error('Database not initialized');

    if (this.transactionDepth === 0) {
      // Start new transaction with IMMEDIATE lock to prevent write conflicts
      this._db.prepare('BEGIN IMMEDIATE').run();
      logger.debug('Transaction started');
    } else {
      // Nested transaction - use savepoint with validated name
      const timestamp = Date.now();
      const depth = this.transactionDepth;

      // Ensure transactionDepth is a valid number
      if (!Number.isInteger(depth) || depth < 0) {
        throw new Error(`Invalid transaction depth: ${depth}`);
      }

      const savepoint = `sp_${timestamp}_${depth}`;

      // Validate savepoint name to prevent SQL injection
      SecurityValidator.validateSavepointName(savepoint);

      this._db.prepare(`SAVEPOINT ${savepoint}`).run();
      this.savepoints.push(savepoint);
      logger.debug(`Savepoint created: ${savepoint}`, {
        depth: this.transactionDepth,
      });
    }

    this.transactionDepth++;
  }

  /**
   * Commit the current transaction or release a savepoint
   * If this is a nested transaction, releases the savepoint
   * If this is the outermost transaction, commits all changes
   */
  commit(): void {
    if (!this._db) throw new Error('Database not initialized');

    if (this.transactionDepth === 0) {
      throw new Error('No active transaction to commit');
    }

    this.transactionDepth--;

    if (this.transactionDepth === 0) {
      // Commit outermost transaction
      this._db.prepare('COMMIT').run();
      this.savepoints = [];
      logger.debug('Transaction committed');
    } else {
      // Release savepoint for nested transaction
      const savepoint = this.savepoints.pop();
      if (savepoint) {
        // Validate savepoint name before using in SQL
        SecurityValidator.validateSavepointName(savepoint);
        this._db.prepare(`RELEASE SAVEPOINT ${savepoint}`).run();
        logger.debug(`Savepoint released: ${savepoint}`, {
          depth: this.transactionDepth,
        });
      }
    }
  }

  /**
   * Rollback the current transaction or savepoint
   * If this is a nested transaction, rolls back to the savepoint
   * If this is the outermost transaction, rolls back all changes
   */
  rollback(): void {
    if (!this._db) throw new Error('Database not initialized');

    if (this.transactionDepth === 0) {
      throw new Error('No active transaction to rollback');
    }

    this.transactionDepth--;

    if (this.transactionDepth === 0) {
      // Rollback outermost transaction
      this._db.prepare('ROLLBACK').run();
      this.savepoints = [];
      logger.debug('Transaction rolled back');
    } else {
      // Rollback to savepoint for nested transaction
      const savepoint = this.savepoints.pop();
      if (savepoint) {
        // Validate savepoint name before using in SQL
        SecurityValidator.validateSavepointName(savepoint);
        this._db.prepare(`ROLLBACK TO SAVEPOINT ${savepoint}`).run();
        // Note: Rolling back to a savepoint doesn't release it, so we need to release it
        this._db.prepare(`RELEASE SAVEPOINT ${savepoint}`).run();
        logger.debug(`Rolled back to savepoint: ${savepoint}`, {
          depth: this.transactionDepth,
        });
      }
    }
  }

  /**
   * Execute a callback within a transaction boundary
   * Automatically commits on success or rolls back on error
   *
   * @param callback - Synchronous function to execute within transaction
   * @returns Result of the callback
   * @throws Re-throws any error from callback after rollback
   */
  withTransaction<T>(callback: () => T): T {
    this.beginTransaction();

    try {
      const result = callback();
      this.commit();
      return result;
    } catch (error) {
      this.rollback();
      logger.error('Transaction rolled back due to error', error as Error);
      throw error;
    }
  }

  /**
   * Legacy transaction method using better-sqlite3's transaction wrapper
   * Kept for backwards compatibility but withTransaction is recommended
   *
   * @deprecated Use withTransaction for better error handling and nested transaction support
   */
  transaction(fn: () => void): void {
    if (!this._db) throw new Error('Database not initialized');
    const transaction = this._db.transaction(fn);
    transaction();
  }

  /**
   * Check if currently within a transaction
   */
  isInTransaction(): boolean {
    return this.transactionDepth > 0;
  }

  /**
   * Get current transaction depth (0 = no transaction, >0 = nested level)
   */
  getTransactionDepth(): number {
    return this.transactionDepth;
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
