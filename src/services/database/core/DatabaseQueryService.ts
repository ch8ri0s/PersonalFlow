/**
 * DatabaseQueryService - SQL Operations and Query Execution
 * 
 * Handles prepared statements, query execution, and result formatting.
 * Follows the modular pattern used by Contact, Gmail, and KnowledgeGraph services.
 */

import { logger } from '../../../utils/logger';
import { DatabaseConnectionService } from './DatabaseConnectionService';
import { DatabaseServiceBase, ServiceResult, DbRunResult } from '../types';

export class DatabaseQueryService implements DatabaseServiceBase {
  private connectionService: DatabaseConnectionService;
  private initialized = false;

  constructor(connectionService: DatabaseConnectionService) {
    this.connectionService = connectionService;
  }

  async initialize(): Promise<void> {
    if (this.initialized) {
      logger.info('DatabaseQueryService already initialized');
      return;
    }
    
    // Ensure connection service is ready
    if (!this.connectionService.isConnected()) {
      throw new Error('Connection service must be initialized first');
    }
    
    this.initialized = true;
    logger.info('DatabaseQueryService initialized');
  }

  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Execute SQL statement
   */
  async dbExec(sql: string): Promise<void> {
    this.ensureInitialized();
    try {
      const db = this.connectionService.getDatabase();
      db.exec(sql);
      logger.debug('SQL executed successfully', { sql: sql.substring(0, 100) + '...' });
    } catch (error: any) {
      logger.error('SQL execution failed', { sql: sql.substring(0, 100) + '...', error: error.message });
      throw error;
    }
  }

  /**
   * Prepare a SQL statement for execution
   */
  prepare(sql: string): any {
    this.ensureInitialized();
    try {
      const db = this.connectionService.getDatabase();
      return db.prepare(sql);
    } catch (error: any) {
      logger.error('Statement preparation failed', { sql: sql.substring(0, 100) + '...', error: error.message });
      throw error;
    }
  }

  /**
   * Run SQL statement with parameters
   */
  async dbRun(sql: string, params: any[] = []): Promise<{ changes: number; lastID: number }> {
    this.ensureInitialized();
    try {
      const db = this.connectionService.getDatabase();
      const stmt = db.prepare(sql);
      const result = stmt.run(...params);
      
      const returnValue = {
        changes: result.changes,
        lastID: result.lastInsertRowid as number
      };

      logger.debug('SQL run completed', { 
        sql: sql.substring(0, 100) + '...', 
        params: params.length,
        changes: returnValue.changes,
        lastID: returnValue.lastID
      });

      return returnValue;
    } catch (error: any) {
      logger.error('SQL run failed', { 
        sql: sql.substring(0, 100) + '...', 
        params: params.length, 
        error: error.message 
      });
      throw error;
    }
  }

  /**
   * Get all rows from SQL query
   */
  async dbAll(sql: string, params: any[] = []): Promise<any[]> {
    this.ensureInitialized();
    try {
      const db = this.connectionService.getDatabase();
      const stmt = db.prepare(sql);
      const result = stmt.all(...params);

      logger.debug('SQL all completed', { 
        sql: sql.substring(0, 100) + '...', 
        params: params.length,
        rowCount: result.length
      });

      return result;
    } catch (error: any) {
      logger.error('SQL all failed', { 
        sql: sql.substring(0, 100) + '...', 
        params: params.length, 
        error: error.message 
      });
      throw error;
    }
  }

  /**
   * Get single row from SQL query
   */
  async dbGet(sql: string, params: any[] = []): Promise<any> {
    this.ensureInitialized();
    try {
      const db = this.connectionService.getDatabase();
      const stmt = db.prepare(sql);
      const result = stmt.get(...params);

      logger.debug('SQL get completed', { 
        sql: sql.substring(0, 100) + '...', 
        params: params.length,
        hasResult: !!result
      });

      return result;
    } catch (error: any) {
      logger.error('SQL get failed', { 
        sql: sql.substring(0, 100) + '...', 
        params: params.length, 
        error: error.message 
      });
      throw error;
    }
  }

