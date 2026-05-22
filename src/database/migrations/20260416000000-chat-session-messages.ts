// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Create chat_messages table for AI chat session persistence
 *
 * Stores chat messages (user, assistant, preview cards) per session
 * so that users can close and reopen the chat panel without losing
 * their conversation history.
 *
 * Part of Story 38-3: Multi-Turn Conversation + Enrichment
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('user','assistant','preview-card','batch-preview-card','enrichment-preview-card')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      confirmed_entity_ids TEXT,
      is_current INTEGER NOT NULL DEFAULT 1
    );

    CREATE INDEX IF NOT EXISTS idx_chat_messages_session
      ON chat_messages(session_id, created_at);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  db.exec(`
    DROP INDEX IF EXISTS idx_chat_messages_session;
    DROP TABLE IF EXISTS chat_messages;
  `);
}
