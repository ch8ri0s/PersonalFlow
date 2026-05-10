// SPDX-License-Identifier: EUPL-1.2
/**
 * AI suggestion CRUD + workflow sub-repository — owns single-row and
 * batch lifecycle for the `ai_suggestions` table plus the human-in-the-
 * loop status transitions (`approve` / `dismiss` / `defer` /
 * `bulkApprove` / `bulkDismiss`) and the integration teardown helper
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
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import type { AISuggestionAuditRepository } from './AISuggestionAuditRepository';
import type {
  AISuggestion,
  AISuggestionRow,
  CreateSuggestionInput,
} from './AISuggestion.types';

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
   * Create a new suggestion
   */
  async create(input: CreateSuggestionInput): Promise<AISuggestionRow> {
    const id = uuidv4();
    const now = new Date().toISOString();

    const sql = `
      INSERT INTO ai_suggestions (
        id, suggestion_type, payload, confidence, status,
        source_context, parent_operation_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)
    `;

    this.executeStatement(sql, [
      id,
      input.suggestionType,
      JSON.stringify(input.payload),
      input.confidence,
      input.sourceContext || null,
      input.parentOperationId || null,
      now,
      now,
    ]);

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
   * sqlite3 transaction callbacks must be sync). The audit row is written
   * via `audit.createAuditEntrySync` — semantically identical to the
   * legacy inline `INSERT INTO ai_suggestion_audit` block, just routed
   * through a single audit-write source of truth.
   */
  async createMany(
    inputs: CreateSuggestionInput[]
  ): Promise<AISuggestionRow[]> {
    const results: AISuggestionRow[] = [];

    const db = this.db.db;
    const transaction = db.transaction(() => {
      for (const input of inputs) {
        const id = uuidv4();
        const now = new Date().toISOString();
        const sql = `
          INSERT INTO ai_suggestions (
            id, suggestion_type, payload, confidence, status,
            source_context, parent_operation_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)
        `;
        this.executeStatement(sql, [
          id,
          input.suggestionType,
          JSON.stringify(input.payload),
          input.confidence,
          input.sourceContext || null,
          input.parentOperationId || null,
          now,
          now,
        ]);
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
    return row ? this.toEntity(row) : null;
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
   * Delete suggestion (hard delete)
   */
  async delete(id: string): Promise<boolean> {
    const sql = `DELETE FROM ai_suggestions WHERE id = ?`;
    const result = this.executeStatement(sql, [id]);
    return result.changes > 0;
  }

  /**
   * Approve a suggestion
   */
  async approve(id: string, userId: string): Promise<AISuggestion | null> {
    const now = new Date().toISOString();

    // Get original suggestion for audit trail
    const original = await this.findById(id);
    if (!original) return null;

    const sql = `
      UPDATE ai_suggestions
      SET status = 'approved', reviewed_at = ?, reviewed_by = ?, updated_at = ?
      WHERE id = ? AND status IN ('pending', 'deferred')
    `;

    const result = this.executeStatement(sql, [now, userId, now, id]);

    if (result.changes === 0) {
      logger.warn('Suggestion not found or already processed', { id });
      return null;
    }

    // Create audit entry
    this.audit.createAuditEntrySync(
      id,
      'approved',
      userId,
      undefined,
      original.payload
    );

    return this.findByIdAsEntity(id);
  }

  /**
   * Dismiss a suggestion
   */
  async dismiss(id: string, userId: string): Promise<AISuggestion | null> {
    const now = new Date().toISOString();

    // Get original suggestion for audit trail
    const original = await this.findById(id);
    if (!original) return null;

    const sql = `
      UPDATE ai_suggestions
      SET status = 'dismissed', reviewed_at = ?, reviewed_by = ?, updated_at = ?
      WHERE id = ? AND status IN ('pending', 'deferred')
    `;

    const result = this.executeStatement(sql, [now, userId, now, id]);

    if (result.changes === 0) {
      logger.warn('Suggestion not found or already processed', { id });
      return null;
    }

    // Create audit entry
    this.audit.createAuditEntrySync(
      id,
      'dismissed',
      userId,
      undefined,
      original.payload
    );

    return this.findByIdAsEntity(id);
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
   * Bulk approve suggestions
   */
  async bulkApprove(ids: string[], userId: string): Promise<number> {
    if (ids.length === 0) return 0;

    const now = new Date().toISOString();
    const placeholders = ids.map(() => '?').join(', ');

    const sql = `
      UPDATE ai_suggestions
      SET status = 'approved', reviewed_at = ?, reviewed_by = ?, updated_at = ?
      WHERE id IN (${placeholders}) AND status IN ('pending', 'deferred')
    `;

    const result = this.executeStatement(sql, [now, userId, now, ...ids]);

    // Only create audit entries for IDs that were actually updated
    if (result.changes > 0) {
      const updatedRows = this.executeQuery<{ id: string }>(
        `SELECT id FROM ai_suggestions WHERE id IN (${placeholders}) AND status = 'approved' AND reviewed_at = ?`,
        [...ids, now]
      );
      for (const row of updatedRows) {
        await this.audit.createAuditEntry(row.id, 'approved', userId);
      }
    }

    return result.changes;
  }

  /**
   * Bulk dismiss suggestions
   */
  async bulkDismiss(ids: string[], userId: string): Promise<number> {
    if (ids.length === 0) return 0;

    const now = new Date().toISOString();
    const placeholders = ids.map(() => '?').join(', ');

    const sql = `
      UPDATE ai_suggestions
      SET status = 'dismissed', reviewed_at = ?, reviewed_by = ?, updated_at = ?
      WHERE id IN (${placeholders}) AND status IN ('pending', 'deferred')
    `;

    const result = this.executeStatement(sql, [now, userId, now, ...ids]);

    // Only create audit entries for IDs that were actually updated
    if (result.changes > 0) {
      const updatedRows = this.executeQuery<{ id: string }>(
        `SELECT id FROM ai_suggestions WHERE id IN (${placeholders}) AND status = 'dismissed' AND reviewed_at = ?`,
        [...ids, now]
      );
      for (const row of updatedRows) {
        await this.audit.createAuditEntry(row.id, 'dismissed', userId);
      }
    }

    return result.changes;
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

  /**
   * Convert database row to entity (snake_case → camelCase, JSON parse).
   * Duplicated here from `BaseAISuggestionSliceRepository.toEntity`
   * because this sub-repo extends `BaseRepository` directly (it owns the
   * six abstract methods). Helper kept private so callers stay on the
   * facade surface.
   */
  private toEntity(row: AISuggestionRow): AISuggestion {
    return {
      id: row.id,
      suggestionType: row.suggestion_type,
      payload: this.safeParseJson(row.payload, row.id) ?? {},
      confidence: row.confidence,
      status: row.status,
      sourceContext: row.source_context ?? undefined,
      parentOperationId: row.parent_operation_id ?? undefined,
      reviewedAt: row.reviewed_at ?? undefined,
      reviewedBy: row.reviewed_by ?? undefined,
      archivedAt: row.archived_at ?? undefined,
      archiveReason: row.archive_reason ?? undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private safeParseJson(
    json: string,
    contextId: string
  ): Record<string, unknown> | undefined {
    try {
      return JSON.parse(json);
    } catch {
      logger.warn('Failed to parse audit original_payload', { contextId });
      return undefined;
    }
  }
}
