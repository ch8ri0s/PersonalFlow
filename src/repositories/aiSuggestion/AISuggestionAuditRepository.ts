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
} from './AISuggestion.types';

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
