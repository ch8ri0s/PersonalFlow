// SPDX-License-Identifier: EUPL-1.2
/**
 * Main Database Service for PersonalFlow CRM
 * Simplified database interface for single-user desktop app
 */

import type BetterSqlite3 from 'better-sqlite3';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import fs from 'node:fs';
import path from 'node:path';
import { getDatabaseConstructor } from '../../database/sqliteLoader';
import { logger } from '../../utils/logger';
import { paths } from '../../electron/appSetup';
import { createMigrator } from '../../database/migrationConfig';
import { SecurityValidator } from '../../utils/securityValidation';
import { DatabaseEncryptionService } from '../../services/database/security/DatabaseEncryptionService';
import { performance } from 'node:perf_hooks';
import {
  shouldMigrateToEncrypted,
  performEncryptionMigration,
} from './helpers/encryption-helpers';
import { loadVectorExtension } from './helpers/vector-extension-loader';

/**
 * LRU (Least Recently Used) Cache implementation for prepared statements
 * Provides automatic eviction of least recently used items when capacity is reached
 *
 * @template K - Key type (typically string for SQL queries)
 * @template V - Value type (typically prepared statements)
 */
class LRUCache<K, V> {
  private cache: Map<K, V>;
  private maxSize: number;
  private hits = 0;
  private misses = 0;

  constructor(maxSize: number = 500) {
    this.cache = new Map();
    this.maxSize = maxSize;
  }

  /**
   * Get value from cache and mark as recently used
   * @param key - Cache key
   * @returns Cached value or undefined if not found
   */
  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, value);
      this.hits++;
    } else {
      this.misses++;
    }
    return value;
  }

  /**
   * Set value in cache, evicting oldest if at capacity
   * @param key - Cache key
   * @param value - Value to cache
   */
  set(key: K, value: V): void {
    // Remove if exists to update position
    this.cache.delete(key);

    // Evict oldest if at capacity
    if (this.cache.size >= this.maxSize) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }

    this.cache.set(key, value);
  }

  /**
   * Clear all cached items
   */
  clear(): void {
    this.cache.clear();
    this.hits = 0;
    this.misses = 0;
  }

  /**
   * Get current cache size
   */
  get size(): number {
    return this.cache.size;
  }

  /**
   * Get cache statistics
   */
  getStats(): {
    size: number;
    maxSize: number;
    hits: number;
    misses: number;
    hitRate: number;
  } {
    const total = this.hits + this.misses;
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      hits: this.hits,
      misses: this.misses,
      hitRate: total > 0 ? this.hits / total : 0,
    };
  }
}

export class MainDatabaseService implements IDatabaseAccess {
  private _db: BetterSqlite3.Database | null = null;
  private dbPath: string;
  private transactionDepth = 0;
  private savepoints: string[] = [];
  private vectorSearchEnabled = false;
  private encryptionService: DatabaseEncryptionService | null = null;
  private encryptionEnabled = false;

  // LRU cache for prepared statements (500 max size)
  private statementCache = new LRUCache<string, BetterSqlite3.Statement>(500);

  // Query performance tracking
  private slowQueryThresholdMs = 100; // Log queries slower than 100ms

