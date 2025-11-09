/**
 * EntityServiceFacade - Backward Compatibility Layer
 *
 * Maintains the same API as the original EntityService while delegating
 * to specialized services following SOLID principles.
 *
 * This facade allows gradual migration without breaking existing code.
 */

import { BaseService } from '../BaseService';
import type { DatabaseService, ServiceResult } from '../../types/services';
import type {
  Entity,
  EntityType,
  EntityCreateData,
  EntityUpdateData,
  EntityQueryFilter,
  EntityQueryOptions,
  EntityQueryResult,
  ContactListOptions,
  ContactListResult,
  ContactListStats,
  CacheStats,
} from '../../types/kg';

import { EntityCRUDService } from './crud/EntityCRUDService';
import { EntityBatchService } from './batch/EntityBatchService';
import { EntityQueryBuilder } from './query/EntityQueryBuilder';
import { EntityCacheService } from './cache/EntityCacheService';
import { ContactListService } from './contacts/ContactListService';
import { EntityValidationService } from './validation/EntityValidationService';

/**
 * EntityServiceFacade
 *
 * Delegates to specialized services:
 * - EntityCRUDService: Basic CRUD operations
 * - EntityBatchService: Batch operations
 * - EntityQueryBuilder: Complex queries
 * - EntityCacheService: Caching
 * - ContactListService: Contact list management
 * - EntityValidationService: Validation
 */

export class EntityServiceFacade extends BaseService {
  // eslint-disable-next-line max-params -- Facade pattern requires multiple specialized services
  constructor(
    db: DatabaseService,
    private entityCRUD: EntityCRUDService,
    private entityBatch: EntityBatchService,
    private entityQuery: EntityQueryBuilder,
    private entityCache: EntityCacheService,
    private contactList: ContactListService,
    private entityValidation: EntityValidationService
  ) {
    super('EntityServiceFacade', db);
  }

  protected async initializeService(): Promise<void> {
    // No initialization required
  }

  // ==================== CRUD Operations ====================

  async createEntity(
    typeOrOptions:
      | EntityType
      | {
          type: EntityType;
          name?: string;
          data: EntityCreateData;
          userId?: string;
        },
    data?: EntityCreateData
  ): Promise<ServiceResult<Entity>> {
    // Support both signatures:
    // 1. createEntity(type, data) - new signature
    // 2. createEntity({ type, name, data, userId }) - legacy signature
    if (typeof typeOrOptions === 'string') {
      // New signature: createEntity(type, data)
      return this.entityCRUD.create(typeOrOptions, data!);
    } else {
      // Legacy signature: createEntity({ type, name, data, userId })
      return this.entityCRUD.create(typeOrOptions.type, typeOrOptions.data);
    }
  }

  async getEntity(id: string): Promise<ServiceResult<Entity | null>> {
    return this.entityCRUD.getById(id);
  }

  async updateEntity(
    idOrOptions:
      | string
      | { id: string; data: EntityUpdateData; userId?: string },
    updates?: EntityUpdateData
  ): Promise<ServiceResult<Entity>> {
    // Support both signatures:
    // 1. updateEntity(id, updates) - new signature
    // 2. updateEntity({ id, data, userId }) - legacy signature
    if (typeof idOrOptions === 'string') {
      // New signature: updateEntity(id, updates)
      return this.entityCRUD.update(idOrOptions, updates!);
    } else {
      // Legacy signature: updateEntity({ id, data, userId })
      return this.entityCRUD.update(idOrOptions.id, idOrOptions.data);
    }
  }

  async deleteEntity(id: string): Promise<ServiceResult<boolean>> {
    return this.entityCRUD.delete(id);
  }

  async entityExists(id: string): Promise<ServiceResult<boolean>> {
    return this.entityCRUD.exists(id);
  }

  // ==================== Query Operations ====================

  async queryEntities(
    filters: EntityQueryFilter,
    options?: EntityQueryOptions
  ): Promise<ServiceResult<EntityQueryResult>> {
    return this.entityQuery.buildEntityQuery(filters, options);
  }

  async searchEntities(
    filters: EntityQueryFilter,
    options?: EntityQueryOptions
  ): Promise<ServiceResult<Entity[]>> {
    const result = await this.entityQuery.buildEntityQuery(filters, options);
    if (!result.success) {
      return {
        success: false,
        error: result.error,
      };
    }

    return {
      success: true,
      data: result.data!.entities,
    };
  }

