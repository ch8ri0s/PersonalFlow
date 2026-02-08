/**
 * Migration: Add Suggestion Archival Support
 *
 * Extends ai_suggestions table to support automatic archival of stale suggestions.
 * This addresses the adversarial finding that suggestions inbox could grow indefinitely.
 *
 * @implements P1 fix for adversarial finding #12 - Suggestion expiration
 */

import type { Database } from 'better-sqlite3';

export const up = (db: Database): void => {
  db.exec(`
    -- Drop and recreate the CHECK constraint to include 'archived' status
    -- SQLite doesn't support ALTER CONSTRAINT, so we need a workaround

    -- First, create a new table with the updated constraint
    CREATE TABLE ai_suggestions_new (
      id TEXT PRIMARY KEY,
      suggestion_type TEXT NOT NULL CHECK(suggestion_type IN ('contact', 'company', 'relationship', 'email', 'phone')),
      payload TEXT NOT NULL,
      confidence REAL NOT NULL CHECK(confidence >= 0.0 AND confidence <= 1.0),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'dismissed', 'deferred', 'archived')),
      source_context TEXT,
      parent_operation_id TEXT,
      reviewed_at TEXT,
      reviewed_by TEXT,
      archived_at TEXT,
      archive_reason TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- Copy data from old table
    INSERT INTO ai_suggestions_new (
      id, suggestion_type, payload, confidence, status,
      source_context, parent_operation_id, reviewed_at, reviewed_by,
      created_at, updated_at
    )
    SELECT
      id, suggestion_type, payload, confidence, status,
      source_context, parent_operation_id, reviewed_at, reviewed_by,
      created_at, updated_at
    FROM ai_suggestions;

    -- Drop old table
    DROP TABLE ai_suggestions;

    -- Rename new table
    ALTER TABLE ai_suggestions_new RENAME TO ai_suggestions;

    -- Recreate indexes
    CREATE INDEX IF NOT EXISTS idx_suggestions_status ON ai_suggestions(status);
    CREATE INDEX IF NOT EXISTS idx_suggestions_type ON ai_suggestions(suggestion_type);
    CREATE INDEX IF NOT EXISTS idx_suggestions_created ON ai_suggestions(created_at);
    CREATE INDEX IF NOT EXISTS idx_suggestions_confidence ON ai_suggestions(confidence DESC);
    CREATE INDEX IF NOT EXISTS idx_suggestions_parent_op ON ai_suggestions(parent_operation_id);

    -- Add index for archival queries
    CREATE INDEX IF NOT EXISTS idx_suggestions_archived ON ai_suggestions(archived_at);

    -- Update audit table to include 'archived' action
    -- Note: We can't easily modify the CHECK constraint on audit table
    -- The new 'archived' action will be caught by the existing table without constraint change
  `);
};

export const down = (db: Database): void => {
  db.exec(`
    -- Recreate original table structure
    CREATE TABLE ai_suggestions_old (
      id TEXT PRIMARY KEY,
      suggestion_type TEXT NOT NULL CHECK(suggestion_type IN ('contact', 'company', 'relationship', 'email', 'phone')),
      payload TEXT NOT NULL,
      confidence REAL NOT NULL CHECK(confidence >= 0.0 AND confidence <= 1.0),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'dismissed', 'deferred')),
      source_context TEXT,
      parent_operation_id TEXT,
      reviewed_at TEXT,
      reviewed_by TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- Copy data, excluding archived suggestions
    INSERT INTO ai_suggestions_old (
      id, suggestion_type, payload, confidence, status,
      source_context, parent_operation_id, reviewed_at, reviewed_by,
      created_at, updated_at
    )
    SELECT
      id, suggestion_type, payload, confidence,
      CASE WHEN status = 'archived' THEN 'dismissed' ELSE status END,
      source_context, parent_operation_id, reviewed_at, reviewed_by,
      created_at, updated_at
    FROM ai_suggestions;

    -- Drop new table
    DROP TABLE ai_suggestions;

    -- Rename old table back
    ALTER TABLE ai_suggestions_old RENAME TO ai_suggestions;

    -- Recreate indexes
    CREATE INDEX IF NOT EXISTS idx_suggestions_status ON ai_suggestions(status);
    CREATE INDEX IF NOT EXISTS idx_suggestions_type ON ai_suggestions(suggestion_type);
    CREATE INDEX IF NOT EXISTS idx_suggestions_created ON ai_suggestions(created_at);
    CREATE INDEX IF NOT EXISTS idx_suggestions_confidence ON ai_suggestions(confidence DESC);
    CREATE INDEX IF NOT EXISTS idx_suggestions_parent_op ON ai_suggestions(parent_operation_id);
  `);
};
