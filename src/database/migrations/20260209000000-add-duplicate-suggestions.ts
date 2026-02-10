/**
 * Migration: Add duplicate_suggestions table
 *
 * Story 4.1: AI-Powered Duplicate Detection
 * Creates the duplicate_suggestions table for storing potential duplicate contacts
 */

import type { DatabaseService } from '../../types/services';

export async function up(db: DatabaseService): Promise<void> {
  await db.run(`
    CREATE TABLE IF NOT EXISTS duplicate_suggestions (
      id TEXT PRIMARY KEY,
      contact1_id TEXT NOT NULL,
      contact2_id TEXT NOT NULL,
      confidence REAL NOT NULL CHECK(confidence >= 0.0 AND confidence <= 1.0),
      match_reasons TEXT NOT NULL, -- JSON array of MatchReason objects
      status TEXT NOT NULL CHECK(status IN ('pending', 'confirmed', 'dismissed')) DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT,
      reviewed_by TEXT,

      -- Foreign key constraints
      FOREIGN KEY (contact1_id) REFERENCES entities(id) ON DELETE CASCADE,
      FOREIGN KEY (contact2_id) REFERENCES entities(id) ON DELETE CASCADE,

      -- Ensure contact1_id < contact2_id to avoid duplicate pairs
      CHECK(contact1_id < contact2_id)
    )
  `);

  // Create indexes for performance
  await db.run(`
    CREATE INDEX IF NOT EXISTS idx_duplicate_suggestions_contact1_id
    ON duplicate_suggestions(contact1_id)
  `);

  await db.run(`
    CREATE INDEX IF NOT EXISTS idx_duplicate_suggestions_contact2_id
    ON duplicate_suggestions(contact2_id)
  `);

  await db.run(`
    CREATE INDEX IF NOT EXISTS idx_duplicate_suggestions_status
    ON duplicate_suggestions(status)
  `);

  await db.run(`
    CREATE INDEX IF NOT EXISTS idx_duplicate_suggestions_confidence
    ON duplicate_suggestions(confidence DESC)
  `);

  // Unique constraint to prevent duplicate suggestions for the same pair
  await db.run(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_duplicate_suggestions_pair
    ON duplicate_suggestions(contact1_id, contact2_id)
  `);
}

export async function down(db: DatabaseService): Promise<void> {
  await db.run('DROP INDEX IF EXISTS idx_duplicate_suggestions_pair');
  await db.run('DROP INDEX IF EXISTS idx_duplicate_suggestions_confidence');
  await db.run('DROP INDEX IF EXISTS idx_duplicate_suggestions_status');
  await db.run('DROP INDEX IF EXISTS idx_duplicate_suggestions_contact2_id');
  await db.run('DROP INDEX IF EXISTS idx_duplicate_suggestions_contact1_id');
  await db.run('DROP TABLE IF EXISTS duplicate_suggestions');
}
