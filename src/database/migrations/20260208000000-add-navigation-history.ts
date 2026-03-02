// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add navigation history table
 * Story 3.8: Recent and Frequent Navigation
 *
 * Creates a dedicated table for tracking entity visits
 * to support quick access to recent and frequent entities.
 */
import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  console.log('Creating navigation_history table...');

  db.exec(`
    CREATE TABLE IF NOT EXISTS navigation_history (
      entity_id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_name TEXT,
      last_visited TEXT NOT NULL,
      visit_count INTEGER DEFAULT 1,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    -- Index for recent entities query (sorted by last_visited)
    CREATE INDEX IF NOT EXISTS idx_navigation_last_visited
      ON navigation_history(last_visited DESC);

    -- Index for frequent entities query (sorted by visit_count)
    CREATE INDEX IF NOT EXISTS idx_navigation_visit_count
      ON navigation_history(visit_count DESC);

    -- Index for entity type filtering
    CREATE INDEX IF NOT EXISTS idx_navigation_entity_type
      ON navigation_history(entity_type);

    -- Composite index for filtered recent/frequent queries
    CREATE INDEX IF NOT EXISTS idx_navigation_type_recent
      ON navigation_history(entity_type, last_visited DESC);

    CREATE INDEX IF NOT EXISTS idx_navigation_type_frequent
      ON navigation_history(entity_type, visit_count DESC);
  `);

  console.log('✓ navigation_history table created');
  console.log('✓ Indexes for recent and frequent queries created');
}

export async function down(db: Database.Database): Promise<void> {
  console.log('Dropping navigation_history table...');

  db.exec(`
    DROP TABLE IF EXISTS navigation_history;
  `);

  console.log('✓ navigation_history table dropped');
}