  async countEntities(
    filters: EntityQueryFilter
  ): Promise<ServiceResult<number>> {
    return this.entityQuery.countEntities(filters);
  }

  // ==================== Batch Operations ====================

  async batchCreate(entities: any[]): Promise<ServiceResult<any>> {
    return this.entityBatch.batchCreate(entities as any);
  }

  async batchUpdate(updates: any[]): Promise<ServiceResult<any>> {
    return this.entityBatch.batchUpdate(updates as any);
  }

  async batchDelete(ids: string[]): Promise<ServiceResult<any>> {
    return this.entityBatch.batchDelete(ids);
  }

  async batchGet(ids: string[]): Promise<ServiceResult<any>> {
    return this.entityBatch.batchGet(ids);
  }

  // Alias for batchGet - used by IPC handlers
  async getEntitiesByIds(ids: string[]): Promise<ServiceResult<any>> {
    return this.entityBatch.batchGet(ids);
  }

  // ==================== Contact List Operations ====================

  async getContactList(
    options?: ContactListOptions
  ): Promise<ServiceResult<ContactListResult>> {
    return this.contactList.getContactList(options);
  }

  async refreshContactCache(): Promise<ServiceResult<void>> {
    return this.contactList.refreshContactCache();
  }

  async getContactListStats(): Promise<ServiceResult<ContactListStats>> {
    return this.contactList.getContactListStats();
  }

  // ==================== Cache Operations ====================

  getCacheStats(): CacheStats {
    return this.entityCache.getCacheStats();
  }

  clearCache(): void {
    this.entityCache.clearCache();
  }

  // ==================== Validation Operations ====================

  extractEntityName(type: EntityType, data: Record<string, any>): string {
    return this.entityValidation.extractEntityName(type, data);
  }

  sanitizeEntityData(data: Record<string, any>): Record<string, any> {
    return this.entityValidation.sanitizeEntityData(data);
  }

  mergeEntityData(
    existing: Record<string, any>,
    updates: Record<string, any>
  ): Record<string, any> {
    return this.entityValidation.mergeEntityData(existing, updates);
  }

  // ==================== Navigation Operations ====================

  /**
   * Get navigation info for an entity (previous and next IDs)
   * Delegates to EntityQueryBuilder for efficient cursor-based navigation
   */
  async getEntityNavigation(
    currentId: string,
    entityType?: EntityType
  ): Promise<ServiceResult<{ previousId?: string; nextId?: string }>> {
    return this.entityQuery.getEntityNavigation(currentId, entityType);
  }

  // ==================== Convenience Methods (Legacy Compatibility) ====================

  /**
   * Get entities by type - convenience wrapper around queryEntities
   * @deprecated Use queryEntities({ type }) instead
   */
  async getEntitiesByType(
    type: EntityType,
    limit?: number
  ): Promise<ServiceResult<Entity[]>> {
    const result = await this.queryEntities({ type }, { limit });
    if (!result.success) {
      return result as unknown as ServiceResult<Entity[]>;
    }
    return {
      success: true,
      data: result.data!.entities,
    };
  }

  /**
   * Get entity version history (all versions, not just current)
   * Returns entities ordered by created_at DESC
   */
  async getEntityHistory(id: string): Promise<ServiceResult<Entity[]>> {
    // Query all versions (including historical ones with is_current = 0)
    const stmt = (this.db as any).db.prepare(`
      SELECT * FROM entities
      WHERE id = ?
      ORDER BY created_at DESC
    `);

    const rows = stmt.all(id) as any[];

    // Convert rows to entities
    const entities = rows.map((row) => ({
      id: row.id,
      type: row.type as EntityType,
      name: row.name || null,
      properties: row.properties ? JSON.parse(row.properties) : null,
      embedding: row.embedding || null,
      confidence: row.confidence || 1.0,
      source: row.source || null,
      is_current: row.is_current,
      valid_from: row.valid_from || null,
      valid_to: row.valid_to || null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      deleted_at: row.deleted_at || null,
      created_by: row.created_by || null,
      updated_by: row.updated_by || null,
    }));

    return {
      success: true,
      data: entities,
    };
  }

  /**
   * Check if entity exists (alias for entityExists)
   * @deprecated Use entityExists instead
   */
  async exists(id: string): Promise<ServiceResult<boolean>> {
    return this.entityExists(id);
  }
}

/**
 * Export facade as EntityService for backward compatibility
 * This allows existing code to import { EntityService } from './EntityServiceFacade'
 */
export { EntityServiceFacade as EntityService };
