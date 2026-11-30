// SPDX-License-Identifier: EUPL-1.2
/**
 * AI suggestion CRUD + workflow sub-repository — owns single-row and
 * batch lifecycle for the `ai_suggestions` table plus the human-in-the-
 * loop status transitions (`approve` / `dismiss` / `defer` /
 * `bulkDismiss`) and the integration teardown helper
 * (`clearBySource`).
 *
 * Phase 2.8 split — extracted verbatim from the monolithic
 * `AISuggestionRepository`. Composes `AISuggestionAuditRepository` via
 * constructor injection: every status-changing op writes its audit row
 * through that single source of truth (the legacy class implemented the
 * audit insert inline, sometimes synchronously inside a transaction —
 * preserved here by routing to `audit.createAuditEntrySync`).
 *
 * This sub-repo extends `BaseRepository` directly because it actually
 * implements the six abstract methods (unlike the slice base which
 * stubs them).
 */

import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from '../BaseRepository';
import { logger } from '../../utils/logger';
import { aiSuggestionRowToEntity } from './AISuggestionMapper';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { AISuggestionAuditRepository } from './AISuggestionAuditRepository';
import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
  PendingCap,
} from './AISuggestion.types';

/**
 * Subset of {@link AuditAction} values that share the
 * "approve / dismiss" review shape (eligible-from `pending|deferred`,
 * audit row carries `original.payload`, identical warn message on
 * stale transitions). `defer` is intentionally not in this set — its
 * eligibility window and audit shape differ.
 */
type ReviewAction = 'approved' | 'dismissed';

export class AISuggestionCRUDRepository extends BaseRepository<
  AISuggestionRow,
  CreateSuggestionInput,
  Partial<AISuggestionRow>
