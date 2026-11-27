// SPDX-License-Identifier: EUPL-1.2
/**
 * AI suggestion audit sub-repository — owns the `ai_suggestion_audit`
 * table writes and reads.
 *
 * Phase 2.8 split — extracted verbatim from the monolithic
 * `AISuggestionRepository`. CRUD operations on suggestions
 * (`approve` / `dismiss` / `defer` / `bulkDismiss` /
 * `create` / `createMany`) compose this repo via constructor injection
 * so each workflow step writes its audit trail through a single source
 * of truth. The async `createAuditEntry` wrapper preserves the legacy
 * public signature; `createAuditEntrySync` is the load-bearing path
 * used inside the synchronous batch transaction in
 * `AISuggestionCRUDRepository`.
 */

import { v4 as uuidv4 } from 'uuid';
import { BaseAISuggestionSliceRepository } from './BaseAISuggestionSliceRepository';
import { safeParseSuggestionJson } from './AISuggestionMapper';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type {
  AISuggestionAudit,
  ApprovalAuditRowInput,
  AuditAction,
  SuggestionRedactionCounts,
} from './AISuggestion.types';
import { REDACTED_SUGGESTION_PAYLOAD } from './AISuggestion.types';

export class AISuggestionAuditRepository extends BaseAISuggestionSliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'ai_suggestions');
  }

  /**
   * Create an audit log entry (synchronous, safe to call within transactions)
   */
  createAuditEntrySync(
    suggestionId: string,
    action: AuditAction,
    userId?: string,
    entityId?: string,
    originalPayload?: string
  ): void {
    const id = uuidv4();
    const now = new Date().toISOString();

    const sql = `
      INSERT INTO ai_suggestion_audit (
        id, suggestion_id, action, user_id, entity_id, original_payload, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `;

    this.executeStatement(sql, [
      id,
      suggestionId,
      action,
      userId || null,
      entityId || null,
      originalPayload || null,
      now,
    ]);
  }

  /**
   * Story 77.6 — record one row an approval created or changed. The
   * `before_json` column is written only when there is a before-value, so a
   * created row leaves it at its NULL default.
   */
  recordApprovalRow(input: ApprovalAuditRowInput): void {
    const values: unknown[] = [
      uuidv4(),
      input.suggestion_id,
      input.action,
      input.user_id,
      input.entity_id,
      new Date().toISOString(),
    ];
    let columns = 'id, suggestion_id, action, user_id, entity_id, created_at';
    if (input.before_json !== null) {
      columns += ', before_json';
      values.push(JSON.stringify(input.before_json));
    }
    const placeholders = values.map(() => '?').join(', ');
    this.executeStatement(
      `INSERT INTO ai_suggestion_audit (${columns}) VALUES (${placeholders})`,
      values
    );
  }

  /**
   * DW-335 — redact what the suggestion tables keep of a deleted Contact, in
   * one transaction. The audit trail (`action`, `user_id`, `entity_id`,
   * `suggestion_id`, `created_at`) stays.
   *
   * - `before_json` and `original_payload` on the contact's own audit rows;
   * - `original_payload` on every audit row of each suggestion linked to the
   *   contact (one of its audit rows names the contact as `entity_id`; the
   *   `approved` row itself carries a NULL `entity_id`);
   * - that suggestion's `ai_suggestions.payload`, replaced by
   *   {@link REDACTED_SUGGESTION_PAYLOAD}.
   *
   * Idempotent: rows already redacted are not touched again.
   */
  redactContact(contactId: string): SuggestionRedactionCounts {
    const linked = `SELECT suggestion_id FROM ai_suggestion_audit WHERE entity_id = ?`;
    return this.transaction(() => {
      const own = this.executeStatement(
        `UPDATE ai_suggestion_audit
            SET original_payload = NULL, before_json = NULL
          WHERE entity_id = ?
            AND (original_payload IS NOT NULL OR before_json IS NOT NULL)`,
        [contactId]
      ).changes;
      const suggestionRows = this.executeStatement(
        `UPDATE ai_suggestion_audit
            SET original_payload = NULL
          WHERE original_payload IS NOT NULL
            AND suggestion_id IN (${linked})`,
        [contactId]
      ).changes;
      // Read the ids first, so the facade can announce exactly what changed.
      const suggestion_ids = this.executeQuery<{ id: string }>(
        `SELECT id FROM ai_suggestions WHERE payload IS NOT ? AND id IN (${linked})`,
        [REDACTED_SUGGESTION_PAYLOAD, contactId]
      ).map((row) => row.id);
      const suggestions = this.executeStatement(
        `UPDATE ai_suggestions
            SET payload = ?
          WHERE payload IS NOT ?
            AND id IN (${linked})`,
        [REDACTED_SUGGESTION_PAYLOAD, REDACTED_SUGGESTION_PAYLOAD, contactId]
      ).changes;
      return { audit_rows: own + suggestionRows, suggestions, suggestion_ids };
    });
  }

  /**
   * DW-335 startup sweep — up to `limit` Contacts, ordered by id after
   * `after`, that are no longer current and still have something
   * {@link redactContact} would clear. A duplicate retired by a merge that was
   * not undone is left out: its data lives on in the survivor.
   */
  findUnredactedDeletedContactIds(options: {
    after: string;
    limit: number;
  }): string[] {
    const rows = this.executeQuery<{ id: string }>(
      `SELECT DISTINCT a.entity_id AS id
         FROM ai_suggestion_audit a
         JOIN entities e ON e.id = a.entity_id
        WHERE e.type = 'Contact'
          AND e.is_current = 0
          AND a.entity_id > ?
          AND (
            a.original_payload IS NOT NULL
            OR a.before_json IS NOT NULL
            OR EXISTS (
              SELECT 1 FROM ai_suggestion_audit o
               WHERE o.suggestion_id = a.suggestion_id
                 AND o.original_payload IS NOT NULL
            )
            OR EXISTS (
              SELECT 1 FROM ai_suggestions s
               WHERE s.id = a.suggestion_id AND s.payload IS NOT ?
            )
          )
          AND NOT EXISTS (
            SELECT 1
              FROM merge_history m,
                   json_each(
                     CASE WHEN json_valid(m.source_entity_ids)
                          THEN m.source_entity_ids ELSE '[]' END
                   ) j
             WHERE COALESCE(m.is_undone, 0) = 0
               AND j.value = a.entity_id
          )
        ORDER BY a.entity_id
        LIMIT ?`,
      [options.after, REDACTED_SUGGESTION_PAYLOAD, options.limit]
    );
    return rows.map((row) => row.id);
  }

  /**
   * Create an audit log entry (async wrapper for backward compatibility)
   */
  async createAuditEntry(
    suggestionId: string,
    action: AuditAction,
    userId?: string,
    entityId?: string,
    originalPayload?: string
  ): Promise<void> {
    this.createAuditEntrySync(
      suggestionId,
      action,
      userId,
      entityId,
      originalPayload
    );
  }

  /**
   * Get audit history for a suggestion
   */
  async getAuditHistory(suggestionId: string): Promise<AISuggestionAudit[]> {
    const sql = `
      SELECT * FROM ai_suggestion_audit
      WHERE suggestion_id = ?
      ORDER BY created_at ASC, rowid ASC
    `;

    const rows = this.executeQuery<{
      id: string;
      suggestion_id: string;
      action: AuditAction;
      user_id: string | null;
      entity_id: string | null;
      original_payload: string | null;
      before_json?: string | null;
      created_at: string;
    }>(sql, [suggestionId]);

    return rows.map((row) => ({
      id: row.id,
      suggestionId: row.suggestion_id,
      action: row.action,
      userId: row.user_id ?? undefined,
      entityId: row.entity_id ?? undefined,
      originalPayload: row.original_payload
        ? safeParseSuggestionJson(row.original_payload, row.id)
        : undefined,
      beforeJson: row.before_json
        ? safeParseSuggestionJson(row.before_json, row.id)
        : undefined,
      createdAt: row.created_at,
    }));
  }
}
