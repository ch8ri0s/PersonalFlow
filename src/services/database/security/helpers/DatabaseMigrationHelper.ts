// SPDX-License-Identifier: EUPL-1.2
/**
 * DatabaseMigrationHelper - Migration operations for DatabaseEncryptionService
 * Extracted to reduce DatabaseEncryptionService complexity
 */

import { SecurityValidator } from '../../../../utils/securityValidation';
import { logger } from '../../../../utils/logger';

/**
 * Get non-generated column names for a table.
 * Generated columns (GENERATED ALWAYS AS) cannot be inserted into.
 * pragma_table_xinfo 'hidden' field: 0=normal, 1=hidden, 2=generated stored, 3=generated virtual
 */
function getInsertableColumns(db: any, tableName: string): string[] {
  SecurityValidator.validateTableName(tableName);
  // pragma_table_xinfo() takes a string literal argument, not a quoted identifier.
  // Use a bound parameter via a CTE to safely pass the table name.
  const columns = db
    .prepare(`SELECT name, hidden FROM pragma_table_xinfo(?)`)
    .all(tableName) as Array<{ name: string; hidden: number }>;

  if (columns.length === 0) {
    throw new Error(
      `No columns found for table "${tableName}" - pragma_table_xinfo returned empty`
    );
  }

  return columns
    .filter((col) => col.hidden === 0 || col.hidden === 1)
    .map((col) => {
      SecurityValidator.validateColumnName(col.name);
      return col.name;
    });
}

/**
 * Copy tables from source to target database
 */
export function copyTables(
  sourceDb: any,
  targetDb: any,
  tables: Array<{ name: string }>,
  progressCallback?: (percent: number, message: string) => void
): void {
  const totalTables = tables.length;
  let processedTables = 0;

  for (const { name: tableName } of tables) {
    progressCallback?.(
      30 + (processedTables / totalTables) * 60,
      `Copying table: ${tableName}`
    );

    // Get table schema
    const createStmt = sourceDb
      .prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name=?`)
      .get(tableName) as { sql: string } | undefined;

    if (createStmt?.sql) {
      // Create table in target
      targetDb.exec(createStmt.sql);

      // Get insertable columns (exclude generated columns)
      // Column names are validated inside getInsertableColumns
      const columns = getInsertableColumns(sourceDb, tableName);

      // Copy data using only insertable columns
      // tableName and columns are validated above
      const quotedTable = SecurityValidator.quoteIdentifier(tableName);
      const quotedColumns = columns.map((c) =>
        SecurityValidator.quoteIdentifier(c)
      );
      const rows = sourceDb
        .prepare(`SELECT ${quotedColumns.join(',')} FROM ${quotedTable}`)
        .all();
      if (rows.length > 0) {
        copyTableData(targetDb, quotedTable, rows, columns, quotedColumns);
      }
    }

    processedTables++;
  }
}

/**
 * Copy data into a table
 */
function copyTableData(
  targetDb: any,
  quotedTable: string,
  rows: any[],
  columns: string[],
  quotedColumns: string[]
): void {
  const placeholders = columns.map(() => '?').join(',');
  const insertStmt = targetDb.prepare(
    `INSERT INTO ${quotedTable} (${quotedColumns.join(',')}) VALUES (${placeholders})`
  );

  const insertMany = targetDb.transaction((rows: any[]) => {
    for (const row of rows) {
      insertStmt.run(...columns.map((col) => row[col]));
    }
  });

  insertMany(rows);
}

/**
 * Copy indexes from source to target database
 */
export function copyIndexes(sourceDb: any, targetDb: any): void {
  const indexes = sourceDb
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL"
    )
    .all() as Array<{ name: string; sql: string }>;

  for (const { name, sql } of indexes) {
    try {
      targetDb.exec(sql);
    } catch (err: any) {
      // Skip indexes whose referenced table no longer exists (orphaned schema objects)
      logger.warn(`Skipping index "${name}" during export: ${err.message}`);
    }
  }
}

/**
 * Copy triggers from source to target database
 */
export function copyTriggers(sourceDb: any, targetDb: any): void {
  const triggers = sourceDb
    .prepare("SELECT name, sql FROM sqlite_master WHERE type='trigger'")
    .all() as Array<{ name: string; sql: string }>;

  for (const { name, sql } of triggers) {
    if (!sql) continue;
    try {
      targetDb.exec(sql);
    } catch (err: any) {
      // Skip triggers whose referenced table no longer exists (orphaned schema objects)
      logger.warn(`Skipping trigger "${name}" during export: ${err.message}`);
    }
  }
}

/**
 * Verify database integrity
 */
export function verifyDatabaseIntegrity(db: any): void {
  const integrityCheck = db.pragma('integrity_check');
  if (integrityCheck[0]?.integrity_check !== 'ok') {
    throw new Error('Integrity check failed on encrypted database');
  }
}

/**
 * Get all regular (non-virtual, non-shadow) tables from database
 */
export function getAllTables(db: any): Array<{ name: string }> {
  // Get virtual table names so we can exclude their shadow tables
  const virtualTables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND sql LIKE 'CREATE VIRTUAL TABLE%'"
    )
    .all() as Array<{ name: string }>;
  const vtNames = new Set(virtualTables.map((v) => v.name));

  // Get all non-system tables
  const allTables = db
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    )
    .all() as Array<{ name: string; sql: string }>;

  // Filter out virtual tables and their shadow tables (e.g., entities_fts_data, entities_fts_idx)
  return allTables.filter((t) => {
    if (vtNames.has(t.name)) return false;
    // Shadow tables are prefixed with the virtual table name + underscore
    for (const vtName of vtNames) {
      if (t.name.startsWith(`${vtName}_`)) return false;
    }
    return true;
  });
}

/**
 * Copy virtual tables (FTS, rtree, etc.) from source to target database.
 * Only recreates the schema - data is populated via triggers.
 */
export function copyVirtualTables(sourceDb: any, targetDb: any): void {
  const virtualTables = sourceDb
    .prepare(
      "SELECT sql FROM sqlite_master WHERE type='table' AND sql LIKE 'CREATE VIRTUAL TABLE%'"
    )
    .all() as Array<{ sql: string }>;

  for (const { sql } of virtualTables) {
    if (sql) targetDb.exec(sql);
  }
}
