// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines -- Suggestion repository requires comprehensive CRUD, audit, and blocklist operations */
/**
 * AISuggestionRepository
 *
 * Repository for managing AI suggestions that await user approval.
 * Implements human-in-the-loop pattern for AI actions.
 */

import { v4 as uuidv4 } from 'uuid';
import { BaseRepository } from './BaseRepository';
import type { DatabaseService } from '../types/services';
import { logger } from '../utils/logger';

/**
 * Suggestion types that can be extracted by AI
 */
export type SuggestionType =
  | 'contact'
  | 'company'
  | 'relationship'
  | 'email'
  | 'phone';

/**
 * Status of a suggestion in the approval workflow
 */
export type SuggestionStatus =
  | 'pending'
  | 'approved'
  | 'dismissed'
  | 'deferred'
  | 'archived';

/**
 * Audit action types
 */
export type AuditAction =
  | 'created'
  | 'approved'
  | 'dismissed'
  | 'deferred'
  | 'archived'
  | 'entity_created';

/**
 * Database row representation (snake_case)
 */
export interface AISuggestionRow {
  id: string;
  suggestion_type: SuggestionType;
  payload: string; // JSON string
  confidence: number;
  status: SuggestionStatus;
  source_context: string | null;
  parent_operation_id: string | null;
  reviewed_at: string | null;
  reviewed_by: string | null;
  archived_at: string | null;
  archive_reason: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * AI Suggestion entity with parsed payload
 */
export interface AISuggestion {
  id: string;
  suggestionType: SuggestionType;
  payload: Record<string, unknown>;
  confidence: number;
  status: SuggestionStatus;
  sourceContext?: string;
  parentOperationId?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  archivedAt?: string;
  archiveReason?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Audit log entry
 */
export interface AISuggestionAudit {
  id: string;
  suggestionId: string;
  action: AuditAction;
  userId?: string;
  entityId?: string;
  originalPayload?: Record<string, unknown>;
  createdAt: string;
}

/**
 * Create suggestion input
 */
export interface CreateSuggestionInput {
  suggestionType: SuggestionType;
  payload: Record<string, unknown>;
  confidence: number;
  sourceContext?: string;
  parentOperationId?: string;
}

/**
 * Query options for listing suggestions
 */
export interface SuggestionQueryOptions {
  status?: SuggestionStatus | SuggestionStatus[];
  suggestionType?: SuggestionType | SuggestionType[];
  sourceContext?: string;
  minConfidence?: number;
  maxConfidence?: number;
  limit?: number;
  offset?: number;
  orderBy?: 'confidence' | 'created_at' | 'updated_at';
  orderDirection?: 'ASC' | 'DESC';
}

export class AISuggestionRepository extends BaseRepository<
  AISuggestionRow,
  CreateSuggestionInput,
  Partial<AISuggestionRow>
> {
  constructor(db: DatabaseService) {
    super(db, 'ai_suggestions');
  }

  /**
   * Convert database row to entity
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
    await this.createAuditEntry(id, 'created');

    const row = await this.findById(id);
    if (!row) {
      throw new Error('Failed to create suggestion');
    }
    return row;
  }

  /**
   * Create multiple suggestions (batch)
   */
  async createMany(
    inputs: CreateSuggestionInput[]
  ): Promise<AISuggestionRow[]> {
    const results: AISuggestionRow[] = [];

    const db = (this.db as any).db;
    const transaction = db.transaction(() => {
      for (const input of inputs) {
        // Inline create logic to stay within the synchronous transaction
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
        // Create audit entry synchronously
        const auditId = uuidv4();
        this.executeStatement(
          `INSERT INTO ai_suggestion_audit (id, suggestion_id, action, user_id, entity_id, original_payload, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [auditId, id, 'created', null, null, null, now]
        );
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
   * Find pending suggestions sorted by confidence
   */
  async findPending(limit = 50): Promise<AISuggestion[]> {
    const sql = `
      SELECT * FROM ai_suggestions
      WHERE status = 'pending'
      ORDER BY confidence DESC, created_at ASC
      LIMIT ?
    `;
    const rows = this.executeQuery<AISuggestionRow>(sql, [limit]);
    return rows.map((row) => this.toEntity(row));
  }

  /**
   * Find suggestions with query options
   */
  async findWithOptions(
    options: SuggestionQueryOptions
  ): Promise<AISuggestion[]> {
    const conditions: string[] = [];
    const params: (string | number)[] = [];

    // Status filter
    if (options.status) {
      const statuses = Array.isArray(options.status)
        ? options.status
        : [options.status];
      const placeholders = statuses.map(() => '?').join(', ');
      conditions.push(`status IN (${placeholders})`);
      params.push(...statuses);
    }

    // Type filter
    if (options.suggestionType) {
      const types = Array.isArray(options.suggestionType)
        ? options.suggestionType
        : [options.suggestionType];
      const placeholders = types.map(() => '?').join(', ');
      conditions.push(`suggestion_type IN (${placeholders})`);
      params.push(...types);
    }

    // Source context filter
    if (options.sourceContext) {
      conditions.push('source_context = ?');
      params.push(options.sourceContext);
    }

    // Confidence filters
    if (options.minConfidence !== undefined) {
      conditions.push('confidence >= ?');
      params.push(options.minConfidence);
    }
    if (options.maxConfidence !== undefined) {
      conditions.push('confidence <= ?');
      params.push(options.maxConfidence);
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const ALLOWED_ORDER_BY: Record<string, string> = {
      confidence: 'confidence',
      created_at: 'created_at',
      updated_at: 'updated_at',
    };
    const orderByColumn =
      ALLOWED_ORDER_BY[options.orderBy || 'confidence'] || 'confidence';
    const orderDir = options.orderDirection === 'ASC' ? 'ASC' : 'DESC';

    const sql = `
      SELECT * FROM ai_suggestions
      ${whereClause}
      ORDER BY ${orderByColumn} ${orderDir}
      LIMIT ? OFFSET ?
    `;

    params.push(options.limit || 50);
    params.push(options.offset || 0);

    const rows = this.executeQuery<AISuggestionRow>(sql, params);
    return rows.map((row) => this.toEntity(row));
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
    this.createAuditEntrySync(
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
    this.createAuditEntrySync(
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
    this.createAuditEntrySync(id, 'deferred', userId);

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
        await this.createAuditEntry(row.id, 'approved', userId);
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
        await this.createAuditEntry(row.id, 'dismissed', userId);
      }
    }

    return result.changes;
  }

  /**
   * Get count by status
   */
  async getCountByStatus(): Promise<Record<SuggestionStatus, number>> {
    const sql = `
      SELECT status, COUNT(*) as count
      FROM ai_suggestions
      GROUP BY status
    `;

    const rows = this.executeQuery<{ status: SuggestionStatus; count: number }>(
      sql,
      []
    );

    const result: Record<SuggestionStatus, number> = {
      pending: 0,
      approved: 0,
      dismissed: 0,
      deferred: 0,
      archived: 0,
    };

    for (const row of rows) {
      result[row.status] = row.count;
    }

    return result;
  }

  /**
   * Clear (hard delete) all pending suggestions by source context
   * Used when disconnecting an integration (e.g., Gmail disconnect)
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
   * Archive stale suggestions older than the specified days
   *
   * @implements P1 fix for adversarial finding #12 - Suggestion expiration
   */
  async archiveStale(
    daysOld: number = 30,
    reason: string = 'auto_expired'
  ): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysOld);
    const cutoffIso = cutoffDate.toISOString();
    const now = new Date().toISOString();

    const sql = `
      UPDATE ai_suggestions
      SET status = 'archived', archived_at = ?, archive_reason = ?, updated_at = ?
      WHERE status = 'pending'
      AND created_at < ?
    `;

    const result = this.executeStatement(sql, [now, reason, now, cutoffIso]);

    if (result.changes > 0) {
      logger.info(
        `Archived ${result.changes} stale suggestions older than ${daysOld} days`
      );
    }

    return result.changes;
  }

  /**
   * Find stale suggestions (pending older than X days)
   */
  async findStale(
    daysOld: number = 7,
    limit: number = 50
  ): Promise<AISuggestion[]> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - daysOld);
    const cutoffIso = cutoffDate.toISOString();

    const sql = `
      SELECT * FROM ai_suggestions
      WHERE status = 'pending'
      AND created_at < ?
      ORDER BY created_at ASC
      LIMIT ?
    `;

    const rows = this.executeQuery<AISuggestionRow>(sql, [cutoffIso, limit]);
    return rows.map((row) => this.toEntity(row));
  }

  /**
   * Get suggestions with staleness indicator
   */
  async findPendingWithStaleness(
    limit: number = 50,
    staleDays: number = 7
  ): Promise<(AISuggestion & { isStale: boolean })[]> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - staleDays);
    const cutoffIso = cutoffDate.toISOString();

    const sql = `
      SELECT *,
        CASE WHEN created_at < ? THEN 1 ELSE 0 END as is_stale
      FROM ai_suggestions
      WHERE status = 'pending'
      ORDER BY confidence DESC, created_at ASC
      LIMIT ?
    `;

    const rows = this.executeQuery<AISuggestionRow & { is_stale: number }>(
      sql,
      [cutoffIso, limit]
    );

    return rows.map((row) => ({
      ...this.toEntity(row),
      isStale: row.is_stale === 1,
    }));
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
        ? this.safeParseJson(row.original_payload, row.id)
        : undefined,
      createdAt: row.created_at,
    }));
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
