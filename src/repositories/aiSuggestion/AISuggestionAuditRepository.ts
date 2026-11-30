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

/**
 * DW-335 / DW-366 — which `ai_suggestion_audit` rows hold a Contact's data.
 *
 * One fragment, shared by `AISuggestionAuditRepository.redactContact` (one
 * contact, `=`) and the startup sweep's finder (every contact after a cursor,
 * `>`), so the two cannot drift: a row the redaction clears is exactly a row
 * the finder counts as "still to redact".
 *
 * A row is linked to the contact when:
 * 1. it names the contact as `entity_id` (DW-335);
 * 2. its `before_json` row names the contact (DW-366). The Story 77.6
 *    writers store `{ table, row }`, with `row` read by `SELECT *`: a
 *    `relations` row names it as `from_entity_id` / `to_entity_id`, an
 *    `observations` row as `entity_id`. (An `entities` row names it as `id`,
 *    which is the row's `entity_id`, so branch 1 covers it.) A malformed
 *    `before_json` is read as `{}`: SQLite's JSON functions raise on bad JSON
 *    instead of returning NULL;
 * 3. it belongs to one of the contact's owned Email / Phone entities, found
 *    through its `has_email` / `has_phone` relations, current or not
 *    (DW-366). An Email row's `before_json` holds the address, not the
 *    contact id, so only this path reaches it.
 *
 * Columns: `contact_id`, `audit_id`, `suggestion_id`. `value` is the contact
 * id (`=`) or the cursor (`>`).
 *
 * Cost: branch 2 reads every row with a `before_json` (no index can reach a
 * value inside it, and the audit columns stay as they are). For one contact
 * an `instr` prefilter skips the JSON parse of rows whose text does not
 * contain the id; a contact id is a UUID, which JSON stores verbatim.
 * Measured on 20,000 `before_json` rows: about 6 ms per `redactContact`
 * read, about 47 ms per sweep page of 100.
 */