  constructor(dbPath?: string) {
    // Use injected path or canonical default from appSetup
    this.dbPath = dbPath || paths.dbPath;

    // Check if encryption should be enabled
    this.encryptionEnabled = DatabaseEncryptionService.isEncryptionEnabled();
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
      await this.initializeEncryption();
      this.initializeDatabase();
      this.applyEncryptionPragmas();
      this.applyStandardPragmas();
      this.vectorSearchEnabled = loadVectorExtension(this._db!);

      logger.info('Database initialized successfully', {
        path: this.dbPath,
        vectorSearchEnabled: this.vectorSearchEnabled,
      });

      await this.runMigrations();
    } catch (error) {
      logger.error('Failed to initialize database', error as Error);
      throw error;
    }
  }

  /**
   * Initialize encryption service if enabled
   */
  private async initializeEncryption(): Promise<void> {
    if (!this.encryptionEnabled) return;

    logger.info(
      'Database encryption is enabled, initializing encryption service'
    );
    this.encryptionService = DatabaseEncryptionService.getInstance();
    await this.encryptionService.initialize();

    // Check if we need to migrate an existing unencrypted database
    const needsMigration = await shouldMigrateToEncrypted(
      this.encryptionService,
      this.dbPath
    );
    if (needsMigration) {
      await performEncryptionMigration(this.encryptionService, this.dbPath);
    }
  }

  /**
   * Initialize database connection
   */
  private initializeDatabase(): void {
    const DatabaseConstructor = getDatabaseConstructor();
    this._db = new DatabaseConstructor(this.dbPath);
  }

  /**
   * Apply encryption pragmas if encryption is enabled
   */
  private applyEncryptionPragmas(): void {
    if (!this.encryptionEnabled || !this.encryptionService || !this._db) return;

    const encryptionPragmas = this.encryptionService.getEncryptionPragmas();
    for (const pragma of encryptionPragmas) {
      this._db.exec(pragma);
    }
    logger.info('Applied database encryption pragmas');
  }

  /**
   * Apply standard SQLite pragmas for performance and safety
   */
  private applyStandardPragmas(): void {
    if (!this._db) return;

    // Standard SQLite pragmas
    this._db.pragma('journal_mode = WAL');
    this._db.pragma('foreign_keys = ON');

    // Performance optimizations (2025-11-08)
    this._db.pragma('cache_size = -64000'); // 64MB cache
    this._db.pragma('temp_store = MEMORY'); // Memory temp tables
    this._db.pragma('mmap_size = 30000000000'); // Memory-mapped I/O
    this._db.pragma('synchronous = NORMAL'); // Balance safety/performance
    this._db.pragma('optimize'); // Update query planner statistics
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

      // Create pre-migration backup
      const backupPath = `${this.dbPath}.backup-${Date.now()}`;
      fs.copyFileSync(this.dbPath, backupPath);
      logger.info('Created pre-migration backup', { path: backupPath });

      // Run migrations
      const results = await migrator.up();

      logger.info(`Successfully ran ${results.length} migrations`, {
        migrations: results.map((m) => m.name),
      });

      // Clean up backups older than 30 days (non-fatal)
      try {
        const dbDir = path.dirname(this.dbPath);
        const dbBase = path.basename(this.dbPath);
        const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
        // eslint-disable-next-line security/detect-non-literal-fs-filename
        const files = fs.readdirSync(dbDir);
        for (const file of files) {
          if (!file.startsWith(dbBase + '.backup-')) continue;
          const timestampStr = file.split('.backup-')[1];
          const timestamp = parseInt(timestampStr, 10);
          if (!isNaN(timestamp) && timestamp < cutoff) {
            // eslint-disable-next-line security/detect-non-literal-fs-filename
            fs.unlinkSync(path.join(dbDir, file));
            logger.info('Deleted old migration backup', { file });
          }
        }
      } catch (cleanupError) {
        logger.warn(
          'Failed to clean up old migration backups',
          cleanupError as Error
        );
      }
    } catch (error) {
      logger.error('Failed to run migrations', error as Error);
      throw error;
    }
  }

  async close(): Promise<void> {
    if (this._db) {
      // Perform WAL checkpoint (TRUNCATE) to merge WAL into main database
      try {
        this._db.pragma('wal_checkpoint(TRUNCATE)');
        logger.debug('WAL checkpoint completed');
      } catch (error) {
        logger.warn('Failed to checkpoint WAL on close', error as Error);
      }

      this._db.close();
      this._db = null;
      logger.info('Database closed');
    }

    // Clean up encryption service
    if (this.encryptionService) {
      await this.encryptionService.cleanup();
      this.encryptionService = null;
    }
  }

  isConnected(): boolean {
    return this._db !== null && this._db.open;
  }

  /**
   * Execute statement based on operation type
   * @private
   */
  private executeStatement(
    operation: 'query' | 'get' | 'run' | 'all',
    sql: string,
    params: any[] | undefined,
    stmt: BetterSqlite3.Statement
  ): any {
    if (operation === 'get') {
      return params ? stmt.get(...params) : stmt.get();
    }
    if (operation === 'run') {
      return params ? stmt.run(...params) : stmt.run();
    }
    if (operation === 'all') {
      return params ? stmt.all(...params) : stmt.all();
    }
    // operation === 'query'
    if (sql.trim().toUpperCase().startsWith('SELECT')) {
      return params ? stmt.all(...params) : stmt.all();
    }
    return params ? stmt.run(...params) : stmt.run();
  }

  /**
   * Execute query with performance monitoring and timing
   * Logs slow queries that exceed threshold
   *
   * @private
   */
  private executeWithTiming<T>(
    sql: string,
    params: any[] | undefined,
    operation: 'query' | 'get' | 'run' | 'all',
    stmt: BetterSqlite3.Statement
  ): T {
    const startTime = performance.now();

    try {
      const result = this.executeStatement(operation, sql, params, stmt);
      const duration = performance.now() - startTime;

      // Log slow queries
      if (duration > this.slowQueryThresholdMs) {
        logger.warn('Slow query detected', {
          duration: `${duration.toFixed(2)}ms`,
          sql: sql.substring(0, 200), // First 200 chars
          paramCount: params?.length || 0,
          operation,
        });
      }

      return result as T;
    } catch (error) {
      const duration = performance.now() - startTime;
      logger.error('Query failed', {
        duration: `${duration.toFixed(2)}ms`,
        sql: sql.substring(0, 200),
        error,
      });
      throw error;
    }
  }

  // Simplified query methods for Knowledge Graph operations
  async query(sql: string, params?: any[]): Promise<any> {
    if (!this._db) throw new Error('Database not initialized');

    try {
      const stmt = this.prepareWithCache(sql);
      return this.executeWithTiming(sql, params, 'query', stmt);
    } catch (error) {
      logger.error('Database query error', error as Error);
      throw error;
    }
  }

  async get(sql: string, params?: any[]): Promise<any> {
    if (!this._db) throw new Error('Database not initialized');

    try {
      const stmt = this.prepareWithCache(sql);
      return this.executeWithTiming(sql, params, 'get', stmt);
    } catch (error) {
      logger.error('Database get error', error as Error);
      throw error;
    }
  }

  async run(sql: string, params?: any[]): Promise<BetterSqlite3.RunResult> {
    if (!this._db) throw new Error('Database not initialized');

    try {
      const stmt = this.prepareWithCache(sql);
      return this.executeWithTiming(sql, params, 'run', stmt);
    } catch (error) {
      logger.error('Database run error', error as Error);
      throw error;
    }
  }

  // Execute one or more statements with no result set (DDL / batch). Runs the
  // whole string at once (not statement-cached); errors propagate to the caller.
  exec(sql: string): void {
    if (!this._db) throw new Error('Database not initialized');
    this._db.exec(sql);
  }

  async all(sql: string, params?: any[]): Promise<any[]> {
    if (!this._db) throw new Error('Database not initialized');

    try {
      const stmt = this.prepareWithCache(sql);
      return this.executeWithTiming(sql, params, 'all', stmt);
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

  /** Alias for commit() — satisfies DatabaseService interface */
  commitTransaction(): void {
    this.commit();
  }

  /** Alias for rollback() — satisfies DatabaseService interface */
  rollbackTransaction(): void {
    this.rollback();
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

  /**
   * Prepare statement with LRU caching
   * Caches prepared statements to avoid re-compilation overhead
   *
   * @param sql - SQL query string
   * @returns Prepared statement (cached or newly created)
   */
  private prepareWithCache(sql: string): BetterSqlite3.Statement {
    if (!this._db) throw new Error('Database not initialized');

    // Check cache first
    const cached = this.statementCache.get(sql);
    if (cached) {
      return cached;
    }

    // Create new prepared statement and cache it
    const stmt = this._db.prepare(sql);
    this.statementCache.set(sql, stmt);
    return stmt;
  }

  /**
   * Prepare statement for reuse (legacy method, uses cache internally)
   * @deprecated Use prepareWithCache internally, or call query methods directly
   */
  prepare(sql: string): any {
    return this.prepareWithCache(sql);
  }

  /**
   * Get prepared statement cache statistics
   * Useful for monitoring cache performance and hit rates
   */
  getCacheStats(): {
    size: number;
    maxSize: number;
    hits: number;
    misses: number;
    hitRate: number;
  } {
    return this.statementCache.getStats();
  }

  /**
   * Clear prepared statement cache
   * Should be called when significant schema changes occur
   */
  clearStatementCache(): void {
    this.statementCache.clear();
  }

  /**
   * Set a SQLite pragma value.
   * Exposed to avoid callers reaching into private db handle.
   */
  setPragma(pragma: string): void {
    if (!this._db) throw new Error('Database not initialized');
    this._db.pragma(pragma);
  }

  /**
   * Set slow query threshold for performance monitoring
   * @param thresholdMs - Threshold in milliseconds (default: 100ms)
   */
  setSlowQueryThreshold(thresholdMs: number): void {
    this.slowQueryThresholdMs = thresholdMs;
  }

  // Check if database is initialized
  isInitialized(): boolean {
    return this._db !== null;
  }

  /**
   * Check if vector search is enabled
   * Returns true if sqlite-vec extension loaded successfully
   */
  isVectorSearchEnabled(): boolean {
    return this.vectorSearchEnabled;
  }

  /**
   * Check if database encryption is enabled
   */
  isEncryptionEnabled(): boolean {
    return this.encryptionEnabled;
  }

  /**
   * Get encryption status information
   */
  async getEncryptionStatus(): Promise<{
    enabled: boolean;
    encrypted: boolean;
    algorithm?: string;
    keyPresent?: boolean;
  }> {
    const status = {
      enabled: this.encryptionEnabled,
      encrypted: false,
      algorithm: undefined as string | undefined,
      keyPresent: false,
    };

    if (this.encryptionEnabled && this.encryptionService) {
      status.encrypted = await this.encryptionService.isDatabaseEncrypted(
        this.dbPath
      );
      status.algorithm = 'AES-256-CBC (SQLite3MultipleCiphers)';
      status.keyPresent = await this.encryptionService.validateKey(this.dbPath);
    }

    return status;
  }

  /**
   * Re-key the database with a new encryption key
   * Requires the database to already be encrypted
   */
  async rekeyDatabase(): Promise<void> {
    if (!this.encryptionEnabled || !this.encryptionService) {
      throw new Error('Encryption is not enabled');
    }

    const isEncrypted = await this.encryptionService.isDatabaseEncrypted(
      this.dbPath
    );
    if (!isEncrypted) {
      throw new Error(
        'Database is not encrypted. Use migration to encrypt first.'
      );
    }

    // Close current connection
    if (this._db) {
      await this.close();
    }

    // Perform rekey operation
    await this.encryptionService.rekeyDatabase(this.dbPath);

    // Re-initialize with new key
    await this.initialize();

    logger.info('Database re-keyed successfully');
  }

  /**
   * Export the encryption key for backup (requires elevated permissions)
   * Returns base64 encoded key
   */
  async exportEncryptionKey(): Promise<string | null> {
    if (!this.encryptionEnabled || !this.encryptionService) {
      return null;
    }

    const secureStorage =
      require('../services/SecureStorageService').secureStorage;
    return await secureStorage.exportKey();
  }

  /**
   * Import an encryption key from backup
   */
  async importEncryptionKey(base64Key: string): Promise<void> {
    if (!this.encryptionEnabled) {
      throw new Error('Encryption is not enabled');
    }

    const secureStorage =
      require('../services/SecureStorageService').secureStorage;
    await secureStorage.importKey(base64Key);

    // Re-initialize with imported key
    if (this._db) {
      await this.close();
    }
    await this.initialize();

    logger.info('Encryption key imported successfully');
  }
}

export default MainDatabaseService;
