// SPDX-License-Identifier: EUPL-1.2
/**
 * IDatabaseAccess — minimal interface for the concrete MainDatabaseService.
 *
 * Repositories and services that operate on the live SQLite database accept
 * this interface instead of the legacy `DatabaseService` type, which
 * MainDatabaseService does not (and is not expected to) fully implement.
 *
 * DESIGN RULES
 * - List ONLY methods that are actually called by BaseRepository, its
 *   subclasses, or the services that accept a db parameter.
 * - Do NOT mirror the full DatabaseService interface — that type is used
 *   in different contexts and must not be modified.
 * - MainDatabaseService satisfies this interface without structural changes
 *   (all members already exist).
 */

import type BetterSqlite3 from 'better-sqlite3';

export interface IDatabaseAccess {
  /**
   * The raw better-sqlite3 Database instance.
   * Repositories use this to call `.prepare()` synchronously for complex or
   * performance-sensitive queries (statement caching, CTE queries, etc.).
   */
  readonly db: BetterSqlite3.Database;

  /**
   * Prepare a SQL statement and return it for synchronous execution.
   * Used by repositories that manage their own statement caching.
   * Return type is intentionally `any` — the prepared-statement API is
   * consumed synchronously and the caller decides how to invoke it.
   */
  prepare(sql: string): any;

  /**
   * Execute a SQL string returning an array of rows.
   * The optional generic parameter narrows the row shape for callers that
   * know their query schema; the runtime impl returns rows untyped, so the
   * generic is purely a caller-side convenience.
   */
  all<T = any>(sql: string, params?: any[]): Promise<T[]>;

  /**
   * Execute a SQL string returning a single row.
   */
  get(sql: string, params?: any[]): Promise<any>;

  /**
   * Execute a SQL string performing a write (INSERT / UPDATE / DELETE).
   */
  run(sql: string, params?: any[]): Promise<BetterSqlite3.RunResult>;

  /**
   * Execute one or more SQL statements with no result set (DDL / batch).
   * Unlike prepare()/run(), this accepts multiple statements in a single
   * string — the canonical path for on-demand schema creation.
   */
  exec(sql: string): void;

  /**
   * Execute a synchronous callback within a transaction boundary.
   * Commits on success, rolls back on any thrown error.
   */
  withTransaction<T>(callback: () => T): T;

  /**
   * Begin a transaction (or create a savepoint for nested calls).
   */
  beginTransaction(): void;

  /**
   * Commit the current transaction (or release the savepoint).
   */
  commit(): void;

  /**
   * Alias for commit() — satisfies legacy DatabaseService callers.
   */
  commitTransaction(): void;

  /**
   * Roll back the current transaction (or roll back to the savepoint).
   */
  rollback(): void;

  /**
   * Alias for rollback() — satisfies legacy DatabaseService callers.
   */
  rollbackTransaction(): void;

  /**
   * Current nesting depth (0 = no transaction). Optional: implemented by
   * MainDatabaseService; the approval's best-effort steps (DW-336) use it to
   * check the savepoint stack did not move under them before closing theirs.
   */
  getTransactionDepth?(): number;

  /**
   * Returns true when the database connection is open.
   */
  isConnected(): boolean;

  /**
   * Open the database, run pending migrations, and apply pragmas.
   * Called once at startup; safe to call multiple times (idempotent).
   */
  initialize(): Promise<void>;
}
