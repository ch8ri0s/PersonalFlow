// SPDX-License-Identifier: EUPL-1.2
/**
 * Embedding queue helper functions
 * Extracted to reduce file size and complexity
 */

import type { QueuedEmbeddingItem } from '../EntityEmbeddingService';
import type { RateLimiter } from './RateLimiter';
import type { IEntityRepository } from '../../../repositories/interfaces/IEntityRepository';

export async function storeQueuedEmbedding(
  item: QueuedEmbeddingItem,
  embeddingData: { embedding: Float32Array },
  db: {
    db: { prepare: (sql: string) => { run: (...args: unknown[]) => void } };
  },
  entityRepository?: IEntityRepository
): Promise<void> {
  const buffer = Buffer.from(embeddingData.embedding.buffer as ArrayBuffer);
  if (entityRepository) {
    await entityRepository.updateEmbedding(item.entityId, buffer);
  } else {
    const stmt = db.db.prepare(
      `UPDATE entities SET embedding = ?, updated_at = ? WHERE id = ?`
    );
    stmt.run(buffer, new Date().toISOString(), item.entityId);
  }
}

export function getNextQueueItem(
  embeddingQueue: Map<string, QueuedEmbeddingItem>
): QueuedEmbeddingItem | null {
  const items = Array.from(embeddingQueue.values());

  items.sort((a, b) => {
    const priorityOrder = { high: 0, normal: 1, low: 2 };
    const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];

    if (priorityDiff !== 0) return priorityDiff;

    return a.queuedAt.getTime() - b.queuedAt.getTime();
  });

  return items[0] || null;
}

export function calculateRetryDelay(
  attempts: number,
  retryDelayMs: number,
  retryBackoffMultiplier: number
): number {
  return retryDelayMs * Math.pow(retryBackoffMultiplier, attempts - 1);
}

export interface QueueStats {
  queueSize: number;
  activeWorkers: number;
  maxWorkers: number;
  isProcessing: boolean;
  isAvailable: boolean;
  isPaused: boolean;
  rateLimitTokens: number;
  byPriority: { high: number; normal: number; low: number };
  oldestItem?: Date;
}

/** Context for computing queue statistics */
export interface QueueStatsContext {
  embeddingQueue: Map<string, QueuedEmbeddingItem>;
  activeWorkers: number;
  maxWorkers: number;
  isAvailable: boolean;
  isPaused: boolean;
  rateLimiter: RateLimiter;
}

export function computeQueueStats(ctx: QueueStatsContext): QueueStats {
  const {
    embeddingQueue,
    activeWorkers,
    maxWorkers,
    isAvailable,
    isPaused,
    rateLimiter,
  } = ctx;
  const items = Array.from(embeddingQueue.values());
  const byPriority = {
    high: items.filter((i) => i.priority === 'high').length,
    normal: items.filter((i) => i.priority === 'normal').length,
    low: items.filter((i) => i.priority === 'low').length,
  };
  const oldestItem =
    items.length > 0
      ? items.reduce((oldest, item) =>
          item.queuedAt < oldest.queuedAt ? item : oldest
        ).queuedAt
      : undefined;
  return {
    queueSize: embeddingQueue.size,
    activeWorkers,
    maxWorkers,
    isProcessing: activeWorkers > 0,
    isAvailable,
    isPaused,
    rateLimitTokens: rateLimiter.getAvailableTokens(),
    byPriority,
    oldestItem,
  };
}
