// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Migration to add missing columns to existing tables
 * This migration ensures the schema matches the expected structure before other migrations run
 */

export const up = (db: Database.Database): void => {
  console.log('Updating schema to add missing columns...');

  // Check and add deleted_at to relations table if missing
  const relationsInfo = db.prepare("PRAGMA table_info('relations')").all();
  const relationsHasDeletedAt = relationsInfo.some(
    (col: any) => col.name === 'deleted_at'
  );

  if (!relationsHasDeletedAt) {
    console.log('  - Adding deleted_at column to relations table');
    db.prepare(
      `
      ALTER TABLE relations
      ADD COLUMN deleted_at DATETIME
    `
    ).run();
  } else {
    console.log('  - relations.deleted_at already exists');
  }

  // Check and add other missing columns to relations table
  const relationsHasUpdatedAt = relationsInfo.some(
    (col: any) => col.name === 'updated_at'
  );
  if (!relationsHasUpdatedAt) {
    console.log('  - Adding updated_at column to relations table');
    db.prepare(
      `
      ALTER TABLE relations
      ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    `
    ).run();
  } else {
    console.log('  - relations.updated_at already exists');
  }

  const relationsHasCreatedBy = relationsInfo.some(
    (col: any) => col.name === 'created_by'
  );
  if (!relationsHasCreatedBy) {
    console.log('  - Adding created_by column to relations table');
    db.prepare(
      `
      ALTER TABLE relations
      ADD COLUMN created_by TEXT
    `
    ).run();
  } else {
    console.log('  - relations.created_by already exists');
  }

  const relationsHasUpdatedBy = relationsInfo.some(
    (col: any) => col.name === 'updated_by'
  );
  if (!relationsHasUpdatedBy) {
    console.log('  - Adding updated_by column to relations table');
    db.prepare(
      `
      ALTER TABLE relations
      ADD COLUMN updated_by TEXT
    `
    ).run();
  } else {
    console.log('  - relations.updated_by already exists');
  }

  const relationsHasSource = relationsInfo.some(
    (col: any) => col.name === 'source'
  );
  if (!relationsHasSource) {
    console.log('  - Adding source column to relations table');
    db.prepare(
      `
      ALTER TABLE relations
      ADD COLUMN source TEXT
    `
    ).run();
  } else {
    console.log('  - relations.source already exists');
  }

  // Check and fix properties column type if needed (should be JSON, not TEXT)
  const relationsPropertiesCol = relationsInfo.find(
    (col: any) => col.name === 'properties'
  ) as { name: string; type: string } | undefined;
  if (relationsPropertiesCol && relationsPropertiesCol.type === 'TEXT') {
    console.log(
      '  - Note: relations.properties is TEXT (should be JSON in new schema)'
    );
    console.log('    This is acceptable for SQLite and will not be changed');
  }

  // Check entities table
  const entitiesInfo = db.prepare("PRAGMA table_info('entities')").all();
  const entitiesHasDeletedAt = entitiesInfo.some(
    (col: any) => col.name === 'deleted_at'
  );

  if (!entitiesHasDeletedAt) {
    console.log('  - Adding deleted_at column to entities table');
    db.prepare(
      `
      ALTER TABLE entities
      ADD COLUMN deleted_at DATETIME
    `
    ).run();
  } else {
    console.log('  - entities.deleted_at already exists');
  }

  console.log(
    '✓ Migration 20251022000000-update-schema-add-deleted-columns completed'
  );
};

export const down = (db: Database.Database): void => {
  console.log('Rolling back schema updates...');
  console.log('  - Note: SQLite does not support DROP COLUMN easily');
  console.log('  - Columns will remain but can be ignored');
  console.log(
    '✓ Migration 20251022000000-update-schema-add-deleted-columns rolled back (no-op)'
  );
};
