/**
 * DatabaseMigrationHelper - Migration operations for DatabaseEncryptionService
 * Extracted to reduce DatabaseEncryptionService complexity
 */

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

      // Copy data
      const rows = sourceDb.prepare(`SELECT * FROM ${tableName}`).all();
      if (rows.length > 0) {
        copyTableData(targetDb, tableName, rows);
      }
    }

    processedTables++;
  }
}

/**
 * Copy data into a table
 */
function copyTableData(targetDb: any, tableName: string, rows: any[]): void {
  const columns = Object.keys(rows[0]);
  const placeholders = columns.map(() => '?').join(',');
  const insertStmt = targetDb.prepare(
    `INSERT INTO ${tableName} (${columns.join(',')}) VALUES (${placeholders})`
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
      "SELECT sql FROM sqlite_master WHERE type='index' AND sql IS NOT NULL"
    )
    .all() as Array<{ sql: string }>;

  for (const { sql } of indexes) {
    targetDb.exec(sql);
  }
}

/**
 * Copy triggers from source to target database
 */
export function copyTriggers(sourceDb: any, targetDb: any): void {
  const triggers = sourceDb
    .prepare("SELECT sql FROM sqlite_master WHERE type='trigger'")
    .all() as Array<{ sql: string }>;

  for (const { sql } of triggers) {
    if (sql) targetDb.exec(sql);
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
 * Get all tables from database
 */
export function getAllTables(db: any): Array<{ name: string }> {
  return db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    )
    .all() as Array<{ name: string }>;
}
