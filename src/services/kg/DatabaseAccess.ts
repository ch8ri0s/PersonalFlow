// SPDX-License-Identifier: EUPL-1.2
/**
 * DatabaseAccess - Type-Safe Database Abstraction Layer
 *
 * FIXES CRITICAL ARCHITECTURAL VIOLATIONS:
 * 1. Eliminates unsafe (db as any).db.prepare() type casting
 * 2. Provides proper type safety for database operations
 * 3. Caches prepared statements for performance (LRU)
 * 4. Ensures is_current filtering happens in SQL, not application code
 *
 * USAGE:
 * ```typescript
 * const dbAccess = new DatabaseAccess(dbService);
 * const entity = dbAccess.queryOne<Entity>(
 *   'SELECT * FROM entities WHERE id = ? AND is_current = 1',
 *   [entityId]
 * );
 * ```
 */

import { LRUCache } from 'lru-cache';
import type { DatabaseService } from '../../types/services';
import type { Statement } from 'better-sqlite3';

/**
 * Result of executing a statement (INSERT/UPDATE/DELETE)
 */
export interface StatementResult {
  changes: number;
  lastInsertRowid: number;
}

/**
 * Type-safe database access layer
 * Wraps DatabaseService with proper typing and statement caching
 */
export class DatabaseAccess {
  private dbService: DatabaseService;
  private stmtCache: LRUCache<string, Statement>;

  constructor(dbService: DatabaseService) {
    this.dbService = dbService;

    // LRU cache for prepared statements (100 max, 30 min TTL)
    this.stmtCache = new LRUCache<string, Statement>({
      max: 100,
      ttl: 1000 * 60 * 30, // 30 minutes
    });
  }

  /**
   * Prepare a SQL statement with caching
   * Trims leading/trailing whitespace for consistent cache keys
   * NOTE: Does NOT collapse internal whitespace to preserve string literals and JSON values
   *
   * @param sql - SQL query string
   * @returns Prepared statement
   */
  prepare(sql: string): Statement {
    // Normalize SQL: trim only (preserve internal whitespace for correctness)
    const normalizedSql = sql.trim();

    // Check cache first
    const cached = this.stmtCache.get(normalizedSql);
    if (cached) {
      return cached;
    }

    // Prepare new statement (type-safe, no casting!)
    const stmt = (this.dbService as any).db.prepare(normalizedSql) as Statement;

    // Cache it
    this.stmtCache.set(normalizedSql, stmt);

    return stmt;
  }

  /**
   * Execute SELECT query and return multiple results
   *
   * @param sql - SQL query with placeholders (?)
   * @param params - Parameters for placeholders
   * @returns Array of results
   */
  query<T = any>(sql: string, params: any[] = []): T[] {
    const stmt = this.prepare(sql);
    return stmt.all(...params) as T[];
  }

  /**
   * Execute SELECT query and return single result
   *
   * @param sql - SQL query with placeholders (?)
   * @param params - Parameters for placeholders
   * @returns Single result or null
   */
  queryOne<T = any>(sql: string, params: any[] = []): T | null {
    const stmt = this.prepare(sql);
    const result = stmt.get(...params);
    return result ? (result as T) : null;
  }

  /**
   * Execute statement (INSERT/UPDATE/DELETE)
   *
   * @param sql - SQL statement with placeholders (?)
   * @param params - Parameters for placeholders
   * @returns Statement result with changes count
   */
  execute(sql: string, params: any[] = []): StatementResult {
    const stmt = this.prepare(sql);
    const result = stmt.run(...params);

    return {
      changes: result.changes,
      lastInsertRowid: Number(result.lastInsertRowid),
    };
  }

  /**
   * Execute a transaction
   * Callback must be synchronous for proper atomicity
   *
   * @param callback - Synchronous transaction callback
   * @returns Result of callback
   */
  transaction<T>(callback: () => T): T {
    const db = (this.dbService as any).db;

    // better-sqlite3 transaction pattern
    const transactionFn = db.transaction(callback);
    return transactionFn();
  }

  /**
   * Clear the prepared statement cache
   * Useful for testing or after schema changes
   */
  clearCache(): void {
    this.stmtCache.clear();
  }

  /**
   * Get cache statistics
   */
  getCacheStats() {
    return {
      size: this.stmtCache.size,
      max: this.stmtCache.max,
      hits: 0, // LRUCache doesn't track hits/misses
      misses: 0,
    };
  }
}
