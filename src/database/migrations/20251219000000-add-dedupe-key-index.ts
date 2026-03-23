// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add Dedupe Key Index
 *
 * Creates an index on the dedupe_keys.primary_key property within
 * the entities table for O(1) exact-match duplicate detection.
 *
 * @see specs/008-golden-record-hash/data-model.md
 * @see FR-007: System MUST provide O(1) lookup capability
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating dedupe key index for hash-based deduplication...');

  // Create index on primary dedupe key for O(1) exact-match lookup
  // Only indexes Contact entities to minimize index size
  // Uses json_extract to access the nested property
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_dedupe_primary_key
    ON entities((json_extract(properties, '$.dedupe_keys.primary_key')))
    WHERE type = 'Contact' AND json_extract(properties, '$.dedupe_keys.primary_key') IS NOT NULL;
  `);

  console.log('✓ idx_entities_dedupe_primary_key index created');
  console.log('Dedupe key index migration completed successfully');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping dedupe key index...');

  db.exec(`
    DROP INDEX IF EXISTS idx_entities_dedupe_primary_key;
  `);

  console.log('Dedupe key index dropped');
}