function linkedAuditRows(
  op: '=' | '>',
  value: string
): { sql: string; params: string[] } {
  const prefilter = op === '=' ? 'AND instr(a.before_json, ?) > 0' : '';
  const sql = `
    SELECT a.entity_id AS contact_id, a.id AS audit_id, a.suggestion_id
      FROM ai_suggestion_audit a
     WHERE a.entity_id ${op} ?
    UNION
    SELECT j.value, a.id, a.suggestion_id
      FROM ai_suggestion_audit a,
           json_each(
             CASE WHEN json_valid(a.before_json) THEN a.before_json ELSE '{}' END,
             '$.row'
           ) j
     WHERE a.before_json IS NOT NULL
       ${prefilter}
       AND j.key IN ('from_entity_id', 'to_entity_id', 'entity_id')
       AND j.value ${op} ?
    UNION
    SELECT r.from_entity_id, a.id, a.suggestion_id
      FROM relations r
      JOIN ai_suggestion_audit a ON a.entity_id = r.to_entity_id
     WHERE r.relation_type IN ('has_email', 'has_phone')
       AND r.from_entity_id ${op} ?`;
  const params =
    op === '=' ? [value, value, value, value] : [value, value, value];
  return { sql, params };
}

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
   * DW-335 / DW-366 — redact what the suggestion tables keep of a deleted
   * Contact, in one transaction. The audit trail (`action`, `user_id`,
   * `entity_id`, `suggestion_id`, `created_at`) stays.
   *
   * - `before_json` and `original_payload` on every audit row linked to the
   *   contact (see {@link linkedAuditRows}: its own rows, rows whose
   *   `before_json` names it, rows of its owned Email / Phone entities);
   * - `original_payload` on every audit row of each suggestion behind those
   *   rows (the `approved` row itself carries a NULL `entity_id`);
   * - that suggestion's `ai_suggestions.payload`, replaced by
   *   {@link REDACTED_SUGGESTION_PAYLOAD}.
   *
   * The linked rows are read before anything is cleared: clearing
   * `before_json` erases the link it held.
   *
   * Idempotent: rows already redacted are not touched again.
   */
  redactContact(contactId: string): SuggestionRedactionCounts {
    return this.transaction(() => {
      const fragment = linkedAuditRows('=', contactId);
      const linked = this.executeQuery<{
        audit_id: string;
        suggestion_id: string | null;
      }>(
        `WITH linked AS (${fragment.sql})
         SELECT audit_id, suggestion_id FROM linked`,
        fragment.params
      );
      const auditIds = JSON.stringify([
        ...new Set(linked.map((row) => row.audit_id)),
      ]);
      const suggestionIds = JSON.stringify([
        ...new Set(
          linked.flatMap((row) =>
            row.suggestion_id === null ? [] : [row.suggestion_id]
          )
        ),
      ]);
      const inList = `SELECT value FROM json_each(?)`;

      const own = this.executeStatement(
        `UPDATE ai_suggestion_audit
            SET original_payload = NULL, before_json = NULL
          WHERE id IN (${inList})
            AND (original_payload IS NOT NULL OR before_json IS NOT NULL)`,
        [auditIds]
      ).changes;
      const suggestionRows = this.executeStatement(
        `UPDATE ai_suggestion_audit
            SET original_payload = NULL
          WHERE original_payload IS NOT NULL
            AND suggestion_id IN (${inList})`,
        [suggestionIds]
      ).changes;
      // Read the ids first, so the facade can announce exactly what changed.
      const suggestion_ids = this.executeQuery<{ id: string }>(
        `SELECT id FROM ai_suggestions WHERE payload IS NOT ? AND id IN (${inList})`,
        [REDACTED_SUGGESTION_PAYLOAD, suggestionIds]
      ).map((row) => row.id);
      const suggestions = this.executeStatement(
        `UPDATE ai_suggestions
            SET payload = ?
          WHERE payload IS NOT ?
            AND id IN (${inList})`,
        [
          REDACTED_SUGGESTION_PAYLOAD,
          REDACTED_SUGGESTION_PAYLOAD,
          suggestionIds,
        ]
      ).changes;
      return { audit_rows: own + suggestionRows, suggestions, suggestion_ids };
    });
  }

  /**
   * DW-335 startup sweep — up to `limit` Contacts, ordered by id after
   * `after`, that are no longer current and still have something
   * {@link redactContact} would clear: a linked audit row (the same
   * {@link linkedAuditRows} it uses) with a payload or before-value left,
   * or a suggestion behind one with a payload left. A duplicate retired by a
   * merge that was not undone is left out: its data lives on in the survivor.
   */
  findUnredactedDeletedContactIds(options: {
    after: string;
    limit: number;
  }): string[] {
    const fragment = linkedAuditRows('>', options.after);
    const rows = this.executeQuery<{ id: string }>(
      `WITH linked AS (${fragment.sql})
       SELECT DISTINCT l.contact_id AS id
         FROM linked l
         JOIN entities e ON e.id = l.contact_id
         JOIN ai_suggestion_audit a ON a.id = l.audit_id
        WHERE e.type = 'Contact'
          AND e.is_current = 0
          AND (
            a.original_payload IS NOT NULL
            OR a.before_json IS NOT NULL
            OR EXISTS (
              SELECT 1 FROM ai_suggestion_audit o
               WHERE o.suggestion_id = l.suggestion_id
                 AND o.original_payload IS NOT NULL
            )
            OR EXISTS (
              SELECT 1 FROM ai_suggestions s
               WHERE s.id = l.suggestion_id AND s.payload IS NOT ?
            )
          )
          AND NOT EXISTS (
            SELECT 1
              FROM merge_history m,
                   json_each(
                     CASE WHEN json_valid(m.source_entity_ids)
                          THEN m.source_entity_ids ELSE '[]' END
                   ) src
             WHERE COALESCE(m.is_undone, 0) = 0
               AND src.value = l.contact_id
          )
        ORDER BY l.contact_id
        LIMIT ?`,
      [...fragment.params, REDACTED_SUGGESTION_PAYLOAD, options.limit]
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
