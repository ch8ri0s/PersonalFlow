/**
 * Main Database Service for PersonalFlow CRM
 * Simplified database interface for single-user desktop app
 */

import Database from 'better-sqlite3-multiple-ciphers';
import { logger } from '../../utils/logger';
import { paths } from '../../electron/appSetup';
import { createMigrator } from '../../database/migrationConfig';

export class MainDatabaseService {
  private db: Database.Database | null = null;
  private dbPath: string;

  constructor(dbPath?: string) {
    // Use injected path or canonical default from appSetup
    this.dbPath = dbPath || paths.dbPath;
  }

  async initialize(): Promise<void> {
    try {
      this.db = new Database(this.dbPath);
      this.db.pragma('journal_mode = WAL');
      this.db.pragma('foreign_keys = ON');

      logger.info('Database initialized successfully', { path: this.dbPath });

      // Run pending migrations automatically
      await this.runMigrations();
    } catch (error) {
      logger.error('Failed to initialize database', error as Error);
      throw error;
    }
  }

  private async runMigrations(): Promise<void> {
    if (!this.db) {
      throw new Error('Database not initialized');
    }

    try {
      logger.info('Running database migrations...');
      const migrator = createMigrator(this.db);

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
    if (this.db) {
      this.db.close();
      this.db = null;
      logger.info('Database closed');
    }
  }

  isConnected(): boolean {
    return this.db !== null && this.db.open;
  }

  // Simplified query methods for Knowledge Graph operations
  async query(sql: string, params?: any[]): Promise<any> {
    if (!this.db) throw new Error('Database not initialized');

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
    if (!this.db) throw new Error('Database not initialized');

    try {
      const stmt = this.db.prepare(sql);
      return params ? stmt.get(...params) : stmt.get();
    } catch (error) {
      logger.error('Database get error', error as Error);
      throw error;
    }
  }

  async run(sql: string, params?: any[]): Promise<Database.RunResult> {
    if (!this.db) throw new Error('Database not initialized');

    try {
      const stmt = this.db.prepare(sql);
      return params ? stmt.run(...params) : stmt.run();
    } catch (error) {
      logger.error('Database run error', error as Error);
      throw error;
    }
  }

  async all(sql: string, params?: any[]): Promise<any[]> {
    if (!this.db) throw new Error('Database not initialized');

    try {
      const stmt = this.db.prepare(sql);
      return params ? stmt.all(...params) : stmt.all();
    } catch (error) {
      logger.error('Database all error', error as Error);
      throw error;
    }
  }

  // Transaction support
  transaction(fn: () => void): void {
    if (!this.db) throw new Error('Database not initialized');
    const transaction = this.db.transaction(fn);
    transaction();
  }

  // Check if database is initialized
  isInitialized(): boolean {
    return this.db !== null;
  }
}

export default MainDatabaseService;
