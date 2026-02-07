/**
 * EntityCRUDService - Basic CRUD Operations
 *
 * Responsibilities:
 * - Entity creation with validation
 * - Entity retrieval with caching
 * - Entity updates with merging
 * - Soft deletion
 */

import { DatabaseService as BaseServiceDB } from '../../BaseService';
import type { DatabaseService, ServiceResult } from '../../../types/services';
import { safeExecute } from '../../../utils/modernErrorHandling';
import { v4 as uuidv4, validate as uuidValidate } from 'uuid';
import { TransactionManager } from '../TransactionManager';
import type {
  Entity,
  EntityType,
  EntityCreateData,
  EntityUpdateData,
  EntityWithRelations,
  Relation,
  DeleteEntityResult,
} from '../../../types/kg';
import { EntityValidationService } from '../validation/EntityValidationService';
import { EntityCacheService } from '../cache/EntityCacheService';
import type {
  DuplicateSearchService,
  SearchResult,
} from '../search/DuplicateSearchService';

/**
 * Result from createWithDuplicateCheck when duplicates are found
 */
export interface DuplicateCheckCreateResult {
  /** Whether duplicates were found */
  hasDuplicates: boolean;
  /** Created entity (only if no duplicates or skipDuplicateCheck was true) */
  entity?: Entity;
  /** Potential duplicate entities found */
  duplicates?: SearchResult[];
  /** Overall confidence of duplicate detection (0-100) */
  confidence?: number;
}

export class EntityCRUDService extends BaseServiceDB {
  private duplicateSearchService?: DuplicateSearchService;
  private transactionManager: TransactionManager;

  /**
   * Create EntityCRUDService with required dependencies.
   *
   * @param db - Database service for database operations
   * @param validationService - Entity validation service for data validation
   * @param transactionManager - TransactionManager for atomic operations (REQUIRED)
   *        IMPORTANT: Pass the same TransactionManager instance used by other services
   *        (e.g., ContactWorkflowService) to ensure multi-service operations share
   *        the same transaction context. Creating separate instances will break
   *        transaction atomicity across services.
   * @param cacheService - Optional entity cache service
   */
  constructor(
    db: DatabaseService,
    private validationService: EntityValidationService,
    transactionManager: TransactionManager,
    private cacheService?: EntityCacheService
  ) {
    super('EntityCRUDService', db);
    this.transactionManager = transactionManager;
  }

