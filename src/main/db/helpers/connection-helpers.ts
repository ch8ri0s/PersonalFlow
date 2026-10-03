// SPDX-License-Identifier: EUPL-1.2
/**
 * MainDatabaseService helpers for opening the SQLite connection.
 *
 * `readOnly` is the AD-2 case: an MCP process that did not get
 * `{dbPath}.writer.lock` opens the file read-only for its whole life.
 */

import type BetterSqlite3 from 'better-sqlite3';
import { getDatabaseConstructor } from '../../../database/sqliteLoader';

export function openDatabaseConnection(
  dbPath: string,
  readOnly: boolean
): BetterSqlite3.Database {
  const DatabaseConstructor = getDatabaseConstructor();
  if (readOnly) {
    // The writer owns creating the file; a read-only open must not.
    return new DatabaseConstructor(dbPath, {
      readonly: true,
      fileMustExist: true,
    });
  }
  return new DatabaseConstructor(dbPath);
}

/**
 * Apply standard SQLite pragmas for performance and safety.
 *
 * journal_mode can rewrite the header and optimize can write sqlite_stat1 —
 * both fail on a read-only connection, and both are the writer's call anyway.
 * The rest are per-connection settings.
 */
export function applyStandardPragmas(
  db: BetterSqlite3.Database,
  readOnly: boolean
): void {
  if (!readOnly) {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('foreign_keys = ON');

  // Performance optimizations (2025-11-08)
  db.pragma('cache_size = -64000'); // 64MB cache
  db.pragma('temp_store = MEMORY'); // Memory temp tables
  db.pragma('mmap_size = 30000000000'); // Memory-mapped I/O
  db.pragma('synchronous = NORMAL'); // Balance safety/performance
  if (!readOnly) {
    db.pragma('optimize'); // Update query planner statistics
  }
}
