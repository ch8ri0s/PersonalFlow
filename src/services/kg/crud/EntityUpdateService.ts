// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityUpdateService - Entity Update Operations
 *
 * Responsibilities:
 * - Entity updates with property merging
 * - TOCTOU-safe updates via transactions
 */

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import { safeExecute } from '../../../utils/modernErrorHandling';
import type { Entity, EntityUpdateData } from '../../../types/kg';
import type { EntityValidationService } from '../validation/EntityValidationService';
import type { EntityCacheService } from '../cache/EntityCacheService';
import type { TransactionManager } from '../TransactionManager';
import { writeEntityWithAudit } from '../audit/EntityAuditWriter';
import type { FieldUpdateSource } from '../../../types/kg/fieldUpdate.types';

export interface EntityUpdateOptions {
  userId?: string;
  /** Who caused the write, recorded on `field_update` observations (default 'system'). */
  source?: FieldUpdateSource;
}

export class EntityUpdateService extends BaseServiceDB {
  constructor(
    db: IDatabaseAccess,
    private readonly validationService: EntityValidationService,
    private readonly transactionManager: TransactionManager,
    private readonly cacheService?: EntityCacheService
  ) {
    super('EntityUpdateService', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Update entity
   *
   * Read and update are wrapped in a transaction to prevent TOCTOU race conditions.
   */
  async update(
    id: string,
    updates: EntityUpdateData,
    options?: EntityUpdateOptions
  ): Promise<ServiceResult<Entity>> {
    return safeExecute(
      async () => {
        // Wrap read + update in transaction to prevent TOCTOU race condition
        const updatedEntity = this.transactionManager.withTransactionSync(
          () => {
            // Read entity inside transaction
            const rows = this.executeQuery<Entity>(
              `SELECT * FROM entities WHERE id = ? AND deleted_at IS NULL`,
              [id]
            );

            if (!rows || rows.length === 0) {
              throw new Error(`Entity ${id} not found`);
            }

            const existing = rows[0];
            if (typeof existing.properties === 'string') {
              existing.properties = JSON.parse(existing.properties as string);
            }

            const mergedProperties = this.mergeProperties(existing, updates);
            const updatedName = this.getUpdatedName(
              existing,
              updates,
              mergedProperties
            );

            return this.performUpdate(id, existing, {
              updates,
              mergedProperties,
              updatedName,
              options,
            });
          }
        );

        this.invalidateCache(id);

        return updatedEntity;
      },
      {
        service: this.serviceName,
        operation: 'update',
      }
    );
  }

  /**
   * Merge properties from existing and updates
   */
  private mergeProperties(
    existing: Entity,
    updates: EntityUpdateData
  ): Record<string, unknown> {
    return this.validationService.mergeEntityData(
      existing.properties || {},
      updates.properties || {}
    );
  }

  /**
   * Get updated name from updates or extracted from properties
   */
  private getUpdatedName(
    existing: Entity,
    updates: EntityUpdateData,
    mergedProperties: Record<string, unknown>
  ): string {
    return (
      updates.name ||
      this.validationService.extractEntityName(existing.type, mergedProperties)
    );
  }

  /**
   * Perform the database update and return the updated entity.
   *
   * Story 40.2: the UPDATE runs through writeEntityWithAudit, which adds one
   * `field_update` observation per changed property in this same
   * transaction (ADR-0048).
   */
  private performUpdate(
    id: string,
    existing: Entity,
    updateData: {
      updates: EntityUpdateData;
      mergedProperties: Record<string, unknown>;
      updatedName: string;
      options?: EntityUpdateOptions;
    }
  ): Entity {
    const { updates, mergedProperties, updatedName, options } = updateData;
    const now = new Date().toISOString();

    writeEntityWithAudit(this.db as IDatabaseAccess, {
      entityId: id,
      entityType: existing.type,
      before: (existing.properties || {}) as Record<string, unknown>,
      after: mergedProperties,
      source: options?.source ?? 'system',
      update: {
        sql: `UPDATE entities
       SET properties = ?, name = ?, confidence = ?, updated_at = ?, updated_by = ?
       WHERE id = ? AND deleted_at IS NULL`,
        params: [
          JSON.stringify(mergedProperties),
          updatedName,
          updates.confidence !== undefined
            ? updates.confidence
            : existing.confidence,
          now,
          options?.userId || null,
          id,
        ],
      },
    });

    return {
      ...existing,
      name: updatedName,
      properties: mergedProperties,
      confidence:
        updates.confidence !== undefined
          ? updates.confidence
          : existing.confidence,
      updated_at: now,
      updated_by: options?.userId,
    };
  }

  /**
   * Story 55.1: dedicated verification-timestamp write path.
   *
   * Writes ONLY `last_verified_at` — deliberately kept out of the generic
   * update SET clause (`performUpdate`, which stamps `updated_at`). This is the
   * structural guarantee that a real verification event moves
   * `last_verified_at` while leaving `updated_at` untouched, and vice-versa.
   * The only runtime writer of the column.
   *
   * @returns true if a live entity row was stamped, false if none matched.
   */
  markVerified(id: string, at: string): boolean {
    const result = this.executeStatement(
      `UPDATE entities
       SET last_verified_at = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [at, id]
    );
    if (result.changes > 0) {
      this.invalidateCache(id);
    }
    return result.changes > 0;
  }

  /**
   * Invalidate cache for entity
   */
  invalidateCache(id: string): void {
    if (this.cacheService) {
      this.cacheService.deleteFromCache(id);
    }
  }
}
