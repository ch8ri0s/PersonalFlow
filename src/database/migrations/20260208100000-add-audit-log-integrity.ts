/**
 * Migration: Add Audit Log Integrity Constraints
 *
 * Adds SQLite triggers to enforce append-only behavior on the audit log.
 * This addresses the adversarial finding that "immutable" audit logs
 * can be modified without these constraints.
 *
 * @implements P1 fix for adversarial finding #5 - Audit log integrity
 */

import type { Database } from 'better-sqlite3';

export const up = (db: Database): void => {
  db.exec(`
    -- Prevent UPDATE on audit log
    -- Any attempt to modify an existing audit entry will be rejected
    CREATE TRIGGER IF NOT EXISTS prevent_audit_update
    BEFORE UPDATE ON ai_suggestion_audit
    BEGIN
      SELECT RAISE(ABORT, 'Audit log entries are immutable and cannot be modified');
    END;

    -- Prevent DELETE on audit log
    -- Any attempt to delete an audit entry will be rejected
    -- Note: This means audit entries persist forever - implement archival strategy separately
    CREATE TRIGGER IF NOT EXISTS prevent_audit_delete
    BEFORE DELETE ON ai_suggestion_audit
    BEGIN
      SELECT RAISE(ABORT, 'Audit log entries are immutable and cannot be deleted');
    END;

    -- Add integrity fields for cryptographic chaining (optional future enhancement)
    -- These columns support hash chain verification if needed
    ALTER TABLE ai_suggestion_audit ADD COLUMN prev_hash TEXT;
    ALTER TABLE ai_suggestion_audit ADD COLUMN entry_hash TEXT;
  `);
};

export const down = (db: Database): void => {
  db.exec(`
    -- Remove triggers
    DROP TRIGGER IF EXISTS prevent_audit_update;
    DROP TRIGGER IF EXISTS prevent_audit_delete;

    -- Note: SQLite doesn't support DROP COLUMN in older versions
    -- The hash columns will remain but be unused after rollback
  `);
};
