// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity embedding sub-repository — owns embedding read/write +
 * status tracking + retry-eligibility queries against the
 * `entities` table. Composed by `EntityRepositoryFacade`. Phase 2.7
 * split.
 */

import { setImmediate } from 'node:timers';
import { BaseEntitySliceRepository } from './BaseEntitySliceRepository';
import type { Entity } from '../../types/kg/entity.types';
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { mapRowToEntity } from '../helpers/EntityMapperHelper';
import * as EmbeddingHelper from '../helpers/EntityEmbeddingHelper';

/** Xenova/all-MiniLM-L6-v2 embedding dimensionality (see CLAUDE.md AI/LLM section). */
const VEC_EMBEDDING_DIMENSIONS = 384;
/**
 * float32 = 4 bytes/dim — the exact BLOB length vec_entities.embedding accepts.
 * Exported so RepositoryManager's cheap "is backfill needed?" COUNT probe can
 * reuse the same "eligible" definition without duplicating the magic number.
 */
export const VEC_EMBEDDING_BYTES = VEC_EMBEDDING_DIMENSIONS * 4;

/** Rows migrated per INSERT...SELECT batch inside backfillVecEntities(). */
const BACKFILL_CHUNK_SIZE = 500;

export class EntityEmbeddingRepository extends BaseEntitySliceRepository {
  constructor(db: IDatabaseAccess) {
    super(db, 'entities');
  }

  /**
   * Sync one entity's row into `vec_entities` — idempotent DELETE-then-INSERT
   * keyed on entity_id (contract §A5 §B3b). This is the ONLY method in src/
   * permitted to mutate vec_entities directly; enforced by
   * tests/unit/architecture/vec-entities-write-discipline.test.ts.
   *
   * Looks up the entity's current `is_current` flag directly (rather than
   * trusting a caller-supplied flag) so a write against an already
   * soft-deleted entity — e.g. via updateEmbeddingFull, whose UPDATE has no
   * is_current guard — never re-adds it to the KNN index (S13 invariant).
   *
   * Guards for vec_entities/sqlite-vec being unavailable (older platform, or
   * a database that hasn't applied migration 20260520000000 yet) by
   * swallowing the error: the entities.embedding BLOB write — the caller's
   * actual job — must never fail because the vector projection is missing.
   */
  private syncVecEntityRow(id: string, embedding: Buffer | null): void {
    try {
      const rawDb = this.db.db;
      rawDb.prepare('DELETE FROM vec_entities WHERE entity_id = ?').run(id);

      if (!embedding || embedding.length !== VEC_EMBEDDING_BYTES) {
        return;
      }

      if (this.getLiveIsCurrent(id) === 1) {
        rawDb
          .prepare(
            'INSERT INTO vec_entities(entity_id, embedding, is_current) VALUES (?, ?, ?)'
          )
          .run(id, embedding, BigInt(1));
      }
    } catch {
      // vec_entities table or sqlite-vec extension unavailable — no-op.
      // Non-vector platforms/builds continue to work; semantic search
      // falls back to FTS (RepositoryManager.getVectorRepository() is null).
    }
  }

  /**
   * Look up an entity's live `is_current` flag directly off `entities` —
   * shared by {@link syncVecEntityRow} (embedding writes) and
   * {@link syncVecCurrentFlag} (soft-delete/restore writes) so both never
   * trust a caller-supplied flag that could be stale by the time it's read.
   * Returns `undefined` when the entity row doesn't exist.
   */
  private getLiveIsCurrent(id: string): number | undefined {
    const rawDb = this.db.db;
    const entityRow = rawDb
      .prepare('SELECT is_current FROM entities WHERE id = ?')
      .get(id) as { is_current: number } | undefined;
    return entityRow?.is_current;
  }

