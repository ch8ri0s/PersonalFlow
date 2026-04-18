// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityEmbeddingHelper - Embedding-related operations for EntityRepository
 * Extracted to reduce EntityRepository.ts file size
 */

import type { Entity } from '../interfaces/IEntityRepository';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';

/**
 * Update embedding status for an entity
 */
export function updateEmbeddingStatus(
  db: IDatabaseAccess,
  id: string,
  status: 'none' | 'pending' | 'ready' | 'failed'
): boolean {
  const sql = `
    UPDATE entities
    SET embedding_status = ?, updated_at = ?
    WHERE id = ? AND is_current = 1
  `;

  const result = db.prepare(sql).run(status, new Date().toISOString(), id);
  return result.changes > 0;
}

/**
 * Track embedding generation error
 */
export function trackEmbeddingError(
  db: IDatabaseAccess,
  entityId: string,
  entityType: string,
  error: { message: string; stack?: string },
  attemptCount: number = 1
): void {
  // Check if error entry already exists
  const existingSql = `
    SELECT id, attempt_count FROM embeddings_errors
    WHERE entity_id = ?
  `;

  const existing = db.prepare(existingSql).get(entityId) as
    | { id: string; attempt_count: number }
    | undefined;

  if (existing) {
    // Update existing error entry
    const updateSql = `
      UPDATE embeddings_errors
      SET error_message = ?,
          error_stack = ?,
          attempt_count = ?,
          last_attempt_at = CURRENT_TIMESTAMP
      WHERE entity_id = ?
    `;

    db.prepare(updateSql).run(
      error.message,
      error.stack || null,
      existing.attempt_count + 1,
      entityId
    );
  } else {
    // Create new error entry
    const { v4: uuidv4 } = require('uuid');
    const insertSql = `
      INSERT INTO embeddings_errors (
        id, entity_id, entity_type, error_message, error_stack,
        attempt_count, created_at, last_attempt_at
      ) VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    `;

    const errorId = uuidv4();
    db.prepare(insertSql).run(
      errorId,
      entityId,
      entityType,
      error.message,
      error.stack || null,
      attemptCount
    );
  }
}

/**
 * Get embedding metrics for monitoring
 */
export function getEmbeddingMetrics(db: IDatabaseAccess): {
  totalGenerated: number;
  totalFailed: number;
  failureRate: number;
  pendingCount: number;
} {
  const sql = `
    SELECT
      COUNT(CASE WHEN embedding_status = 'ready' THEN 1 END) as ready_count,
      COUNT(CASE WHEN embedding_status = 'failed' THEN 1 END) as failed_count,
      COUNT(CASE WHEN embedding_status = 'pending' THEN 1 END) as pending_count
    FROM entities
    WHERE type IN ('Contact', 'Company', 'Email', 'Phone', 'Meeting', 'Note')
      AND is_current = 1
  `;

  const result = db.prepare(sql).get() as
    | {
        ready_count: number;
        failed_count: number;
        pending_count: number;
      }
    | undefined;

  if (!result) {
    return {
      totalGenerated: 0,
      totalFailed: 0,
      failureRate: 0,
      pendingCount: 0,
    };
  }

  const totalGenerated = result.ready_count || 0;
  const totalFailed = result.failed_count || 0;
  const pendingCount = result.pending_count || 0;
  const total = totalGenerated + totalFailed;

  const failureRate = total > 0 ? (totalFailed / total) * 100 : 0;

  return {
    totalGenerated,
    totalFailed,
    failureRate: Math.round(failureRate * 100) / 100,
    pendingCount,
  };
}

/**
 * Get entities with failed embeddings for retry
 */
export function getFailedEmbeddings(
  db: IDatabaseAccess,
  mapRowToEntity: (row: any) => Entity,
  limit: number = 100
): Entity[] {
  const sql = `
    SELECT e.*
    FROM entities e
    LEFT JOIN embeddings_errors ee ON e.id = ee.entity_id
    WHERE e.embedding_status = 'failed'
      AND e.is_current = 1
      AND e.type IN ('Contact', 'Company', 'Email', 'Phone', 'Meeting', 'Note')
    ORDER BY COALESCE(ee.attempt_count, 0) ASC, e.created_at DESC
    LIMIT ?
  `;

  const rows = db.prepare(sql).all(limit) as any[];
  return rows.map((row) => mapRowToEntity(row));
}
