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
import { v4 as uuidv4 } from 'uuid';
import type {
  Entity,
  EntityType,
  EntityCreateData,
  EntityUpdateData,
  EntityWithRelations,
  Relation,
} from '../../../types/kg';
import { EntityValidationService } from '../validation/EntityValidationService';
import { EntityCacheService } from '../cache/EntityCacheService';

export class EntityCRUDService extends BaseServiceDB {
  constructor(
    db: DatabaseService,
    private validationService: EntityValidationService,
    private cacheService?: EntityCacheService
  ) {
    super('EntityCRUDService', db);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  /**
   * Create new entity
   */
  async create(
    type: EntityType,
    data: EntityCreateData
  ): Promise<ServiceResult<Entity>> {
    return safeExecute(
      async () => {
        // Validate
        const validationResult = await this.validationService.validateEntityData(type, data);
        if (!validationResult.success || !validationResult.data?.valid) {
          throw new Error(validationResult.data?.errors.join(', ') || 'Validation failed');
        }

        // Sanitize
        const sanitized = this.validationService.sanitizeEntityData(data);

        // Extract name
        const name = this.validationService.extractEntityName(type, sanitized);

        // Create entity
        const now = new Date().toISOString();
        const entity: Entity = {
          id: uuidv4(),
          type,
          name,
          properties: sanitized,
          confidence: 1.0,
          source: 'manual',
          is_current: 1,
          created_at: now,
          updated_at: now,
          deleted_at: null,
        };

        // Insert
        this.executeStatement(
          `INSERT INTO entities (id, type, name, properties, confidence, source, is_current, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
          ]
        );

        // Cache
        if (this.cacheService) {
          this.cacheService.setInCache(entity.id, entity as any);
        }

        return entity;
      },
      {
        service: this.serviceName,
        operation: 'create',
      }
    );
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
   */
  async update(
    id: string,
    updates: EntityUpdateData
  ): Promise<ServiceResult<Entity>> {
    return safeExecute(
      async () => {
        // Get existing
        const existingResult = await this.getById(id);
        if (!existingResult.success || !existingResult.data) {
          throw new Error(`Entity ${id} not found`);
        }

        const existing = existingResult.data;

        // Merge data
        const mergedProperties = this.validationService.mergeEntityData(
          existing.properties || {},
          updates.properties || {}
        );

        const updatedName = updates.name ||
          this.validationService.extractEntityName(existing.type, mergedProperties);

        const now = new Date().toISOString();

        // Update
        this.executeStatement(
          `UPDATE entities
           SET properties = ?, name = ?, confidence = ?, updated_at = ?
           WHERE id = ? AND deleted_at IS NULL`,
          [
            JSON.stringify(mergedProperties),
            updatedName,
            updates.confidence !== undefined ? updates.confidence : existing.confidence,
            now,
            id,
          ]
        );

        const updatedEntity: Entity = {
          ...existing,
          name: updatedName,
          properties: mergedProperties,
          confidence: updates.confidence !== undefined ? updates.confidence : existing.confidence,
          updated_at: now,
        };

        // Invalidate cache
        if (this.cacheService) {
          this.cacheService.deleteFromCache(id);
        }

        return updatedEntity;
      },
      {
        service: this.serviceName,
        operation: 'update',
      }
    );
  }

  /**
   * Soft delete entity
   */
  async delete(id: string): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const now = new Date().toISOString();

        this.executeStatement(
          `UPDATE entities
           SET deleted_at = ?, is_current = 0
           WHERE id = ? AND deleted_at IS NULL`,
          [now, id]
        );

        // Invalidate cache
        if (this.cacheService) {
          this.cacheService.deleteFromCache(id);
        }

        return true;
      },
      {
        service: this.serviceName,
        operation: 'delete',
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

        const rows = this.executeQuery<{ count: number}>(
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
  async getWithRelations(id: string): Promise<ServiceResult<EntityWithRelations>> {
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
          properties: typeof rel.properties === 'string'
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
