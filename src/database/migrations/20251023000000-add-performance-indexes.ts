// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * Add performance indexes for Knowledge Graph queries
 * These indexes dramatically improve query performance for contact/company data retrieval
 */

export const up = (db: Database.Database): void => {
  console.log('Adding performance indexes for Knowledge Graph queries...');

  // 1. Composite index for relation lookups (MOST CRITICAL)
  // Speeds up finding all relations from an entity by 10-100x
  console.log('  - Creating idx_relations_from_type');
  db.prepare(
    `
    CREATE INDEX IF NOT EXISTS idx_relations_from_type
    ON relations(from_entity_id, relation_type)
    WHERE deleted_at IS NULL
  `
  ).run();

  // 2. Composite index for entity type queries
  // Speeds up "get all active contacts ordered by creation date"
  console.log('  - Creating idx_entities_type_current_created');
  db.prepare(
    `
    CREATE INDEX IF NOT EXISTS idx_entities_type_current_created
    ON entities(type, is_current, created_at DESC)
    WHERE is_current = 1 AND deleted_at IS NULL
  `
  ).run();

  // 3. JSON extraction index for email lookups
  // Enables fast email-based contact searches
  console.log('  - Creating idx_entities_email_address');
  db.prepare(
    `
    CREATE INDEX IF NOT EXISTS idx_entities_email_address
    ON entities(json_extract(properties, '$.address'))
    WHERE type = 'Email' AND is_current = 1
  `
  ).run();

  // 4. JSON extraction index for phone lookups
  // Enables fast phone-based contact searches
  console.log('  - Creating idx_entities_phone_number');
  db.prepare(
    `
    CREATE INDEX IF NOT EXISTS idx_entities_phone_number
    ON entities(json_extract(properties, '$.number'))
    WHERE type = 'Phone' AND is_current = 1
  `
  ).run();

  // 5. Covering index for relationship queries
  // Allows SQLite to satisfy queries from index without table lookups
  console.log('  - Creating idx_relations_covering');
  db.prepare(
    `
    CREATE INDEX IF NOT EXISTS idx_relations_covering
    ON relations(from_entity_id, relation_type, to_entity_id, properties)
    WHERE deleted_at IS NULL
  `
  ).run();

  // Update query planner statistics
  console.log('  - Running ANALYZE to update query planner statistics');
  db.prepare('ANALYZE').run();

  console.log('✓ Performance indexes created successfully');
};

export const down = (db: Database.Database): void => {
  console.log('Rolling back performance indexes...');

  const indexes = [
    'idx_relations_from_type',
    'idx_entities_type_current_created',
    'idx_entities_email_address',
    'idx_entities_phone_number',
    'idx_relations_covering',
  ];

  for (const indexName of indexes) {
    console.log(`  - Dropping ${indexName}`);
    db.prepare(`DROP INDEX IF EXISTS ${indexName}`).run();
  }

  console.log('✓ Performance indexes rolled back');
};
