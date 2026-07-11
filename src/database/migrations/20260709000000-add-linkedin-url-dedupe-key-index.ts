// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add LinkedIn URL Dedupe Key Index (Story 50.2)
 *
 * Creates a partial index on `dedupe_keys.linkedin_url_key` for Contact
 * entities, mirroring `idx_entities_dedupe_primary_key`, so exact-match
 * lookup on the LinkedIn URL identity key is O(1).
 *
 * @see 20251219000000-add-dedupe-key-index.ts (pattern mirrored here)
 * @see FR-AR2 — linkedin_url as the primary identity key
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating LinkedIn URL dedupe key index...');

  // Only indexes current Contact entities with a non-null URL key to minimize
  // size. `is_current = 1` mirrors the literal in the DedupeKeyService lookup
  // (queryByScalarKey), so the partial index stays usable for that query.
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_dedupe_linkedin_url_key
    ON entities((json_extract(properties, '$.dedupe_keys.linkedin_url_key')))
    WHERE type = 'Contact' AND is_current = 1 AND json_extract(properties, '$.dedupe_keys.linkedin_url_key') IS NOT NULL;
  `);

  console.log('✓ idx_entities_dedupe_linkedin_url_key index created');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping LinkedIn URL dedupe key index...');

  db.exec(`
    DROP INDEX IF EXISTS idx_entities_dedupe_linkedin_url_key;
  `);

  console.log('LinkedIn URL dedupe key index dropped');
}