  /**
   * Run SQL with retry logic for resilience
   */
  async dbRunWithRetry(
    sql: string, 
    params: any[] = [], 
    maxRetries: number = 3
  ): Promise<{ changes: number; lastID: number }> {
    this.ensureInitialized();
    
    let lastError: Error;
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        return await this.dbRun(sql, params);
      } catch (error: any) {
        lastError = error;
        
        if (attempt < maxRetries) {
          const delay = Math.pow(2, attempt) * 100; // Exponential backoff
          logger.warn(`SQL retry attempt ${attempt}/${maxRetries}`, { 
            sql: sql.substring(0, 100) + '...', 
            error: error.message,
            retryIn: delay 
          });
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
    
    logger.error(`SQL failed after ${maxRetries} attempts`, { 
      sql: sql.substring(0, 100) + '...', 
      params: params.length, 
      error: lastError!.message 
    });
    throw lastError!;
  }

  /**
   * Escape SQL strings for safety
   */
  sqlEscape(value: any): string {
    if (!value || value === null || value === undefined) {
      return '';
    }
    // Simple SQL escaping - double single quotes
    return String(value).replace(/'/g, "''");
  }

  /**
   * Get table information
   */
  async getTableInfo(tableName: string): Promise<any[]> {
    this.ensureInitialized();
    try {
      return await this.dbAll(`PRAGMA table_info(${this.sqlEscape(tableName)})`);
    } catch (error: any) {
      logger.error('Failed to get table info', { tableName, error: error.message });
      throw error;
    }
  }

  /**
   * Get all table names
   */
  async getTableNames(): Promise<string[]> {
    this.ensureInitialized();
    try {
      const result = await this.dbAll(`
        SELECT name FROM sqlite_master 
        WHERE type='table' AND name NOT LIKE 'sqlite_%'
        ORDER BY name
      `);
      return result.map((row: any) => row.name);
    } catch (error: any) {
      logger.error('Failed to get table names', { error: error.message });
      throw error;
    }
  }

  /**
   * Get indexes for a table
   */
  async getIndexes(tableName: string): Promise<any[]> {
    this.ensureInitialized();
    try {
      return await this.dbAll(`PRAGMA index_list(${this.sqlEscape(tableName)})`);
    } catch (error: any) {
      logger.error('Failed to get indexes', { tableName, error: error.message });
      throw error;
    }
  }

  /**
   * Create an index
   */
  async createIndex(tableName: string, columnName: string, unique = false): Promise<void> {
    this.ensureInitialized();
    const uniqueKeyword = unique ? 'UNIQUE' : '';
    const indexName = `idx_${tableName}_${columnName}`;
    const sql = `CREATE ${uniqueKeyword} INDEX IF NOT EXISTS ${indexName} ON ${tableName}(${columnName})`;
    
    try {
      await this.dbExec(sql);
      logger.info('Index created', { tableName, columnName, unique, indexName });
    } catch (error: any) {
      logger.error('Failed to create index', { tableName, columnName, error: error.message });
      throw error;
    }
  }

  /**
   * Drop an index
   */
  async dropIndex(indexName: string): Promise<void> {
    this.ensureInitialized();
    try {
      await this.dbExec(`DROP INDEX IF EXISTS ${indexName}`);
      logger.info('Index dropped', { indexName });
    } catch (error: any) {
      logger.error('Failed to drop index', { indexName, error: error.message });
      throw error;
    }
  }

  /**
   * Get database version
   */
  async getVersion(): Promise<string> {
    this.ensureInitialized();
    try {
      const result = await this.dbGet('SELECT sqlite_version() as version');
      return result?.version || 'unknown';
    } catch (error: any) {
      logger.error('Failed to get database version', { error: error.message });
      throw error;
    }
  }

  /**
   * Get table schema information
   */
  async getTableSchema(tableName: string): Promise<Array<{
    cid: number;
    name: string;
    type: string;
    notnull: number;
    dflt_value: any;
    pk: number;
  }>> {
    this.ensureInitialized();
    try {
      return await this.dbAll(`PRAGMA table_info(${this.sqlEscape(tableName)})`);
    } catch (error: any) {
      logger.error('Failed to get table schema', { tableName, error: error.message });
      throw error;
    }
  }

  private ensureInitialized(): void {
    if (!this.initialized) {
      throw new Error('DatabaseQueryService not initialized');
    }
    
    if (!this.connectionService.isConnected()) {
      throw new Error('Database connection not available');
    }
  }
} 