  /**
   * Set duplicate search service for duplicate detection during creation
   * Called after initialization to avoid circular dependency
   */
  setDuplicateSearchService(service: DuplicateSearchService): void {
    this.duplicateSearchService = service;
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Create new entity
   */
  async create(
    type: EntityType,
    data: EntityCreateData,
    options?: {
      userId?: string;
      confidence?: number;
      source?: string;
    }
  ): Promise<ServiceResult<Entity>> {
    return safeExecute(
      async () => {
        // Validate and sanitize
        const validationResult =
          await this.validationService.validateEntityData(type, data);
        if (!validationResult.success || !validationResult.data?.valid) {
          throw new Error(
            validationResult.data?.errors.join(', ') || 'Validation failed'
          );
        }

        const sanitized = this.validationService.sanitizeEntityData(data);
        const name = this.validationService.extractEntityName(type, sanitized);

        // Build and insert entity
        const entity = this.buildEntity(type, name, sanitized, options);
        this.insertEntity(entity);
        this.cacheEntity(entity);

        return entity;
      },
      {
        service: this.serviceName,
        operation: 'create',
      }
    );
  }

  /**
   * Create entity with optional duplicate detection
   * Returns duplicates if found, allowing caller to decide action (skip, merge, or create anyway)
   *
   * @param type - Entity type (Contact, Company, etc.)
   * @param data - Entity data to create
   * @param options - Create options including duplicate check settings
   * @returns Result containing either created entity or duplicate information
   */
  async createWithDuplicateCheck(
    type: EntityType,
    data: EntityCreateData,
    options?: {
      userId?: string;
      confidence?: number;
      source?: string;
      /** Skip duplicate check and create anyway (default: false) */
      skipDuplicateCheck?: boolean;
      /** Similarity threshold for duplicate detection (0-1, default: 0.7) */
      similarityThreshold?: number;
      /** Maximum duplicates to return (default: 5) */
      maxDuplicates?: number;
    }
  ): Promise<ServiceResult<DuplicateCheckCreateResult>> {
    return safeExecute(
      async () => {
        const {
          skipDuplicateCheck = false,
          similarityThreshold = 0.7,
          maxDuplicates = 5,
          ...createOptions
        } = options || {};

        // If duplicate check is skipped or service not available, create directly
        if (skipDuplicateCheck || !this.duplicateSearchService) {
          const createResult = await this.create(type, data, createOptions);
          if (!createResult.success || !createResult.data) {
            throw new Error(createResult.error || 'Failed to create entity');
          }
          return {
            hasDuplicates: false,
            entity: createResult.data,
          };
        }

        // Validate first (same as create method)
        const validationResult =
          await this.validationService.validateEntityData(type, data);
        if (!validationResult.success || !validationResult.data?.valid) {
          throw new Error(
            validationResult.data?.errors.join(', ') || 'Validation failed'
          );
        }

        // Check for duplicates
        const duplicateResult =
          await this.duplicateSearchService.findDuplicates({
            entity_type: type,
            properties: data,
            similarity_threshold: similarityThreshold,
            max_results: maxDuplicates,
          });

        if (
          duplicateResult.success &&
          duplicateResult.data &&
          duplicateResult.data.length > 0
        ) {
          // Duplicates found - return them for caller to handle
          const topDuplicate = duplicateResult.data[0];
          const confidence =
            (topDuplicate.similarity || topDuplicate.score || 0) * 100;

          return {
            hasDuplicates: true,
            duplicates: duplicateResult.data,
            confidence,
          };
        }

        // No duplicates found - proceed with creation
        const createResult = await this.create(type, data, createOptions);
        if (!createResult.success || !createResult.data) {
          throw new Error(createResult.error || 'Failed to create entity');
        }

        return {
          hasDuplicates: false,
          entity: createResult.data,
        };
      },
      {
        service: this.serviceName,
        operation: 'createWithDuplicateCheck',
      }
    );
  }

  /**
   * Build entity object
   */
  private buildEntity(
    type: EntityType,
    name: string,
    properties: Record<string, unknown>,
    options?: {
      userId?: string;
      confidence?: number;
      source?: string;
    }
  ): Entity {
    const now = new Date().toISOString();

    return {
      id: uuidv4(),
      type,
      name,
      properties,
      confidence: options?.confidence ?? 1.0,
      source: options?.source ?? 'manual',
      is_current: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
      created_by: options?.userId,
      updated_by: options?.userId,
    };
  }

  /**
   * Insert entity into database
   */
  private insertEntity(entity: Entity): void {
    this.executeStatement(
      `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at, created_by, updated_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entity.id,
        entity.type,
        entity.name,
        JSON.stringify(entity.properties),
        entity.confidence,
        entity.source,
        entity.is_current,
        entity.created_at,
        entity.updated_at,
        entity.created_by || null,
        entity.updated_by || null,
      ]
    );
  }

  /**
   * Cache entity if cache service available
   */
  private cacheEntity(entity: Entity): void {
    if (this.cacheService) {
      this.cacheService.setInCache(entity.id, entity as any);
    }
  }

  /**
   * Get entity by ID
   */
  async getById(id: string): Promise<ServiceResult<Entity | null>> {
    return safeExecute(
      async () => {
        // Check cache
        if (this.cacheService) {
          const cached = this.cacheService.getFromCache(id);
          if (cached) return cached as any;
        }

        // Query database
        const rows = this.executeQuery<Entity>(
          `SELECT * FROM entities WHERE id = ? AND deleted_at IS NULL`,
          [id]
        );

        if (!rows || rows.length === 0) return null;

        const entity = rows[0];
        if (typeof entity.properties === 'string') {
          entity.properties = JSON.parse(entity.properties as string);
        }

        // Cache
        if (this.cacheService) {
          this.cacheService.setInCache(id, entity as any);
        }

        return entity;
      },
      {
        service: this.serviceName,
        operation: 'getById',
      }
    );
  }

  /**
   * Update entity
   *
   * Read and update are wrapped in a transaction to prevent TOCTOU race conditions.
   */
  async update(
    id: string,
    updates: EntityUpdateData,
    _options?: {
      userId?: string;
    }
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
              options: _options,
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
   * Perform database update and return updated entity
   */
  private performUpdate(
    id: string,
    existing: Entity,
    updateData: {
      updates: EntityUpdateData;
      mergedProperties: Record<string, unknown>;
      updatedName: string;
      options?: { userId?: string };
    }
  ): Entity {
    const { updates, mergedProperties, updatedName, options } = updateData;
    const now = new Date().toISOString();

    this.executeStatement(
      `UPDATE entities
       SET properties = ?, name = ?, confidence = ?, updated_at = ?, updated_by = ?
       WHERE id = ? AND deleted_at IS NULL`,
      [
        JSON.stringify(mergedProperties),
        updatedName,
        updates.confidence !== undefined
          ? updates.confidence
          : existing.confidence,
        now,
        options?.userId || null,
        id,
      ]
    );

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
   * Invalidate cache for entity
   */
  private invalidateCache(id: string): void {
    if (this.cacheService) {
      this.cacheService.deleteFromCache(id);
    }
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
    options?: {
      userId?: string;
    }
  ): Promise<ServiceResult<DeleteEntityResult>> {
    return safeExecute(
      async () => {
        if (!uuidValidate(id)) {
          throw new Error(`Invalid entity ID: ${id}`);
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
            const observationCountResult = this.executeQuery<{ count: number }>(
              `SELECT COUNT(*) as count FROM observations WHERE entity_id = ?`,
              [id]
            );

            return {
              relationCount: relationResult.changes,
              observationCount: observationCountResult?.[0]?.count ?? 0,
            };
          });

        // Invalidate cache
        if (this.cacheService) {
          this.cacheService.deleteFromCache(id);
        }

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
          throw new Error(`Invalid entity ID: ${id}`);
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
           WHERE entity_id = ?`,
          [id]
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
    options?: {
      userId?: string;
    }
  ): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        if (!uuidValidate(id)) {
          throw new Error(`Invalid entity ID: ${id}`);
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
   * Check if entity exists
   */
  async exists(id: string): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        // Check cache
        if (this.cacheService) {
          const cached = this.cacheService.getFromCache(id);
          if (cached) return true;
        }

        const rows = this.executeQuery<{ count: number }>(
          `SELECT COUNT(*) as count FROM entities WHERE id = ? AND deleted_at IS NULL`,
          [id]
        );

        return rows && rows.length > 0 && rows[0].count > 0;
      },
      {
        service: this.serviceName,
        operation: 'exists',
      }
    );
  }

  /**
   * Get entity with relations
   */
  async getWithRelations(
    id: string
  ): Promise<ServiceResult<EntityWithRelations>> {
    return safeExecute(
      async () => {
        const entityResult = await this.getById(id);
        if (!entityResult.success || !entityResult.data) {
          throw new Error(`Entity ${id} not found`);
        }

        const relationRows = this.executeQuery<Relation>(
          `SELECT * FROM relations
           WHERE (from_entity_id = ? OR to_entity_id = ?)
             AND deleted_at IS NULL`,
          [id, id]
        );

        const relations = relationRows.map((rel: Relation) => ({
          ...rel,
          properties:
            typeof rel.properties === 'string'
              ? JSON.parse(rel.properties as string)
              : rel.properties,
        }));

        return {
          entity: entityResult.data,
          relations,
        };
      },
      {
        service: this.serviceName,
        operation: 'getWithRelations',
      }
    );
  }
}
