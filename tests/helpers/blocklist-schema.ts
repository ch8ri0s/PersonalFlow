// SPDX-License-Identifier: EUPL-1.2
/**
 * The live `dismissed_email_blocklist` schema, for tests that build their
 * tables by hand instead of running the migration chain.
 *
 * It is the shape migration 20260214100000 leaves behind: an INTEGER
 * AUTOINCREMENT id, no `suggestion_id`, no `dismissed_at`. Hand-written copies
 * of the older 20260211 shape hid a write that the real schema rejects
 * (DW-334), so tests share this one copy, and
 * `tests/integration/migrations/dismissed-email-blocklist-live-schema.test.ts`
 * fails if it drifts from what the migrations produce.
 */
export const DISMISSED_EMAIL_BLOCKLIST_DDL = `
  CREATE TABLE IF NOT EXISTS dismissed_email_blocklist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL COLLATE NOCASE,
    reason TEXT,
    dismissed_by TEXT NOT NULL DEFAULT 'system',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(email)
  );
  CREATE INDEX IF NOT EXISTS idx_dismissed_blocklist_email
    ON dismissed_email_blocklist(email);
`;
