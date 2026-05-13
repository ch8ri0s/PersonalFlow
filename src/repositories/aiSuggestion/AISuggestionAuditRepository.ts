// SPDX-License-Identifier: EUPL-1.2
/**
 * AI suggestion audit sub-repository — owns the `ai_suggestion_audit`
 * table writes and reads.
 *
 * Phase 2.8 split — extracted verbatim from the monolithic
 * `AISuggestionRepository`. CRUD operations on suggestions
 * (`approve` / `dismiss` / `defer` / `bulkApprove` / `bulkDismiss` /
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
import type { AISuggestionAudit, AuditAction } from './AISuggestion.types';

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
      ORDER BY created_at ASC
    `;

    const rows = this.executeQuery<{
      id: string;
      suggestion_id: string;
      action: AuditAction;
      user_id: string | null;
      entity_id: string | null;
      original_payload: string | null;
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
      createdAt: row.created_at,
    }));
  }
}
