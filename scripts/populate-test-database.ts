#!/usr/bin/env ts-node
/**
 * Populate Test Database with Deduplication Edge Cases
 *
 * This script creates a test database and populates it with comprehensive
 * edge case data for testing deduplication logic.
 *
 * Usage:
 *   npm run populate-test-db
 *   OR
 *   npx ts-node scripts/populate-test-database.ts
 *
 * Options:
 *   --path <path>  Custom database path (default: ./test-database.sqlite)
 *   --verbose      Show detailed output
 *
 * @module scripts/populate-test-database
 */

import * as Database from 'better-sqlite3';
import { join } from 'node:path';
import { existsSync, unlinkSync } from 'node:fs';

// Import test helpers
import {
  populateDedupTestData,
  printDedupTestDataStats,
  getDedupTestDataStats,
} from '../tests/helpers/populate-dedup-test-data';

/**
 * Parse command line arguments
 */
function parseArgs(): { path: string; verbose: boolean } {
  const args = process.argv.slice(2);
  let path = join(process.cwd(), 'test-database.sqlite');
  let verbose = false;

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--path' && args[i + 1]) {
      path = args[i + 1];
      i++;
    } else if (args[i] === '--verbose') {
      verbose = true;
    }
  }

  return { path, verbose };
}

/**
 * Initialize database schema
 */
function initializeSchema(db: Database.Database): void {
  // Create entities table
  db.exec(`
    CREATE TABLE IF NOT EXISTS entities (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      properties TEXT NOT NULL DEFAULT '{}',
      metadata TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Create relations table
  db.exec(`
    CREATE TABLE IF NOT EXISTS relations (
      id TEXT PRIMARY KEY,
      source_entity_id TEXT NOT NULL,
      target_entity_id TEXT NOT NULL,
      relation_type TEXT NOT NULL,
      properties TEXT DEFAULT '{}',
      metadata TEXT DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (source_entity_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (target_entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  // Create observations table
  db.exec(`
    CREATE TABLE IF NOT EXISTS observations (
      id TEXT PRIMARY KEY,
      entity_id TEXT NOT NULL,
      observation_type TEXT NOT NULL,
      observed_value TEXT NOT NULL,
      observed_at TEXT NOT NULL DEFAULT (datetime('now')),
      source TEXT DEFAULT 'manual',
      confidence REAL DEFAULT 1.0,
      metadata TEXT DEFAULT '{}',
      FOREIGN KEY (entity_id) REFERENCES entities(id) ON DELETE CASCADE
    );
  `);

  // Create indexes
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(entity_type);
    CREATE INDEX IF NOT EXISTS idx_entities_created ON entities(created_at);
    CREATE INDEX IF NOT EXISTS idx_relations_source ON relations(source_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_target ON relations(target_entity_id);
    CREATE INDEX IF NOT EXISTS idx_relations_type ON relations(relation_type);
    CREATE INDEX IF NOT EXISTS idx_observations_entity ON observations(entity_id);
    CREATE INDEX IF NOT EXISTS idx_observations_type ON observations(observation_type);
  `);

  // Enable optimizations
  db.pragma('journal_mode = WAL');
  db.pragma('synchronous = NORMAL');
  db.pragma('temp_store = MEMORY');
  db.pragma('mmap_size = 30000000000');
  db.pragma('page_size = 4096');
  db.pragma('cache_size = -16000');
}

/**
 * Main execution
 */
async function main(): Promise<void> {
  const { path, verbose } = parseArgs();

  console.log('===========================================');
  console.log('Populate Test Database for Deduplication');
  console.log('===========================================\n');

  console.log(`Database path: ${path}`);
  console.log(`Verbose mode: ${verbose ? 'ON' : 'OFF'}\n`);

  // Remove existing database
  if (existsSync(path)) {
    console.log('Removing existing database...');
    unlinkSync(path);
  }

  // Create new database
  console.log('Creating new database...');
  const db = new Database(path, {
    verbose: verbose ? console.log : undefined,
  });

  // Initialize schema
  console.log('Initializing schema...');
  initializeSchema(db);

  // Populate with test data
  console.log('Populating deduplication edge cases...\n');
  const data = await populateDedupTestData(db);

  // Print statistics
  printDedupTestDataStats(data);

  // Show database statistics
  const entityCount = db.prepare(`SELECT COUNT(*) as count FROM entities`).get() as { count: number };
  const relationCount = db.prepare(`SELECT COUNT(*) as count FROM relations`).get() as { count: number };
  const obsCount = db.prepare(`SELECT COUNT(*) as count FROM observations`).get() as { count: number };

  console.log('\n=== Database Statistics ===');
  console.log(`Total Entities: ${entityCount.count}`);
  console.log(`Total Relations: ${relationCount.count}`);
  console.log(`Total Observations: ${obsCount.count}`);
  console.log('===========================\n');

  // Sample queries
  console.log('=== Sample Query Results ===');

  // Same email
  const sameEmail = db
    .prepare(
      `SELECT COUNT(*) as count FROM entities
       WHERE entity_type = 'Contact'
       AND json_extract(properties, '$.email') = ?`
    )
    .get('john.smith@example.com') as { count: number };
  console.log(`Contacts with same email (john.smith@example.com): ${sameEmail.count}`);

  // Same name
  const sameName = db
    .prepare(
      `SELECT COUNT(*) as count FROM entities
       WHERE entity_type = 'Contact'
       AND json_extract(properties, '$.first_name') = 'Sarah'
       AND json_extract(properties, '$.last_name') = 'Johnson'`
    )
    .get() as { count: number };
  console.log(`Contacts with same name (Sarah Johnson): ${sameName.count}`);

  // Case variations
  const caseVariations = db
    .prepare(
      `SELECT COUNT(*) as count FROM entities
       WHERE entity_type = 'Contact'
       AND LOWER(json_extract(properties, '$.first_name')) = 'jennifer'
       AND LOWER(json_extract(properties, '$.last_name')) = 'anderson'`
    )
    .get() as { count: number };
  console.log(`Contacts with case variations (Jennifer Anderson): ${caseVariations.count}`);

  console.log('============================\n');

  // Close database
  db.close();

  console.log('✅ Test database populated successfully!');
  console.log(`Database location: ${path}\n`);

  console.log('Next steps:');
  console.log('1. Run deduplication tests: npm test -- tests/integration/deduplication');
  console.log('2. Inspect database: sqlite3 test-database.sqlite');
  console.log('3. Run specific edge case tests\n');
}

// Run if called directly
if (require.main === module) {
  main().catch((error) => {
    console.error('❌ Error:', error.message);
    process.exit(1);
  });
}

export { main };
