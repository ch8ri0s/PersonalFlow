// SPDX-License-Identifier: EUPL-1.2
/**
 * EntityCRUDFacade - Backward Compatibility Layer for CRUD Operations
 *
 * Maintains the same API as the original EntityCRUDService while delegating
 * to specialized services following SOLID principles.
 *
 * This facade allows gradual migration without breaking existing code.
 *
 * Delegates to:
 * - EntityCreateService: Entity creation with validation and duplicate detection
 * - EntityReadService: Entity retrieval and existence checks
 * - EntityUpdateService: Entity updates with property merging
 * - EntityLifecycleService: Soft deletion and restoration
 */

import { BaseService } from '../../BaseService';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import type { IDatabaseAccess } from '../../../types/IDatabaseAccess';
import type {
  Entity,
  EntityType,
  EntityCreateData,
  EntityUpdateData,
  EntityWithRelations,
  DeleteEntityResult,
} from '../../../types/kg';
import {
  EntityCreateService,
  type EntityCreateOptions,
} from './EntityCreateService';
import { EntityReadService } from './EntityReadService';
import {
  EntityUpdateService,
  type EntityUpdateOptions,
} from './EntityUpdateService';
import {
  EntityLifecycleService,
  type EntityLifecycleOptions,
} from './EntityLifecycleService';

export class EntityCRUDFacade extends BaseService {
  constructor(
    db: IDatabaseAccess,
    private readonly createService: EntityCreateService,
    private readonly readService: EntityReadService,
    private readonly updateService: EntityUpdateService,
    private readonly lifecycleService: EntityLifecycleService
  ) {
    super('EntityCRUDFacade', db as any);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required - specialized services are already initialized
  }

  // ==================== Create Operations ====================

  /**
   * Create new entity
   */
  async create(
    type: EntityType,
    data: EntityCreateData,
    options?: EntityCreateOptions
  ): Promise<ServiceResult<Entity>> {
    return this.createService.create(type, data, options);
  }

  // ==================== Read Operations ====================

  /**
   * Get entity by ID
   */
  async getById(id: string): Promise<ServiceResult<Entity | null>> {
    return this.readService.getById(id);
  }

  /**
   * Check if entity exists
   */
  async exists(id: string): Promise<ServiceResult<boolean>> {
    return this.readService.exists(id);
  }

  /**
   * Get entity with relations
   */
  async getWithRelations(
    id: string
  ): Promise<ServiceResult<EntityWithRelations>> {
    return this.readService.getWithRelations(id);
  }

  // ==================== Update Operations ====================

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
    return this.updateService.update(id, updates, options);
  }

  /**
   * Story 55.1: stamp `last_verified_at` via the dedicated write path.
   * Separate from `update()` so the verification timestamp never rides the
   * generic update SET clause (which would bump `updated_at`).
   */
  markVerified(id: string, at: string): boolean {
    return this.updateService.markVerified(id, at);
  }

  // ==================== Lifecycle Operations ====================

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
    return this.lifecycleService.delete(id, options);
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
    return this.lifecycleService.getCascadeImpact(id);
  }

  /**
   * Restore a soft-deleted entity and its cascaded data
   *
   * Restores:
   * - The entity itself
   * - Relations that were deleted at the same timestamp
   *
   * Used for undo functionality within the 10-second window.
   */
  async restore(
    id: string,
    deletedAt: string,
    options?: EntityLifecycleOptions
  ): Promise<ServiceResult<boolean>> {
    return this.lifecycleService.restore(id, deletedAt, options);
  }

  /**
   * Restore the most-recently soft-deleted row for an entity by ID alone.
   * See EntityLifecycleService.restoreSoftDeletedById for details.
   */
  async restoreSoftDeletedById(
    id: string,
    options?: EntityLifecycleOptions
  ): Promise<ServiceResult<boolean>> {
    return this.lifecycleService.restoreSoftDeletedById(id, options);
  }
}

/**
 * Export facade as EntityCRUDService for backward compatibility
 * This allows existing code to import { EntityCRUDService } from './EntityCRUDFacade'
 */
export { EntityCRUDFacade as EntityCRUDService };
