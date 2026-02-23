// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log(
    'Adding missing is_current column to entities and relations tables...'
  );

  // Check if entities table has is_current column
  const entitiesColumns = db
    .prepare('PRAGMA table_info(entities)')
    .all() as Array<{ name: string }>;
  const hasIsCurrentInEntities = entitiesColumns.some(
    (col) => col.name === 'is_current'
  );

  if (!hasIsCurrentInEntities) {
    console.log('Adding is_current column to entities table');
    db.exec(`
      ALTER TABLE entities ADD COLUMN is_current INTEGER DEFAULT 1;
    `);
  }

  // Check if relations table has is_current column
  const relationsColumns = db
    .prepare('PRAGMA table_info(relations)')
    .all() as Array<{ name: string }>;
  const hasIsCurrentInRelations = relationsColumns.some(
    (col) => col.name === 'is_current'
  );

  if (!hasIsCurrentInRelations) {
    console.log('Adding is_current column to relations table');
    db.exec(`
      ALTER TABLE relations ADD COLUMN is_current INTEGER DEFAULT 1;
    `);
  }

  // Check if relations table has valid_from and valid_to columns
  const hasValidFrom = relationsColumns.some(
    (col) => col.name === 'valid_from'
  );
  const hasValidTo = relationsColumns.some((col) => col.name === 'valid_to');

  if (!hasValidFrom) {
    console.log('Adding valid_from column to relations table');
    db.exec(`
      ALTER TABLE relations ADD COLUMN valid_from DATETIME;
    `);
  }

  if (!hasValidTo) {
    console.log('Adding valid_to column to relations table');
    db.exec(`
      ALTER TABLE relations ADD COLUMN valid_to DATETIME;
    `);
  }

  console.log('Migration complete: Added missing columns');
}

export async function down(db: Database.Database): Promise<void> {
  console.log(
    'Note: SQLite does not support DROP COLUMN. Manual migration required to revert.'
  );
  // SQLite doesn't support DROP COLUMN easily
  // Would need to recreate tables to truly revert
}