  /**
   * Sync an entity's `is_current` flag into its existing `vec_entities` row
   * — the lightweight counterpart to {@link syncVecEntityRow} for
   * soft-delete/restore writers (`EntityCRUDRepository.softDelete/restore`,
   * `EntityLifecycleService.delete/restore`, `EntityBatchService`'s cascade
   * delete) that flip `entities.is_current` without rewriting the embedding
   * BLOB itself. Keeping the vec-side flag current is index hygiene only —
   * `SqliteVecRepository.searchSimilar()` already re-joins `entities` and
   * re-checks `is_current` on every read, so a lagging flag here can never
   * leak a soft-deleted entity into KNN results (contract §B3b, S13).
   *
   * Looks up the live flag directly off `entities` (never trusts a
   * caller-supplied value) and applies a plain UPDATE against the row
   * already in `vec_entities`. Deliberately does NOT insert: if the entity
   * has no vec_entities row yet (no embedding has ever been synced), there
   * is nothing to keep in sync — cheap and absence-tolerant. No-ops
   * entirely (including when the entity itself no longer exists) when
   * vec_entities/sqlite-vec is unavailable or the lookup fails.
   *
   * Public: this is the one sanctioned way for callers outside this file to
   * touch vec_entities, preserving the write-discipline architecture gate
   * (tests/unit/architecture/vec-entities-write-discipline.test.ts) while
   * still letting soft-delete/restore code keep the index current.
   */
  syncVecCurrentFlag(entityId: string): void {
    try {
      const isCurrent = this.getLiveIsCurrent(entityId);
      if (isCurrent === undefined) return;

      this.db.db
        .prepare('UPDATE vec_entities SET is_current = ? WHERE entity_id = ?')
        .run(BigInt(isCurrent), entityId);
    } catch {
      // vec_entities table or sqlite-vec extension unavailable — no-op.
      // Reads are already immune to a stale vec-side flag (see doc comment).
    }
  }

  /**
   * One-time bulk backfill of vec_entities from existing entities.embedding
   * BLOBs. Called by RepositoryManager.initialize() when vector search
   * becomes available, so upgrading users don't have to wait for their
   * embeddings to be rewritten before semantic search starts returning
   * results.
   *
   * Idempotent — only inserts entity_ids not already present in
   * vec_entities — so it is safe to call on every app startup. Skips rows
   * whose embedding length doesn't match VEC_EMBEDDING_BYTES (defensive:
   * guards against legacy/corrupt BLOBs of a different dimension). No-ops
   * entirely if vec_entities/sqlite-vec is unavailable.
   *
   * Chunked: runs the INSERT...SELECT in batches of BACKFILL_CHUNK_SIZE
   * rows (rather than one statement covering the whole table) and yields
   * to the event loop between batches, so a large first-run backfill on an
   * upgrading user's existing entity population doesn't block app startup
   * for the duration of a single long-running statement. Each batch is
   * still idempotent on its own (same NOT IN guard), so the loop is safe to
   * interrupt/retry.
   */
  async backfillVecEntities(): Promise<{ inserted: number; skipped: number }> {
    try {
      const rawDb = this.db.db;

      const eligible = rawDb
        .prepare(
          `SELECT COUNT(*) as c FROM entities
           WHERE embedding IS NOT NULL AND is_current = 1`
        )
        .get() as { c: number };

      const insertBatch = rawDb.prepare(
        `INSERT INTO vec_entities(entity_id, embedding, is_current)
         SELECT id, embedding, is_current FROM entities
         WHERE embedding IS NOT NULL
           AND is_current = 1
           AND LENGTH(embedding) = ?
           AND id NOT IN (SELECT entity_id FROM vec_entities)
         LIMIT ?`
      );

      let totalInserted = 0;
      for (;;) {
        const result = insertBatch.run(VEC_EMBEDDING_BYTES, BACKFILL_CHUNK_SIZE);
        totalInserted += result.changes;
        if (result.changes < BACKFILL_CHUNK_SIZE) break;
        // Yield to the event loop between batches — see doc comment above.
        await new Promise<void>((resolve) => setImmediate(resolve));
      }

      return {
        inserted: totalInserted,
        skipped: Math.max(eligible.c - totalInserted, 0),
      };
    } catch {
      // vec_entities table or sqlite-vec extension unavailable — no-op.
      return { inserted: 0, skipped: 0 };
    }
  }

  /** Synchronous embedding update for use within transactions */
  updateEmbeddingSync(id: string, embedding: Buffer): boolean {
    const sql = `
      UPDATE entities
      SET embedding = ?, updated_at = ?
      WHERE id = ? AND is_current = 1
    `;

    const result = this.executeStatement(sql, [
      embedding,
      new Date().toISOString(),
      id,
    ]);
    const success = result.changes > 0;
    if (success) {
      this.syncVecEntityRow(id, embedding);
    }
    return success;
  }

