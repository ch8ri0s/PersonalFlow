// SPDX-License-Identifier: EUPL-1.2
/**
 * Embedding metrics and tracking helpers
 */

import type { DatabaseService } from '../../../types/services';
import type { IEntityRepository } from '../../../repositories/interfaces/IEntityRepository';
import type { EntityType, Entity } from '../EntityService.types';
import { logger } from '../../../utils/logger';

export async function getEmbeddingMetrics(
  db: DatabaseService,
  entityRepository?: IEntityRepository
): Promise<{
  totalGenerated: number;
  totalFailed: number;
  failureRate: number;
  pendingCount: number;
}> {
  try {
    if (entityRepository) {
      return await entityRepository.getEmbeddingMetrics();
    }

    const dbObj = (db as any).db;
    const statusStmt = dbObj.prepare(`
      SELECT
        COUNT(CASE WHEN embedding_status = 'ready' THEN 1 END) as ready_count,
        COUNT(CASE WHEN embedding_status = 'failed' THEN 1 END) as failed_count,
        COUNT(CASE WHEN embedding_status = 'pending' THEN 1 END) as pending_count
      FROM entities
      WHERE type IN ('Contact', 'Company', 'Email', 'Phone', 'Meeting', 'Note')
    `);

    const statusResult = statusStmt.get() as any;
    const totalGenerated = statusResult.ready_count || 0;
    const totalFailed = statusResult.failed_count || 0;
    const pendingCount = statusResult.pending_count || 0;
    const total = totalGenerated + totalFailed;
    const failureRate = total > 0 ? (totalFailed / total) * 100 : 0;

    return {
      totalGenerated,
      totalFailed,
      failureRate: Math.round(failureRate * 100) / 100,
      pendingCount,
    };
  } catch (error) {
    logger.error('Failed to get embedding metrics', error as Error);
    return {
      totalGenerated: 0,
      totalFailed: 0,
      failureRate: 0,
      pendingCount: 0,
    };
  }
}

export async function getFailedEmbeddings(
  db: DatabaseService,
  entityRepository?: IEntityRepository,
  limit = 100
): Promise<Entity[]> {
  try {
    if (entityRepository) {
      const repoEntities = await entityRepository.getFailedEmbeddings(limit);
      return repoEntities.map((e) => ({
        ...e,
        deleted_at: null,
      })) as unknown as Entity[];
    }

    const stmt = (db as any).db.prepare(`
      SELECT e.*
      FROM entities e
      LEFT JOIN embeddings_errors ee ON e.id = ee.entity_id
      WHERE e.embedding_status = 'failed'
        AND e.is_current = 1
        AND e.type IN ('Contact', 'Company', 'Email', 'Phone', 'Meeting', 'Note')
      ORDER BY COALESCE(ee.attempt_count, 0) ASC, e.created_at DESC
      LIMIT ?
    `);

    const rows = stmt.all(limit) as any[];
    return rows.map((row) => ({
      id: row.id,
      type: row.type,
      name: row.name,
      properties: row.properties ? JSON.parse(row.properties) : null,
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      is_current: row.is_current,
      created_at: row.created_at,
      updated_at: row.updated_at,
      deleted_at: row.deleted_at || null,
      created_by: row.created_by,
      updated_by: row.updated_by,
    }));
  } catch (error) {
    logger.error('Failed to get failed embeddings', error as Error);
    return [];
  }
}

export async function updateEmbeddingStatus(
  db: DatabaseService,
  entityRepository: IEntityRepository | undefined,
  entityId: string,
  status: 'none' | 'pending' | 'ready' | 'failed'
): Promise<void> {
  try {
    if (entityRepository) {
      await entityRepository.updateEmbeddingStatus(entityId, status);
    } else {
      const stmt = (db as any).db.prepare(`
        UPDATE entities SET embedding_status = ?, updated_at = ? WHERE id = ?
      `);
      stmt.run(status, new Date().toISOString(), entityId);
    }
    logger.debug('Embedding status updated', { entityId, status });
  } catch (error) {
    logger.error('Failed to update embedding status', {
      error: error as Error,
      entityId,
      status,
    });
  }
}

export async function trackEmbeddingError(
  db: DatabaseService,
  entityRepository: IEntityRepository | undefined,
  entityId: string,
  entityType: EntityType,
  error: Error
): Promise<void> {
  try {
    if (entityRepository) {
      await entityRepository.trackEmbeddingError(entityId, entityType, {
        message: error.message,
        stack: error.stack,
      });
      logger.debug('Embedding error tracked via repository', {
        entityId,
        entityType,
      });
      return;
    }

    const dbObj = (db as any).db;
    const existingStmt = dbObj.prepare(`
      SELECT id, attempt_count FROM embeddings_errors WHERE entity_id = ?
    `);
    const existing = existingStmt.get(entityId) as any;

    if (existing) {
      const updateStmt = dbObj.prepare(`
        UPDATE embeddings_errors
        SET error_message = ?,
            error_stack = ?,
            attempt_count = ?,
            last_attempt_at = CURRENT_TIMESTAMP
        WHERE entity_id = ?
      `);
      updateStmt.run(
        error.message,
        error.stack || null,
        existing.attempt_count + 1,
        entityId
      );
    } else {
      const insertStmt = dbObj.prepare(`
        INSERT INTO embeddings_errors (
          id, entity_id, entity_type, error_message, error_stack,
          attempt_count, created_at, last_attempt_at
        ) VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
      `);
      const errorId = `emb-err-${entityId}-${Date.now()}`;
      insertStmt.run(
        errorId,
        entityId,
        entityType,
        error.message,
        error.stack || null
      );
    }

    logger.debug('Embedding error tracked via fallback', {
      entityId,
      entityType,
    });
  } catch (trackError) {
    logger.error('Failed to track embedding error', {
      error: trackError as Error,
      entityId,
      entityType,
      originalError: error.message,
    });
  }
}

export async function retryFailedEmbeddings(
  failedEntities: Entity[],
  queueEmbeddingGeneration: (entity: Entity, priority: 'low') => Promise<void>
): Promise<{ attempted: number; succeeded: number; failed: number }> {
  const result = { attempted: failedEntities.length, succeeded: 0, failed: 0 };
  logger.info('Retrying failed embeddings', { count: failedEntities.length });
  for (const entity of failedEntities) {
    try {
      await queueEmbeddingGeneration(entity, 'low');
      result.succeeded++;
    } catch (error) {
      logger.error('Failed to queue embedding retry', {
        error: error as Error,
        entityId: entity.id,
      });
      result.failed++;
    }
  }
  logger.info('Failed embeddings retry completed', result);
  return result;
}
