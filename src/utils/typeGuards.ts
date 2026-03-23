// SPDX-License-Identifier: EUPL-1.2
/**
 * Type Guard Utilities
 *
 * Type-safe runtime type checking utilities to replace 'as any' assertions
 * throughout the codebase.
 */

import type { DatabaseService } from '../types/services';
import type BetterSqlite3 from 'better-sqlite3';

/**
 * Type guard to check if a value is a valid DatabaseService
 *
 * @param value - Value to check
 * @returns True if value is a DatabaseService
 *
 * @example
 * if (isDatabaseService(service)) {
 *   // TypeScript now knows service is DatabaseService
 *   const stmt = service.db.prepare('SELECT 1');
 * }
 */
export function isDatabaseService(value: unknown): value is DatabaseService {
  if (!value || typeof value !== 'object') return false;

  const v = value as any;

  return (
    typeof v.initialize === 'function' &&
    typeof v.close === 'function' &&
    typeof v.isConnected === 'function' &&
    v.db &&
    typeof v.db === 'object'
  );
}

/**
 * Type guard to check if a value is a BetterSqlite3.Database
 *
 * @param value - Value to check
 * @returns True if value is a BetterSqlite3 Database
 *
 * @example
 * if (isSqliteDatabase(db)) {
 *   // TypeScript now knows db is BetterSqlite3.Database
 *   const stmt = db.prepare('SELECT 1');
 * }
 */
export function isSqliteDatabase(
  value: unknown
): value is BetterSqlite3.Database {
  if (!value || typeof value !== 'object') return false;

  const v = value as any;

  return (
    typeof v.prepare === 'function' &&
    typeof v.close === 'function' &&
    typeof v.pragma === 'function' &&
    typeof v.exec === 'function'
  );
}

/**
 * Type guard to check if a value is a BetterSqlite3.Statement
 *
 * @param value - Value to check
 * @returns True if value is a Statement
 */
export function isSqliteStatement(
  value: unknown
): value is BetterSqlite3.Statement {
  if (!value || typeof value !== 'object') return false;

  const v = value as any;

  return (
    typeof v.run === 'function' &&
    typeof v.get === 'function' &&
    typeof v.all === 'function'
  );
}

/**
 * Assert that a value is a DatabaseService, throwing if it's not
 *
 * @param value - Value to check
 * @param message - Optional error message
 * @throws Error if value is not a DatabaseService
 */
export function assertDatabaseService(
  value: unknown,
  message = 'Expected DatabaseService'
): asserts value is DatabaseService {
  if (!isDatabaseService(value)) {
    throw new Error(message);
  }
}

/**
 * Assert that a value is a SQLite Database, throwing if it's not
 *
 * @param value - Value to check
 * @param message - Optional error message
 * @throws Error if value is not a SQLite Database
 */
export function assertSqliteDatabase(
  value: unknown,
  message = 'Expected BetterSqlite3.Database'
): asserts value is BetterSqlite3.Database {
  if (!isSqliteDatabase(value)) {
    throw new Error(message);
  }
}
