// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityLifecycleService - Entity Delete/Restore Operations
 *
 * Responsibilities:
 * - Soft deletion with cascade
 * - Cascade impact calculation
 * - Entity restoration (undo)
 */

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { v4 as uuidv4, validate as uuidValidate } from 'uuid';
import type { DeleteEntityResult } from '../../../types/kg';
import type { EntityCacheService } from '../cache/EntityCacheService';
import type { TransactionManager } from '../TransactionManager';
import { EntityEmbeddingRepository } from '../../../repositories/entity/EntityEmbeddingRepository';
import { GAP_DISPOSITION_OBSERVATION_TYPE } from '../../../repositories/ObservationRepository';

export interface EntityLifecycleOptions {
  userId?: string;
}

export class EntityLifecycleService extends BaseServiceDB {
  /**
   * Cheap, absence-tolerant handle used only to keep vec_entities.is_current
   * in step with entities.is_current after soft-delete/restore (contract
   * §B3b index hygiene). EntityEmbeddingRepository wraps nothing but `db`,
   * so instantiating a private instance here — rather than threading it
   * through more constructors — is the least invasive DI path.
   */
  private readonly embeddingRepo: EntityEmbeddingRepository;

  constructor(
    db: IDatabaseAccess,
    private readonly transactionManager: TransactionManager,
    private readonly cacheService?: EntityCacheService
  ) {
    super('EntityLifecycleService', db as any);
    this.embeddingRepo = new EntityEmbeddingRepository(db);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Soft delete entity with cascade
   *
   * Cascades soft-delete to:
   * - All relations where this entity is from_entity_id or to_entity_id
   * - All observations attached to this entity
   *
   * Returns cascade counts for undo capability and audit logging.
   */
  async delete(
    id: string,
    options?: EntityLifecycleOptions
  ): Promise<ServiceResult<DeleteEntityResult>> {
    return safeExecute(
      async () => {
        if (!uuidValidate(id)) {
          throw new Error(`Invalid entity id: ${id}`);
        }

        const now = new Date().toISOString();

        // All operations inside transaction to prevent TOCTOU race condition
        const { relationCount, observationCount } =
          this.transactionManager.withTransactionSync(() => {
            const entityResult = this.executeStatement(
              `UPDATE entities
               SET deleted_at = ?, is_current = 0, valid_to = ?, updated_at = ?, updated_by = ?
               WHERE id = ? AND deleted_at IS NULL`,
              [now, now, now, options?.userId || null, id]
            );

            // Entity not found or already deleted - checked atomically inside transaction
            if (entityResult.changes === 0) {
              throw new Error(`Entity ${id} not found or already deleted`);
            }

            // Cascade delete relations
            const relationResult = this.executeStatement(
              `UPDATE relations
               SET deleted_at = ?, is_current = 0, valid_to = ?, updated_at = ?
               WHERE (from_entity_id = ? OR to_entity_id = ?) AND deleted_at IS NULL`,
              [now, now, now, id, id]
            );

            // Count observations that will be affected (for informational purposes)
            // Note: Observations table uses ON DELETE CASCADE - they are NOT soft-deleted.
            // They are immutable audit records that only get deleted when entity is hard-deleted.
            // For soft-delete, we just count them but don't modify them.
            // When entity is restored via undo, observations remain intact.
            // Gap dispositions (Story 49.4) are UI state, not data the user
            // would lose, so the delete impact leaves them out.
            const observationCountResult = this.executeQuery<{ count: number }>(
              `SELECT COUNT(*) as count FROM observations
               WHERE entity_id = ? AND observation_type != ?`,
              [id, GAP_DISPOSITION_OBSERVATION_TYPE]
            );

            return {
              relationCount: relationResult.changes,
              observationCount: observationCountResult?.[0]?.count ?? 0,
            };
          });

        // Index hygiene (contract §B3b): keep vec_entities.is_current in
        // step with the entity. No-op if the entity was never embedded/
        // synced, or if vec_entities/sqlite-vec is unavailable.
        this.embeddingRepo.syncVecCurrentFlag(id);

        // Invalidate cache
        this.invalidateCache(id);

        // Generate restore token for undo capability
        const restoreToken = uuidv4();

        return {
          deleted: true,
          entityId: id,
          deletedAt: now,
          cascadeCounts: {
            relations: relationCount,
            observations: observationCount,
          },
          restoreToken,
        };
      },
      {
        service: this.serviceName,
        operation: 'delete',
      }
    );
  }

  /**
   * Get cascade impact for delete confirmation dialog
   *
   * Returns counts of relations and observations that would be deleted.
   */
  async getCascadeImpact(
    id: string
  ): Promise<
    ServiceResult<{ relationCount: number; observationCount: number }>
  > {
    return safeExecute(
      async () => {
        if (!uuidValidate(id)) {
          throw new Error(`Invalid entity id: ${id}`);
        }

        // Count relations
        const relationRows = this.executeQuery<{ count: number }>(
          `SELECT COUNT(*) as count
           FROM relations
           WHERE (from_entity_id = ? OR to_entity_id = ?)
             AND is_current = 1
             AND deleted_at IS NULL`,
          [id, id]
        );
        const relationCount = relationRows?.[0]?.count ?? 0;

        // Count observations (audit records, not soft-deleted with entity)
        // Note: Observations remain intact during soft-delete; they use ON DELETE CASCADE
        // only for hard deletes.
        const observationRows = this.executeQuery<{ count: number }>(
          `SELECT COUNT(*) as count
           FROM observations
           WHERE entity_id = ? AND observation_type != ?`,
          [id, GAP_DISPOSITION_OBSERVATION_TYPE]
        );
        const observationCount = observationRows?.[0]?.count ?? 0;

        return {
          relationCount,
          observationCount,
        };
      },
      {
        service: this.serviceName,
        operation: 'getCascadeImpact',
      }
    );
  }

  /**
   * Restore a soft-deleted entity and its cascaded data
   *
   * Restores:
   * - The entity itself
   * - Relations that were deleted at the same timestamp
   *
   * Note: Observations are NOT restored because they are immutable audit records
   * that don't get soft-deleted. They remain intact when entity is soft-deleted
   * and are only removed on hard delete via ON DELETE CASCADE.
   *
   * Used for undo functionality within the 10-second window.
   */
  async restore(
    id: string,
    deletedAt: string,
    options?: EntityLifecycleOptions
  ): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        if (!uuidValidate(id)) {
          throw new Error(`Invalid entity id: ${id}`);
        }

        const now = new Date().toISOString();

        this.transactionManager.withTransactionSync(() => {
          // Restore entity
          const entityResult = this.executeStatement(
            `UPDATE entities
             SET is_current = 1, valid_to = NULL, deleted_at = NULL, updated_at = ?, updated_by = ?
             WHERE id = ? AND is_current = 0 AND valid_to = ?`,
            [now, options?.userId || null, id, deletedAt]
          );

          if (entityResult.changes === 0) {
            throw new Error(`Entity ${id} not found or already restored`);
          }

          // Restore relations that were deleted at the same timestamp
          this.executeStatement(
            `UPDATE relations
             SET is_current = 1, valid_to = NULL, deleted_at = NULL, updated_at = ?
             WHERE (from_entity_id = ? OR to_entity_id = ?)
             AND is_current = 0
             AND valid_to = ?
             AND deleted_at = ?`,
            [now, id, id, deletedAt, deletedAt]
          );
        });

        // Index hygiene (contract §B3b): keep vec_entities.is_current in
        // step with the entity.
        this.embeddingRepo.syncVecCurrentFlag(id);

        // Invalidate cache to ensure fresh data is fetched after restore
        this.invalidateCache(id);

        // Observations are immutable audit records - they remain intact during soft-delete
        // No restoration needed since they were never modified

        return true;
      },
      {
        service: this.serviceName,
        operation: 'restore',
      }
    );
  }

  /**
   * Restore the most-recently soft-deleted row for an entity by ID alone,
   * without requiring the caller to know the exact `deletedAt` timestamp.
   *
   * Used by undo flows (e.g. MergeSnapshotService) where we know an entity
   * was just soft-deleted but don't have its lifecycle metadata in hand.
   * Looks up the latest is_current=0 history row and delegates to restore().
   *
   * Restoration cascades to relations soft-deleted at the same timestamp
   * (existing restore() behavior).
   */
  async restoreSoftDeletedById(
    id: string,
    options?: EntityLifecycleOptions
  ): Promise<ServiceResult<boolean>> {
    if (!uuidValidate(id)) {
      return {
        success: false,
        error: `Invalid entity id: ${id}`,
      };
    }
    const rows = this.executeQuery<{ valid_to: string | null }>(
      `SELECT valid_to FROM entities
       WHERE id = ? AND is_current = 0 AND valid_to IS NOT NULL
       ORDER BY valid_to DESC
       LIMIT 1`,
      [id]
    );
    const validTo = rows[0]?.valid_to;
    if (!validTo) {
      return {
        success: false,
        error: `No soft-deleted history row found for entity ${id}`,
      };
    }
    return await this.restore(id, validTo, options);
  }

  /**
   * Invalidate cache for entity
   */
  private invalidateCache(id: string): void {
    if (this.cacheService) {
      this.cacheService.deleteFromCache(id);
    }
  }
}