> {
  constructor(
    db: IDatabaseAccess,
    private readonly audit: AISuggestionAuditRepository
  ) {
    super(db, 'ai_suggestions');
  }

  /**
   * Shared INSERT payload builder for {@link create} and the inline
   * sync loop in {@link createMany}. Pulls ~25 lines of duplication
   * into a single source of truth without changing behaviour.
   */
  private buildInsertPayload(input: CreateSuggestionInput): {
    id: string;
    sql: string;
    params: unknown[];
  } {
    const id = uuidv4();
    const now = new Date().toISOString();
    const sql = `
      INSERT INTO ai_suggestions (
        id, suggestion_type, payload, confidence, status,
        source_context, parent_operation_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)
    `;
    const params = [
      id,
      input.suggestionType,
      JSON.stringify(input.payload),
      input.confidence,
      input.sourceContext || null,
      input.parentOperationId || null,
      now,
      now,
    ];
    return { id, sql, params };
  }

  /**
   * Create a new suggestion
   */
  async create(input: CreateSuggestionInput): Promise<AISuggestionRow> {
    const { id, sql, params } = this.buildInsertPayload(input);
    this.executeStatement(sql, params);

    // Create audit entry for creation
    await this.audit.createAuditEntry(id, 'created');

    const row = await this.findById(id);
    if (!row) {
      throw new Error('Failed to create suggestion');
    }
    return row;
  }

  /**
   * Create multiple suggestions (batch).
   *
   * Inlines the create SQL inside a synchronous transaction (better-
   * sqlite3 transaction callbacks must be sync). The audit row is
   * written via `audit.createAuditEntrySync` — semantically identical
   * to the legacy inline `INSERT INTO ai_suggestion_audit` block, just
   * routed through a single audit-write source of truth.
   */
  async createMany(
    inputs: CreateSuggestionInput[]
  ): Promise<AISuggestionRow[]> {
    const results: AISuggestionRow[] = [];

    const db = this.db.db;
    const transaction = db.transaction(() => {
      for (const input of inputs) {
        const { id, sql, params } = this.buildInsertPayload(input);
        this.executeStatement(sql, params);
        this.audit.createAuditEntrySync(id, 'created');
        const row = this.executeQueryOne<AISuggestionRow>(
          `SELECT * FROM ai_suggestions WHERE id = ?`,
          [id]
        );
        if (row) results.push(row);
      }
    });

    transaction();
    return results;
  }

  /**
   * Story 77.1: create one suggestion unless its `(source, session)` already
   * has `cap.limit` rows awaiting review (`pending` or `deferred`). The count and the insert run in one
   * synchronous transaction, so two concurrent proposals cannot both slip
   * under the cap. The session is read from `payload.provenance.session_id`
   * (no schema change: `payload` is JSON). Resolves null when over the cap;
   * nothing is written then.
   */
  async createWithinPendingCap(
    input: CreateSuggestionInput,
    cap: PendingCap
  ): Promise<AISuggestionRow | null> {
    if (input.sourceContext !== cap.sourceContext) {
      throw new Error(
        'Pending cap source context does not match the suggestion source context'
      );
    }
    const db = this.db.db;
    const transaction = db.transaction((): AISuggestionRow | null => {
      const counted = this.executeQueryOne<{ count: number }>(
        `SELECT COUNT(*) AS count FROM ai_suggestions
         WHERE status IN ('pending', 'deferred')
           AND source_context = ?
           AND json_extract(payload, '$.provenance.session_id') = ?`,
        [cap.sourceContext, cap.sessionId]
      );
      if ((counted?.count ?? 0) >= cap.limit) return null;
      const { id, sql, params } = this.buildInsertPayload(input);
      this.executeStatement(sql, params);
      this.audit.createAuditEntrySync(id, 'created');
      const row = this.executeQueryOne<AISuggestionRow>(
        `SELECT * FROM ai_suggestions WHERE id = ?`,
        [id]
      );
      // The insert ran: a failed read is an error (the transaction rolls
      // back), never a cap refusal.
      if (!row) throw new Error('Failed to create suggestion');
      return row;
    });
    return transaction();
  }

  /**
   * Find suggestion by ID
   */
  async findById(id: string): Promise<AISuggestionRow | null> {
    const sql = `SELECT * FROM ai_suggestions WHERE id = ?`;
    return this.executeQueryOne<AISuggestionRow>(sql, [id]);
  }

  /**
   * Find suggestion by ID and return as entity
   */
  async findByIdAsEntity(id: string): Promise<AISuggestion | null> {
    const row = await this.findById(id);
    return row ? aiSuggestionRowToEntity(row) : null;
  }

  /**
   * Find multiple suggestions by IDs
   */
  async findByIds(ids: string[]): Promise<AISuggestionRow[]> {
    if (ids.length === 0) return [];

    const placeholders = ids.map(() => '?').join(', ');
    const sql = `SELECT * FROM ai_suggestions WHERE id IN (${placeholders})`;
    return this.executeQuery<AISuggestionRow>(sql, ids);
  }

  /**
   * Update suggestion
   */
  async update(
    id: string,
    data: Partial<AISuggestionRow>
  ): Promise<AISuggestionRow | null> {
    const fields: string[] = [];
    const values: (string | number | null)[] = [];

    if (data.status !== undefined) {
      fields.push('status = ?');
      values.push(data.status);
    }
    if (data.reviewed_at !== undefined) {
      fields.push('reviewed_at = ?');
      values.push(data.reviewed_at);
    }
    if (data.reviewed_by !== undefined) {
      fields.push('reviewed_by = ?');
      values.push(data.reviewed_by);
    }

    if (fields.length === 0) return this.findById(id);

    fields.push('updated_at = ?');
    values.push(new Date().toISOString());
    values.push(id);

    const sql = `UPDATE ai_suggestions SET ${fields.join(', ')} WHERE id = ?`;
    this.executeStatement(sql, values);

    return this.findById(id);
  }

  /**
   * Replace a suggestion's JSON `payload` in place — no status transition,
   * no audit row. Story 59.3: appends a `linkedin_dma` evidence block onto
   * an existing pending 55.6 hint when a LinkedIn-DMA snapshot diff
   * coalesces into it (AC5). Distinct from {@link update}, which only ever
   * touches `status`/`reviewed_at`/`reviewed_by`.
   */
  async updatePayload(
    id: string,
    payload: Record<string, unknown>
  ): Promise<AISuggestionRow | null> {
    const sql = `UPDATE ai_suggestions SET payload = ?, updated_at = ? WHERE id = ?`;
    this.executeStatement(sql, [
      JSON.stringify(payload),
      new Date().toISOString(),
      id,
    ]);
    return this.findById(id);
  }

  /**
   * Delete suggestion (hard delete)
   */
  async delete(id: string): Promise<boolean> {
    const sql = `DELETE FROM ai_suggestions WHERE id = ?`;
    const result = this.executeStatement(sql, [id]);
    return result.changes > 0;
  }

  /**
   * Shared workflow body for {@link approve} and {@link dismiss}. Both
   * methods used to be ~30-line copy-pastes that differed only in the
   * status literal — Phase 2.8 CPD remediation pulls the common shape
   * (get original → guarded UPDATE → audit row with payload → return
   * updated entity) into this helper. Defer keeps its own
   * implementation because its eligibility window
   * (`status = 'pending'` only) and warn message diverge.
   */
  private async applyReview(
    id: string,
    userId: string,
    action: ReviewAction
  ): Promise<AISuggestion | null> {
    const now = new Date().toISOString();

    const original = await this.findById(id);
    if (!original) return null;

    const sql = `
      UPDATE ai_suggestions
      SET status = ?, reviewed_at = ?, reviewed_by = ?, updated_at = ?
      WHERE id = ? AND status IN ('pending', 'deferred')
    `;

    const result = this.executeStatement(sql, [action, now, userId, now, id]);

    if (result.changes === 0) {
      logger.warn('Suggestion not found or already processed', { id });
      return null;
    }

    this.audit.createAuditEntrySync(
      id,
      action,
      userId,
      undefined,
      original.payload
    );

    return this.findByIdAsEntity(id);
  }

  /**
   * Approve a suggestion
   */
  async approve(id: string, userId: string): Promise<AISuggestion | null> {
    return this.applyReview(id, userId, 'approved');
  }

  /**
   * Dismiss a suggestion
   */
  async dismiss(id: string, userId: string): Promise<AISuggestion | null> {
    return this.applyReview(id, userId, 'dismissed');
  }

  /**
   * Defer a suggestion for later review
   */
  async defer(id: string, userId: string): Promise<AISuggestion | null> {
    const now = new Date().toISOString();

    const sql = `
      UPDATE ai_suggestions
      SET status = 'deferred', reviewed_at = ?, reviewed_by = ?, updated_at = ?
      WHERE id = ? AND status = 'pending'
    `;

    const result = this.executeStatement(sql, [now, userId, now, id]);

    if (result.changes === 0) {
      logger.warn('Suggestion not found or already pending', { id });
      return null;
    }

    // Create audit entry
    this.audit.createAuditEntrySync(id, 'deferred', userId);

    return this.findByIdAsEntity(id);
  }

  /**
   * Body of {@link bulkDismiss}: guarded UPDATE → re-query the rows
   * actually updated → per-row audit entry → changed count. There is no
   * bulk approve here: approving runs each suggestion's applier, so it
   * goes through `SuggestionWorkflowService` one suggestion at a time
   * (Story 77.6, AD-24).
   */
  private async applyBulkReview(
    ids: string[],
    userId: string,
    action: ReviewAction
  ): Promise<number> {
    if (ids.length === 0) return 0;

    const now = new Date().toISOString();
    const placeholders = ids.map(() => '?').join(', ');

    const updateSql = `
      UPDATE ai_suggestions
      SET status = ?, reviewed_at = ?, reviewed_by = ?, updated_at = ?
      WHERE id IN (${placeholders}) AND status IN ('pending', 'deferred')
    `;

    const result = this.executeStatement(updateSql, [
      action,
      now,
      userId,
      now,
      ...ids,
    ]);

    // Only create audit entries for IDs that were actually updated
    if (result.changes > 0) {
      const updatedRows = this.executeQuery<{ id: string }>(
        `SELECT id FROM ai_suggestions WHERE id IN (${placeholders}) AND status = ? AND reviewed_at = ?`,
        [...ids, action, now]
      );
      for (const row of updatedRows) {
        await this.audit.createAuditEntry(row.id, action, userId);
      }
    }

    return result.changes;
  }

  /**
   * Bulk dismiss suggestions
   */
  async bulkDismiss(ids: string[], userId: string): Promise<number> {
    return this.applyBulkReview(ids, userId, 'dismissed');
  }

  /**
   * Clear (hard delete) all pending suggestions by source context.
   * Used when disconnecting an integration (e.g., Gmail disconnect).
   *
   * @returns Number of suggestions deleted
   */
  async clearBySource(sourceContext: string): Promise<number> {
    const sql = `
      DELETE FROM ai_suggestions
      WHERE source_context = ? AND status = 'pending'
    `;
    const result = this.executeStatement(sql, [sourceContext]);

    if (result.changes > 0) {
      logger.info(
        `Cleared ${result.changes} pending suggestions for source: ${sourceContext}`
      );
    }

    return result.changes;
  }
}
