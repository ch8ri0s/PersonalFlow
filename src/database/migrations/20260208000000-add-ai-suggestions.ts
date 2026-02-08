/**
 * Migration: Add AI Suggestions Table
 *
 * Creates the ai_suggestions table for staging AI-extracted entities
 * before user approval. This implements human-in-the-loop for AI actions.
 */

import type { Database } from 'better-sqlite3';

export const up = (db: Database): void => {
  // Create ai_suggestions table
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_suggestions (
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

    -- Indexes for common queries
    CREATE INDEX IF NOT EXISTS idx_suggestions_status ON ai_suggestions(status);
    CREATE INDEX IF NOT EXISTS idx_suggestions_type ON ai_suggestions(suggestion_type);
    CREATE INDEX IF NOT EXISTS idx_suggestions_created ON ai_suggestions(created_at);
    CREATE INDEX IF NOT EXISTS idx_suggestions_confidence ON ai_suggestions(confidence DESC);
    CREATE INDEX IF NOT EXISTS idx_suggestions_parent_op ON ai_suggestions(parent_operation_id);

    -- Create ai_suggestion_audit table for immutable audit log
    CREATE TABLE IF NOT EXISTS ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('created', 'approved', 'dismissed', 'deferred', 'entity_created')),
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE CASCADE
    );

    -- Index for audit queries
    CREATE INDEX IF NOT EXISTS idx_audit_suggestion_id ON ai_suggestion_audit(suggestion_id);
    CREATE INDEX IF NOT EXISTS idx_audit_action ON ai_suggestion_audit(action);
    CREATE INDEX IF NOT EXISTS idx_audit_user_id ON ai_suggestion_audit(user_id);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON ai_suggestion_audit(created_at);
  `);
};

export const down = (db: Database): void => {
  db.exec(`
    DROP TABLE IF EXISTS ai_suggestion_audit;
    DROP TABLE IF EXISTS ai_suggestions;
  `);
};
