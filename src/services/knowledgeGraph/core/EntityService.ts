// @ts-nocheck
/**
 * Entity Service
 * 
 * Core entity CRUD operations and management for the Knowledge Graph.
 * Handles entity lifecycle, validation, and basic queries.
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../../utils/logger';
import { ServiceResultBuilder } from '../../../utils/ServiceResultBuilder';
import type { DatabaseService as DatabaseServiceType, ServiceResult } from '../../../types/services';
import type {
  Entity,
  CreateEntityRequest,
  EntityQuery
} from '../../../types/knowledgeGraph';
import type {
  EntityServiceConfig,
  ValidationResult
} from '../types';

export class EntityService {
  private db: DatabaseServiceType;
  private config: EntityServiceConfig;
  private entityCache = new Map<string, Entity>();
  private cacheTimestamps = new Map<string, number>();

  constructor(db: DatabaseServiceType, config: EntityServiceConfig) {
    this.db = db;
    this.config = config;
  }

  /**
   * Create a new entity
   */
  async createEntity(entityData: CreateEntityRequest): Promise<ServiceResult<Entity>> {
    try {
      // Validate entity data
      const validation = this.validateEntityData(entityData);
      if (!validation.isValid) {
        return ServiceResultBuilder.error(`Invalid entity data: ${validation.errors.join(', ')}`);
      }

      const entity: Entity = {
        id: uuidv4(),
        type: entityData.type,
        name: entityData.name,
        properties: entityData.properties || {},
        metadata: {
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          confidence_score: entityData.confidenceScore || this.config.defaultConfidenceScore,
          ...entityData.metadata
        }
      };

      // Merge metadata into properties for storage
      const mergedProperties = {
        ...entity.properties,
        _metadata: entity.metadata
      };

      const query = `
        INSERT INTO entities (id, type, name, properties)
        VALUES (?, ?, ?, ?)
      `;

      const result = await this.db.prepare(query).run(
        entity.id,
        entity.type,
        entity.name,
        JSON.stringify(mergedProperties)
      );

      if (result.changes === 0) {
        return ServiceResultBuilder.error('Failed to create entity');
      }

      // Cache the entity
      this.cacheEntity(entity);

      logger.info('Entity created successfully', {
        entityId: entity.id,
        type: entity.type,
        name: entity.name
      });

      return ServiceResultBuilder.success(entity);

    } catch (error) {
      logger.error('Failed to create entity', { error, entityData });
      return ServiceResultBuilder.fromError(error, 'Failed to create entity');
    }
  }

  /**
   * Get entity by ID
   */
  async getEntity(id: string): Promise<ServiceResult<Entity>> {
    try {
      // Check cache first
      const cached = this.getCachedEntity(id);
      if (cached) {
        return ServiceResultBuilder.success(cached);
      }

      const query = `
        SELECT id, type, name, properties
        FROM entities
        WHERE id = ?
      `;

      const row = await this.db.prepare(query).get(id);

      if (!row) {
        return ServiceResultBuilder.error(`Entity not found: ${id}`);
      }

      const entity = this.mapRowToEntity(row);
      
      // Cache the entity
      this.cacheEntity(entity);

      return ServiceResultBuilder.success(entity);

    } catch (error) {
      logger.error('Failed to get entity', { error, entityId: id });
      return ServiceResultBuilder.fromError(error, 'Failed to get entity');
    }
  }

  /**
   * Update entity
   */
  async updateEntity(id: string, updates: Partial<Entity>): Promise<ServiceResult<Entity>> {
    try {
      // Get current entity
      const currentResult = await this.getEntity(id);
      if (!currentResult.success || !currentResult.data) {
        return currentResult;
      }

      const currentEntity = currentResult.data;

      // Merge updates
      const updatedEntity: Entity = {
        ...currentEntity,
        ...updates,
        id, // Ensure ID doesn't change
        metadata: {
          ...currentEntity.metadata,
          ...updates.metadata,
          updated_at: new Date().toISOString()
        }
      };

      // Validate updated entity
      const validation = this.validateEntity(updatedEntity);
      if (!validation.isValid) {
        return ServiceResultBuilder.error(`Invalid entity update: ${validation.errors.join(', ')}`);
      }

      // Merge metadata into properties for storage
      const mergedProperties = {
        ...updatedEntity.properties,
        _metadata: updatedEntity.metadata
      };

      const query = `
        UPDATE entities
        SET type = ?, name = ?, properties = ?
        WHERE id = ?
      `;

      const result = await this.db.prepare(query).run(
        updatedEntity.type,
        updatedEntity.name,
        JSON.stringify(mergedProperties),
        id
      );

      if (result.changes === 0) {
        return ServiceResultBuilder.error('Entity not found or no changes made');
      }

      // Update cache
      this.cacheEntity(updatedEntity);

      logger.info('Entity updated successfully', {
        entityId: id,
        changes: Object.keys(updates)
      });

      return ServiceResultBuilder.success(updatedEntity);

    } catch (error) {
      logger.error('Failed to update entity', { error, entityId: id, updates });
      return ServiceResultBuilder.fromError(error, 'Failed to update entity');
    }
  }

  /**
   * Delete entity
   */
  async deleteEntity(id: string): Promise<ServiceResult<boolean>> {
    try {
      // Check if entity exists
      const existsResult = await this.getEntity(id);
      if (!existsResult.success) {
        return existsResult as ServiceResult<boolean>;
      }

      // Delete related observations and relations first
      await this.deleteEntityObservations(id);
      await this.deleteEntityRelations(id);

      const query = `DELETE FROM entities WHERE id = ?`;
      const result = await this.db.prepare(query).run(id);

      if (result.changes === 0) {
        return ServiceResultBuilder.error('Entity not found');
      }

      // Remove from cache
      this.entityCache.delete(id);
      this.cacheTimestamps.delete(id);

      logger.info('Entity deleted successfully', { entityId: id });

      return ServiceResultBuilder.success(true);

    } catch (error) {
      logger.error('Failed to delete entity', { error, entityId: id });
      return ServiceResultBuilder.fromError(error, 'Failed to delete entity');
    }
  }

  /**
   * Search entities with query parameters
   */
  async searchEntities(query: EntityQuery): Promise<ServiceResult<Entity[]>> {
    try {
      const { sql, params } = this.buildSearchQuery(query);

      const rows = await this.db.prepare(sql).all(...params);
      const entities = rows.map(row => this.mapRowToEntity(row));

      // Cache the entities
      entities.forEach(entity => this.cacheEntity(entity));

      logger.info('Entity search completed', {
        queryType: query.type,
        resultCount: entities.length,
        searchTerm: query.name
      });

      return ServiceResultBuilder.success(entities);

    } catch (error) {
      logger.error('Failed to search entities', { error, query });
      return ServiceResultBuilder.fromError(error, 'Failed to search entities');
    }
  }

  /**
   * Get entity by contact ID
   */
  async getEntityByContactId(contactId: string): Promise<ServiceResult<Entity | null>> {
    try {
      const query = `
        SELECT e.id, e.type, e.name, e.properties
        FROM entities e
        JOIN contact_entities ce ON e.id = ce.entity_id
        WHERE ce.contact_id = ? AND ce.is_primary = 1
        LIMIT 1
      `;

      const row = await this.db.prepare(query).get(contactId);

      if (!row) {
        return ServiceResultBuilder.success(null);
      }

      const entity = this.mapRowToEntity(row);
      this.cacheEntity(entity);

      return ServiceResultBuilder.success(entity);

    } catch (error) {
      logger.error('Failed to get entity by contact ID', { error, contactId });
      return ServiceResultBuilder.fromError(error, 'Failed to get entity by contact ID');
    }
  }

  /**
   * Get entity by company ID
   */
  async getEntityByCompanyId(companyId: string): Promise<ServiceResult<Entity | null>> {
    try {
      const query = `
        SELECT e.id, e.type, e.name, e.properties
        FROM entities e
        JOIN company_entities ce ON e.id = ce.entity_id
        WHERE ce.company_id = ? AND ce.is_primary = 1
        LIMIT 1
      `;

      const row = await this.db.prepare(query).get(companyId);

      if (!row) {
        return ServiceResultBuilder.success(null);
      }

      const entity = this.mapRowToEntity(row);
      this.cacheEntity(entity);

      return ServiceResultBuilder.success(entity);

    } catch (error) {
      logger.error('Failed to get entity by company ID', { error, companyId });
      return ServiceResultBuilder.fromError(error, 'Failed to get entity by company ID');
    }
  }

  /**
   * Get entities count by type
   */
  async getEntityCountByType(): Promise<ServiceResult<Record<string, number>>> {
    try {
      const query = `
        SELECT type, COUNT(*) as count
        FROM entities
        GROUP BY type
      `;

      const rows = await this.db.prepare(query).all();
      const counts = rows.reduce((acc, row) => {
        acc[row.type] = row.count;
        return acc;
      }, {} as Record<string, number>);

      return ServiceResultBuilder.success(counts);

    } catch (error) {
      logger.error('Failed to get entity count by type', { error });
      return ServiceResultBuilder.fromError(error, 'Failed to get entity count by type');
    }
  }

  /**
   * Private helper methods
   */

  // eslint-disable-next-line complexity
  private validateEntityData(data: CreateEntityRequest): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!data.type || typeof data.type !== 'string') {
      errors.push('Entity type is required and must be a string');
    }

    if (!data.name || typeof data.name !== 'string') {
      errors.push('Entity name is required and must be a string');
    }

    if (data.properties && typeof data.properties !== 'object') {
      errors.push('Entity properties must be an object');
    }

    if (data.confidenceScore !== undefined && 
        (typeof data.confidenceScore !== 'number' || 
         data.confidenceScore < 0 || 
         data.confidenceScore > 1)) {
      errors.push('Confidence score must be a number between 0 and 1');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions: []
    };
  }

  private validateEntity(entity: Entity): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    if (!entity.id || typeof entity.id !== 'string') {
      errors.push('Entity ID is required and must be a string');
    }

    if (!entity.type || typeof entity.type !== 'string') {
      errors.push('Entity type is required and must be a string');
    }

    if (!entity.name || typeof entity.name !== 'string') {
      errors.push('Entity name is required and must be a string');
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      suggestions: []
    };
  }

  private buildSearchQuery(query: EntityQuery): { sql: string; params: any[] } {
    let sql = `
      SELECT id, type, name, properties
      FROM entities
      WHERE 1=1
    `;
    const params: any[] = [];

    if (query.type) {
      sql += ` AND type = ?`;
      params.push(query.type);
    }

    if (query.name) {
      sql += ` AND name LIKE ?`;
      params.push(`%${query.name}%`);
    }

    if (query.properties) {
      for (const [key, value] of Object.entries(query.properties)) {
        // Validate and sanitize JSON path key to prevent SQL injection
        if (!/^[a-zA-Z0-9_.-]+$/.test(key)) {
          throw new Error(`Invalid property key: ${key}. Only alphanumeric characters, underscores, dots, and hyphens are allowed.`);
        }
        sql += ` AND JSON_EXTRACT(properties, '$.${key}') = ?`;
        params.push(value);
      }
    }

    sql += ` ORDER BY properties ->> '$._metadata.updated_at' DESC`;

    if (query.limit) {
      sql += ` LIMIT ?`;
      params.push(query.limit);
    } else {
      sql += ` LIMIT ?`;
      params.push(this.config.maxSearchResults);
    }

    if (query.offset) {
      sql += ` OFFSET ?`;
      params.push(query.offset);
    }

    return { sql, params };
  }

  private mapRowToEntity(row: any): Entity {
    const properties = JSON.parse(row.properties || '{}');
    const metadata = properties._metadata || {};
    
    // Remove metadata from properties to maintain separation
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { _metadata: _, ...cleanProperties } = properties;
    
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: cleanProperties,
      metadata: metadata
    };
  }

  private cacheEntity(entity: Entity): void {
    this.entityCache.set(entity.id, entity);
    this.cacheTimestamps.set(entity.id, Date.now());
  }

  private getCachedEntity(id: string): Entity | null {
    const timestamp = this.cacheTimestamps.get(id);
    if (!timestamp || (Date.now() - timestamp) > this.config.cacheTimeout) {
      this.entityCache.delete(id);
      this.cacheTimestamps.delete(id);
      return null;
    }
    return this.entityCache.get(id) || null;
  }

  private async deleteEntityObservations(entityId: string): Promise<void> {
    const query = `DELETE FROM observations WHERE entity_id = ?`;
    await this.db.prepare(query).run(entityId);
  }

  private async deleteEntityRelations(entityId: string): Promise<void> {
    const query = `DELETE FROM entity_relations WHERE source_entity_id = ? OR target_entity_id = ?`;
    await this.db.prepare(query).run(entityId, entityId);
  }

  /**
   * Clear cache
   */
  clearCache(): void {
    this.entityCache.clear();
    this.cacheTimestamps.clear();
  }

  /**
   * Get cache statistics
   */
  getCacheStats(): { size: number; hitRate: number } {
    return {
      size: this.entityCache.size,
      hitRate: 0 // TODO: Implement hit rate tracking
    };
  }
}