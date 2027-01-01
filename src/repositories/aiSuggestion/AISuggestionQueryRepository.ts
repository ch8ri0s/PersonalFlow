// SPDX-License-Identifier: EUPL-1.2
/**
 * AI suggestion query sub-repository — owns read-only listing /
 * filtering / staleness / counting against the `ai_suggestions` table.
 *
 * Phase 2.8 split — extracted verbatim from the monolithic
 * `AISuggestionRepository`. The CRUD slice retains writes;
 * `archiveStale` lives here despite being a write because it operates
 * on the staleness-window vocabulary the rest of this slice owns
 * (`findStale`, `findPendingWithStaleness`).
 */

import { BaseAISuggestionSliceRepository } from './BaseAISuggestionSliceRepository';
import { aiSuggestionRowToEntity } from './AISuggestionMapper';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { logger } from '../../utils/logger';
import type {
  AISuggestion,
  AISuggestionRow,
  SuggestionQueryOptions,
  SuggestionStatus,
} from './AISuggestion.types';

/**
 * Source filters: an exact `source_context`, and (Story 77.1, the Inbox's
 * From agents filter) a prefix. `substr` keeps the prefix exact and
 * case-sensitive; LIKE would treat `_` / `%` as wildcards.
 */
function appendSourceConditions(
  options: SuggestionQueryOptions,
  conditions: string[],
  params: (string | number)[]
): void {
  if (options.sourceContext) {
    conditions.push('source_context = ?');
    params.push(options.sourceContext);
  }
  if (options.sourceContextPrefix) {
    conditions.push('substr(source_context, 1, ?) = ?');
    params.push(
      options.sourceContextPrefix.length,
      options.sourceContextPrefix
    );
  }
}

/** Story 77.3: the write-time pending re-check of the proposal tools. */
function appendProposalConditions(
  options: SuggestionQueryOptions,
  conditions: string[],
  params: (string | number)[]
): void {
  if (options.payloadEmail) {
    conditions.push(`lower(json_extract(payload, '$.email')) = ?`);
    params.push(options.payloadEmail);
  }
  if (options.createdSince) {
    conditions.push('created_at >= ?');
    params.push(options.createdSince);
  }
}

export class AISuggestionQueryRepository extends BaseAISuggestionSliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'ai_suggestions');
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
    return rows.map(aiSuggestionRowToEntity);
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

    appendSourceConditions(options, conditions, params);

    // Entity filter — `ai_suggestions` has no `entity_id` column; the id
    // lives inside the JSON `payload`. Push the predicate into SQL via
    // json_extract so callers (e.g. Story 50.6 conflict idempotency) can
    // scope the scan to one contact instead of post-filtering a capped page.
    if (options.entityId) {
      conditions.push(`json_extract(payload, '$.entity_id') = ?`);
      params.push(options.entityId);
    }

    appendProposalConditions(options, conditions, params);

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
    return rows.map(aiSuggestionRowToEntity);
  }

  /**
   * Story 95.7: the `new_relation` suggestions in `statuses` whose payload
   * joins the two contacts `ids`, in either direction, newest first. The
   * pair filter runs in SQL (`json_extract` on `from_id` / `to_id`); the
   * caller decides which of these hold the same fact (type, direction).
   */
  findNewRelationsBetween(
    ids: readonly [string, string],
    statuses: readonly SuggestionStatus[]
  ): Promise<AISuggestion[]> {
    if (statuses.length === 0) return Promise.resolve([]);
    const placeholders = statuses.map(() => '?').join(', ');
    const sql = `
      SELECT * FROM ai_suggestions
      WHERE suggestion_type = 'new_relation'
      AND status IN (${placeholders})
      AND json_extract(payload, '$.from_id') IN (?, ?)
      AND json_extract(payload, '$.to_id') IN (?, ?)
      ORDER BY created_at DESC
    `;
    const rows = this.executeQuery<AISuggestionRow>(sql, [
      ...statuses,
      ...ids,
      ...ids,
    ]);
    return Promise.resolve(rows.map(aiSuggestionRowToEntity));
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
    return rows.map(aiSuggestionRowToEntity);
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
      ...aiSuggestionRowToEntity(row),
      isStale: row.is_stale === 1,
    }));
  }
}
