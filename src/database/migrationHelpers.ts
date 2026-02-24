// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration Helpers
 *
 * Reusable utilities for database migrations that encapsulate
 * error-prone patterns like table recreation (required for adding
 * CHECK constraints in SQLite).
 */
import type BetterSqlite3 from 'better-sqlite3';

type Database = BetterSqlite3.Database;

/**
 * Maps new column names to SQL expressions for data migration.
 *
 * - If a column exists in both old and new schemas with the same name,
 *   it does NOT need an entry (it's copied automatically).
 * - Use this to rename columns, apply transformations, or set defaults
 *   for columns that don't exist in the source table.
 *
 * @example
 * // Rename "payload" → "suggested_data", default entity_id to NULL
 * const mapping: ColumnMapping = {
 *   suggested_data: 'payload',
 *   entity_id: 'NULL',
 *   reason: 'NULL',
 * };
 */
export type ColumnMapping = Record<string, string>;

/** Only allow valid SQL identifiers to prevent injection */
const SAFE_IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_]*$/;

/**
 * Get column names for a table via PRAGMA table_info.
 */
export function getColumns(db: Database, table: string): string[] {
  if (!SAFE_IDENTIFIER.test(table)) {
    throw new Error(`Invalid table name: ${table}`);
  }
  const rows = db.pragma(`table_info("${table}")`) as Array<{ name: string }>;
  return rows.map((r) => r.name);
}

/**
 * Safely recreate a table with a new schema, preserving data.
 *
 * This encapsulates the SQLite pattern of:
 *   1. DROP orphaned _new table (from prior failed runs)
 *   2. CREATE TABLE tableName_new (newSchema)
 *   3. INSERT INTO tableName_new SELECT ... FROM tableName
 *   4. DROP TABLE tableName
 *   5. ALTER TABLE tableName_new RENAME TO tableName
 *
 * @param db - The database instance
 * @param tableName - The table to recreate
 * @param newSchema - The full CREATE TABLE body (columns + constraints),
 *                    WITHOUT the "CREATE TABLE name" prefix.
 *                    Example: `"id TEXT PRIMARY KEY, name TEXT NOT NULL"`
 * @param columnMapping - Optional mapping from new column names to source
 *                        SQL expressions. Columns not in the mapping are
 *                        copied directly if they exist in both schemas.
 *                        Columns in the new schema but NOT in the old schema
 *                        and NOT in the mapping are omitted (they get defaults).
 */
export function safeTableRecreate(
  db: Database,
  tableName: string,
  newSchema: string,
  columnMapping: ColumnMapping = {}
): void {
  if (!SAFE_IDENTIFIER.test(tableName)) {
    throw new Error(`Invalid table name: ${tableName}`);
  }
  const tempName = `${tableName}_new`;

  // 1. Clean up orphaned temp table from prior failed runs
  db.exec(`DROP TABLE IF EXISTS "${tempName}";`);

  // 2. Create the new table
  db.exec(`CREATE TABLE "${tempName}" (${newSchema});`);

  // 3. Detect source columns and build INSERT...SELECT
  const sourceColumns = getColumns(db, tableName);
  const targetColumns = getColumns(db, tempName);

  // Build column lists: for each target column, determine the source expression
  const insertColumns: string[] = [];
  const selectExpressions: string[] = [];

  for (const col of targetColumns) {
    if (col in columnMapping) {
      // Explicit mapping provided
      insertColumns.push(`"${col}"`);
      selectExpressions.push(columnMapping[col]);
    } else if (sourceColumns.includes(col)) {
      // Column exists in both schemas — copy directly
      insertColumns.push(`"${col}"`);
      selectExpressions.push(`"${col}"`);
    }
    // else: column only in new schema, no mapping → skip (uses DEFAULT)
  }

  if (insertColumns.length > 0) {
    db.exec(`
      INSERT OR IGNORE INTO "${tempName}" (${insertColumns.join(', ')})
      SELECT ${selectExpressions.join(', ')}
      FROM "${tableName}";
    `);
  }

  // 4. Drop old table and rename
  db.exec(`DROP TABLE IF EXISTS "${tableName}";`);
  db.exec(`ALTER TABLE "${tempName}" RENAME TO "${tableName}";`);
}
