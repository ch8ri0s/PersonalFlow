// SPDX-License-Identifier: EUPL-1.2
/**
 * Migration: Add user_id column + composite index to chat_messages.
 *
 * Ties every chat message to the user that created it so that
 * `kg:chat:session:load-history` and `saveMessage` can scope queries
 * by ownership. Without this column, any renderer context that knows
 * a session UUID can read or write another user's chat history (P-19
 * from the Epic 38 code review).
 *
 * PersonalFLOW is single-user per install today, so the real-world
 * blast radius of the unscoped behaviour is low — but the column is
 * required for a valid defence-in-depth check in the handler and for
 * any future multi-user story. The schema contract is additive:
 * pre-existing rows retain NULL and the handler treats NULL as
 * "legacy, belongs to any caller" to avoid orphaning content from
 * before this change landed.
 *
 * Part of Story 38-3 / Epic 38 code review finding P-19.
 */

import type Database from 'better-sqlite3-multiple-ciphers';

export async function up(db: Database.Database): Promise<void> {
  db.exec(`
    ALTER TABLE chat_messages ADD COLUMN user_id TEXT;

    CREATE INDEX IF NOT EXISTS idx_chat_messages_user_session
      ON chat_messages(user_id, session_id, created_at);
  `);
}

export async function down(db: Database.Database): Promise<void> {
  // Epic 38 review finding #31: wrap the rebuild in an EXCLUSIVE
  // transaction so a partial failure (out-of-space on CREATE, foreign-
  // key conflict on INSERT, rename race) leaves the DB in its original
  // state instead of a half-rebuilt one with chat_messages__new
  // dangling or the original table missing.
  //
  // Finding #30: the rebuild permanently discards the `user_id` column.
  // If the migration is rolled back and re-applied, every row becomes
  // a NULL-owner "legacy" row that is readable by any user (see
  // ChatMessageRepository.getSessionMessages). Callers that really
  // need to revert should dump `chat_messages` to a backup table
  // first; the warning below is emitted so operators see it in
  // migration tooling output.

  // eslint-disable-next-line no-console -- migration diagnostics are intentionally console-level
  console.warn(
    '[migration 20260418 down] dropping user_id column — chat_messages ownership data is permanently lost on this rollback; re-applying the migration will leave every row NULL-owner.'
  );

  // SQLite before 3.35 cannot DROP COLUMN, and even on newer versions
  // we prefer the table-rebuild approach for portability.
  db.exec(`
    BEGIN EXCLUSIVE;

    DROP INDEX IF EXISTS idx_chat_messages_user_session;

    CREATE TABLE chat_messages__new (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('user','assistant','preview-card','batch-preview-card','enrichment-preview-card')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      confirmed_entity_ids TEXT,
      is_current INTEGER NOT NULL DEFAULT 1
    );

    INSERT INTO chat_messages__new
      (id, session_id, type, content, created_at, confirmed_entity_ids, is_current)
      SELECT id, session_id, type, content, created_at, confirmed_entity_ids, is_current
      FROM chat_messages;

    DROP TABLE chat_messages;
    ALTER TABLE chat_messages__new RENAME TO chat_messages;

    CREATE INDEX IF NOT EXISTS idx_chat_messages_session
      ON chat_messages(session_id, created_at);

    COMMIT;
  `);
}