  /**
   * Async wrapper for backwards compatibility
   */
  async updateEmbedding(id: string, embedding: Buffer): Promise<boolean> {
    return this.updateEmbeddingSync(id, embedding);
  }

  /**
   * Batch update embeddings within a single atomic transaction
   */
  async batchUpdateEmbeddings(
    updates: Array<{ id: string; embedding: Buffer }>
  ): Promise<number> {
    if (updates.length === 0) return 0;

    return this.transaction(() => {
      let totalUpdated = 0;

      for (const update of updates) {
        const success = this.updateEmbeddingSync(update.id, update.embedding);
        if (success) totalUpdated++;
      }

      return totalUpdated;
    });
  }

  /**
   * Update all embedding-related fields on an entity.
   * Used by TransformersService which sets model, version, dimensions, and timestamp.
   */
  updateEmbeddingFull(
    id: string,
    data: {
      embedding: Buffer;
      embeddingModel: string;
      embeddingVersion: string;
      embeddingDimensions: number;
    }
  ): boolean {
    const sql = `
      UPDATE entities
      SET embedding = ?,
          embedding_model = ?,
          embedding_version = ?,
          embedding_generated_at = CURRENT_TIMESTAMP,
          embedding_dimensions = ?,
          updated_at = ?
      WHERE id = ?
    `;
    const result = this.executeStatement(sql, [
      data.embedding,
      data.embeddingModel,
      data.embeddingVersion,
      data.embeddingDimensions,
      new Date().toISOString(),
      id,
    ]);
    const success = result.changes > 0;
    if (success) {
      this.syncVecEntityRow(id, data.embedding);
    }
    return success;
  }

  /**
   * Find entities that have embeddings, returning raw embedding data.
   * Used by TransformersService.findSimilar() for vector comparison.
   */
  findWithEmbeddings(): Array<{
    id: string;
    embedding: Buffer;
    embedding_dimensions: number;
  }> {
    const sql = `
      SELECT id, embedding, embedding_dimensions
      FROM entities
      WHERE embedding IS NOT NULL AND is_current = 1
    `;
    return this.executeQuery<{
      id: string;
      embedding: Buffer;
      embedding_dimensions: number;
    }>(sql);
  }

  /**
   * Find entities lacking an embedding that are eligible for (re-)generation.
   * Excludes entities whose embedding_status is 'pending', 'ready', or
   * 'failed' so backfill loops (Story 45.5) are idempotent across app
   * restarts: pending = already enqueued, ready = somehow has a non-NULL
   * status without a BLOB (defensive), failed = exhausted retries (do not
   * retry storms on a broken model).
   */
  async findWithoutEmbeddings(
    type?: string,
    limit: number = 100
  ): Promise<Entity[]> {
    const whereConditions = [
      'is_current = 1',
      'embedding IS NULL',
      "(embedding_status IS NULL OR embedding_status NOT IN ('pending','ready','failed'))",
    ];
    const params: any[] = [];

    if (type) {
      whereConditions.push('type = ?');
      params.push(type);
    }

    const sql = `
      SELECT * FROM entities
      WHERE ${whereConditions.join(' AND ')}
      ORDER BY created_at ASC
      LIMIT ?
    `;

    params.push(limit);
    const rows = this.executeQuery<any>(sql, params);
    return rows.map((row) => mapRowToEntity(row));
  }

