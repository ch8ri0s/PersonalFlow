// SPDX-License-Identifier: EUPL-1.2
import type Database from 'better-sqlite3-multiple-ciphers';

/**
 * DW-335: index `ai_suggestion_audit(entity_id)`.
 *
 * Redacting a deleted Contact (`AISuggestionRepository.redactContact`) and the
 * startup sweep that finds contacts still to redact both look audit rows up
 * by `entity_id`; without this index each is a full scan of the audit table.
 * An index only: no column changes. Forward-only and idempotent
 * (`IF NOT EXISTS`); skipped when the audit table does not exist.
 */

export function up(db: Database.Database): void {
  const table = db
    .prepare(
      `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'ai_suggestion_audit'`
    )
    .get();
  if (!table) {
    console.log('ai_suggestion_audit missing; entity_id index skipped');
    return;
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_suggestion_audit_entity_id
      ON ai_suggestion_audit(entity_id);
  `);
  console.log('idx_suggestion_audit_entity_id created');
}

export function down(db: Database.Database): void {
  db.exec(`DROP INDEX IF EXISTS idx_suggestion_audit_entity_id;`);
}
