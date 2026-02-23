// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add ai_suggestions and ai_suggestion_audit tables
 *
 * Story 2.6: Human-in-the-loop AI suggestion approval workflow.
 * Creates tables for AI-generated suggestions and audit trail.
 * Note: dismissed_email_blocklist is created in migration 20260211000000.
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ai_suggestions (
      id TEXT PRIMARY KEY,
      suggestion_type TEXT NOT NULL,
      payload TEXT NOT NULL,
      confidence REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      source_context TEXT,
      parent_operation_id TEXT,
      reviewed_at TEXT,
      reviewed_by TEXT,
      archived_at TEXT,
      archive_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_suggestion_audit (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT,
      entity_id TEXT,
      original_payload TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (suggestion_id) REFERENCES ai_suggestions(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_suggestions_status ON ai_suggestions(status);
    CREATE INDEX IF NOT EXISTS idx_suggestions_type ON ai_suggestions(suggestion_type);
    CREATE INDEX IF NOT EXISTS idx_suggestions_confidence ON ai_suggestions(confidence DESC);
    CREATE INDEX IF NOT EXISTS idx_suggestions_source ON ai_suggestions(source_context);
    CREATE INDEX IF NOT EXISTS idx_suggestion_audit_suggestion_id ON ai_suggestion_audit(suggestion_id);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`
    DROP INDEX IF EXISTS idx_suggestion_audit_suggestion_id;
    DROP INDEX IF EXISTS idx_suggestions_source;
    DROP INDEX IF EXISTS idx_suggestions_confidence;
    DROP INDEX IF EXISTS idx_suggestions_type;
    DROP INDEX IF EXISTS idx_suggestions_status;
    DROP TABLE IF EXISTS ai_suggestion_audit;
    DROP TABLE IF EXISTS ai_suggestions;
  `);
}