  /**
   * Find entities that need embeddings based on `embedding_status`
   * (NULL / 'none' / 'pending' / 'failed').
   *
   * Status-based counterpart to {@link findWithoutEmbeddings} (which is
   * BLOB-based: `embedding IS NULL`). Preserves the exact semantics of
   * the legacy EmbeddingService inline query that this consolidates:
   * filters on `deleted_at IS NULL` (NOT `is_current = 1`), selects only
   * id/type/properties, and orders by `created_at DESC`. When
   * `includeRetries` is false, only NULL/'none' rows are returned;
   * otherwise 'pending'/'failed' are included as well. 'ready' rows are
   * always excluded.
   */
  async findNeedingEmbeddings(
    options: {
      entityTypes?: string[];
      limit?: number;
      includeRetries?: boolean;
    } = {}
  ): Promise<Entity[]> {
    const {
      entityTypes = ['Contact', 'Company'],
      limit = 100,
      includeRetries = true,
    } = options;

    const statusCondition = includeRetries
      ? "embedding_status IS NULL OR embedding_status IN ('none', 'pending', 'failed')"
      : "embedding_status IS NULL OR embedding_status = 'none'";

    const typeCondition =
      entityTypes.length > 0
        ? `AND type IN (${entityTypes.map(() => '?').join(', ')})`
        : '';

    const sql = `
      SELECT id, type, properties
      FROM entities
      WHERE deleted_at IS NULL
        AND (${statusCondition})
        ${typeCondition}
      ORDER BY created_at DESC
      LIMIT ?
    `;

    const params = entityTypes.length > 0 ? [...entityTypes, limit] : [limit];
    const rows = this.executeQuery<any>(sql, params);

    return rows.map((row) => mapRowToEntity(row));
  }

  /**
   * Aggregate embedding coverage counts for the given entity types.
   *
   * Returns raw counts mapped from the snake_case SQL aliases to
   * camelCase (with_embeddings → withEmbeddings) per the SQL/service
   * boundary convention. Filters on `deleted_at IS NULL`. The derived
   * `coverage` percentage stays in the service layer.
   */
  async getEmbeddingCoverage(entityTypes: string[]): Promise<{
    total: number;
    withEmbeddings: number;
    pending: number;
    failed: number;
    none: number;
  }> {
    const typeCondition =
      entityTypes.length > 0
        ? `AND type IN (${entityTypes.map(() => '?').join(', ')})`
        : '';

    const sql = `
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN embedding_status = 'ready' THEN 1 ELSE 0 END) as with_embeddings,
        SUM(CASE WHEN embedding_status = 'pending' THEN 1 ELSE 0 END) as pending,
        SUM(CASE WHEN embedding_status = 'failed' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN embedding_status IS NULL OR embedding_status = 'none' THEN 1 ELSE 0 END) as none
      FROM entities
      WHERE deleted_at IS NULL
        ${typeCondition}
    `;

    const row = this.executeQueryOne<{
      total: number;
      with_embeddings: number;
      pending: number;
      failed: number;
      none: number;
    }>(sql, entityTypes.length > 0 ? [...entityTypes] : []) ?? {
      total: 0,
      with_embeddings: 0,
      pending: 0,
      failed: 0,
      none: 0,
    };

    return {
      total: row.total || 0,
      withEmbeddings: row.with_embeddings || 0,
      pending: row.pending || 0,
      failed: row.failed || 0,
      none: row.none || 0,
    };
  }

  /**
   * Update embedding status for an entity
   * Part of Phase 1B: Embedding status tracking
   */
  async updateEmbeddingStatus(
    id: string,
    status: 'none' | 'pending' | 'ready' | 'failed'
  ): Promise<boolean> {
    return EmbeddingHelper.updateEmbeddingStatus(this.db, id, status);
  }

  /**
   * Track embedding generation error
   * Part of Phase 1B: Error tracking and observability
   */
  async trackEmbeddingError(
    entityId: string,
    entityType: string,
    error: { message: string; stack?: string },
    attemptCount: number = 1
  ): Promise<void> {
    EmbeddingHelper.trackEmbeddingError(
      this.db,
      entityId,
      entityType,
      error,
      attemptCount
    );
  }

  /**
   * Get embedding metrics for monitoring
   * Part of Phase 1B: Observability
   */
  async getEmbeddingMetrics(): Promise<{
    totalGenerated: number;
    totalFailed: number;
    failureRate: number;
    pendingCount: number;
  }> {
    return EmbeddingHelper.getEmbeddingMetrics(this.db);
  }

  /**
   * Get entities with failed embeddings for retry
   * Part of Phase 1B: Retry mechanism
   */
  async getFailedEmbeddings(limit: number = 100): Promise<Entity[]> {
    return EmbeddingHelper.getFailedEmbeddings(
      this.db,
      mapRowToEntity.bind(this),
      limit
    );
  }
}
