/* eslint-disable max-lines-per-function */
/* eslint-disable complexity */
/* eslint-disable security/detect-object-injection */
/* global performance */
/**
 * EntityCRUDService - Core CRUD Operations
 *
 * SOLID Principle: Single Responsibility
 * This service ONLY handles Create, Read, Update, Delete operations for entities.
 * No querying, no batching, no caching logic.
 *
 * Extracted from EntityService.ts (Phase 3 - Service Decomposition)
 * Lines extracted: ~300 lines from 2,017 line monolith
 */

import { BaseService } from '../BaseService';
import { ValidationService } from './ValidationService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import { v4 as uuidv4 } from 'uuid';
import { trackKGOperation } from '../../utils/metrics';
import { logService, structuredLogger } from '../../utils/logging';
import { RequestContext } from '../../types/RequestContext';
import { LRUCache } from 'lru-cache';

// Import types from EntityService
import type {
  Entity,
  EntityType,
  CreateEntityOptions,
  UpdateEntityOptions
} from './EntityService.types';

export class EntityCRUDService extends BaseService {
  private validationService: ValidationService;
  private stmtCache: Map<string, any> = new Map();

  // Temporary cache (will be moved to EntityCacheService later)
  private entityCache: LRUCache<string, Entity>;
  private cacheHits = 0;
  private cacheMisses = 0;

  constructor(db: DatabaseService) {
    super('EntityCRUDService', db);
    this.validationService = new ValidationService();

    // Configure LRU cache (temporary - will move to EntityCacheService)
    this.entityCache = new LRUCache({
      max: 1000,
      ttl: 60_000,
      updateAgeOnGet: true,
      allowStale: false,
    });
  }

  protected async initializeService(): Promise<void> {
    // CRUD service initialization if needed
  }

  /**
   * Get or create a prepared statement with caching
   */
  private prepare(sql: string): any {
    if (!this.stmtCache.has(sql)) {
      const stmt = (this.db as any).db.prepare(sql);
      this.stmtCache.set(sql, stmt);
    }
    return this.stmtCache.get(sql)!;
  }

  /**
   * Extract entity name based on type and properties
   */
  private extractEntityName(type: EntityType, data: Record<string, any>): string {
    switch (type) {
      case 'Contact':
        return `${data.first_name || ''} ${data.last_name || ''}`.trim() || 'Unnamed Contact';
      case 'Company':
        return data.name || data.company_name || 'Unnamed Company';
      case 'Email':
        return data.address || data.email || 'unknown@email.com';
      case 'Phone':
        return data.number || data.phone || 'Unknown Phone';
      case 'Meeting':
        return data.title || data.subject || 'Untitled Meeting';
      case 'Tag':
        return data.name || data.label || 'Unnamed Tag';
      case 'Setting':
        return data.key || 'Unknown Setting';
      case 'User':
        return data.username || data.email || 'Unknown User';
      default:
        return data.name || `Unnamed ${type}`;
    }
  }

  /**
   * Convert database row to Entity object
   */
  private rowToEntity(row: any): Entity {
    return {
      id: row.id,
      type: row.type,
      name: row.name,
      properties: JSON.parse(row.properties || '{}'),
      embedding: row.embedding,
      confidence: row.confidence,
      source: row.source,
      encrypted_properties: row.encrypted_properties,
      valid_from: row.valid_from ? new Date(row.valid_from) : undefined,
      valid_to: row.valid_to ? new Date(row.valid_to) : undefined,
      is_current: Boolean(row.is_current),
      created_at: row.created_at ? new Date(row.created_at) : undefined,
      updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
      created_by: row.created_by,
      updated_by: row.updated_by,
    };
  }

  /**
   * Deep merge entity data (handles nested objects)
   */
  private mergeEntityData(
    existing: Record<string, any>,
    updates: Record<string, any>
  ): Record<string, any> {
    const merged = { ...existing };

    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === undefined) {
        delete merged[key];
      } else if (
        typeof value === 'object' &&
        !Array.isArray(value) &&
        typeof existing[key] === 'object' &&
        existing[key] !== null &&
        !Array.isArray(existing[key])
      ) {
        merged[key] = this.mergeEntityData(existing[key], value);
      } else {
        merged[key] = value;
      }
    }

    return merged;
  }

  /**
   * CREATE: Create a new entity in the Knowledge Graph
   */
  async createEntity(
    options: CreateEntityOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Entity>> {
    const reqContext =
      context || this.createDefaultContext('createEntity', options.userId);

    logService.debug('Creating entity', reqContext, {
      service: 'EntityCRUDService',
      operation: 'createEntity',
      entityType: options.type,
    });

    const startTime = performance.now();

    return this.withRetryAndContext(
      async () => {
        // Validate and sanitize input data
        const validationResult = await this.validationService.validateEntity(
          options.type,
          options.data
        );

        if (!validationResult.success) {
          throw new Error(
            `Entity validation failed: ${validationResult.error || 'Unknown validation error'}`
          );
        }

        const validatedData = this.validationService.sanitizeEntityData(
          options.type,
          options.data
        );
        const id = uuidv4();
        const now = new Date();

        // Extract name based on entity type
        const name =
          options.name || this.extractEntityName(options.type, validatedData);

        const entity: Entity = {
          id,
          type: options.type,
          name,
          properties: validatedData,
          confidence: options.confidence || 1.0,
          source: options.source || 'manual',
          is_current: true,
          created_at: now,
          updated_at: now,
          created_by: options.userId || undefined,
          updated_by: options.userId || undefined,
        };

        // Insert into database using cached prepared statement
        const stmt = this.prepare(`
          INSERT INTO entities (
            id, type, name, properties, confidence, source,
            is_current, created_at, updated_at, created_by, updated_by
          ) VALUES (
            ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?
          )
        `);

        stmt.run(
          entity.id,
          entity.type,
          entity.name,
          JSON.stringify(entity.properties),
          entity.confidence,
          entity.source,
          entity.is_current ? 1 : 0,
          entity.created_at?.toISOString() || new Date().toISOString(),
          entity.updated_at?.toISOString() || new Date().toISOString(),
          entity.created_by ?? null,
          entity.updated_by ?? null
        );

        // Populate cache after successful insert
        this.entityCache.set(entity.id, entity);

        const duration = performance.now() - startTime;

        // Track KG-specific metrics
        trackKGOperation('create', options.type, duration);

        logService.info('Entity created successfully', reqContext, {
          service: 'EntityCRUDService',
          operation: 'createEntity',
          entityId: entity.id,
          entityType: entity.type,
          performance: { duration },
        });

        return entity;
      },
      'createEntity',
      reqContext
    );
  }

  /**
   * READ: Get an entity by ID
   */
  async getEntity(
    id: string,
    context?: RequestContext
  ): Promise<ServiceResult<Entity | null>> {
    const reqContext = context || this.createDefaultContext('getEntity');

    return this.withRetryAndContext(
      async () => {
        const startTime = performance.now();

        // Check cache first (but verify is_current)
        const cached = this.entityCache.get(id);
        if (cached && cached.is_current) {
          this.cacheHits++;
          logService.debug('Entity cache hit', reqContext, {
            service: 'EntityCRUDService',
            operation: 'getEntity',
            entityId: id,
          });
          return cached;
        }

        this.cacheMisses++;

        // Query with is_current filter in WHERE clause
        const stmt = this.prepare(`
          SELECT * FROM entities WHERE id = ? AND is_current = 1
        `);

        const row = stmt.get(id) as any;

        if (!row) {
          logService.debug('Entity not found', reqContext, {
            service: 'EntityCRUDService',
            operation: 'getEntity',
            entityId: id,
          });
          return null;
        }

        const entity = this.rowToEntity(row);

        // Double-check is_current (defensive programming)
        if (!entity.is_current) {
          logService.warn('Database returned non-current entity', reqContext, {
            service: 'EntityCRUDService',
            operation: 'getEntity',
            entityId: id,
          });
          return null;
        }

        // Store in cache
        this.entityCache.set(id, entity);

        const duration = performance.now() - startTime;
        trackKGOperation('query', entity.type, duration);

        logService.debug('Entity fetched from database', reqContext, {
          service: 'EntityCRUDService',
          operation: 'getEntity',
          entityId: id,
          entityType: entity.type,
          performance: { duration },
        });

        return entity;
      },
      'getEntity',
      reqContext
    );
  }

  /**
   * UPDATE: Update an existing entity
   */
  async updateEntity(
    options: UpdateEntityOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Entity>> {
    const reqContext =
      context || this.createDefaultContext('updateEntity', options.userId);

    logService.debug('Updating entity', reqContext, {
      service: 'EntityCRUDService',
      operation: 'updateEntity',
      entityId: options.id,
    });

    return this.withRetryAndContext(
      async () => {
        const startTime = performance.now();
        const db = (this.db as any).db;

        // 1. Fetch existing entity BEFORE transaction
        const sql = 'SELECT * FROM entities WHERE id = ? AND is_current = 1';
        const stmt = db.prepare(sql);
        const existingRow = stmt.get(options.id) as any;

        if (!existingRow) {
          throw new Error(`Entity ${options.id} not found`);
        }

        const existing = this.rowToEntity(existingRow);
        const now = new Date();

        // 2. Deep merge updated data with existing properties
        const updatedData = options.data
          ? this.mergeEntityData(existing.properties, options.data)
          : existing.properties;

        // 3. Validate FINAL merged data BEFORE transaction
        const validationResult = await this.validationService.validateEntity(
          existing.type,
          updatedData
        );

        if (!validationResult.success) {
          throw new Error(
            `Entity validation failed: ${validationResult.error || 'Unknown validation error'}`
          );
        }

        // 4. Prepare sanitized data and name BEFORE transaction
        const sanitizedData = this.validationService.sanitizeEntityData(
          existing.type,
          updatedData
        );

        const updatedName =
          options.name ||
          this.extractEntityName(existing.type, sanitizedData);

        // Use transaction for atomicity
        try {
          return db.transaction(() => {
            // 5. Update entity
            const updateSql = `
              UPDATE entities
              SET
                name = ?,
                properties = ?,
                confidence = ?,
                updated_at = ?,
                updated_by = ?
              WHERE id = ?
            `;
            const updateStmt = db.prepare(updateSql);

            const updateParams = [
              updatedName,
              JSON.stringify(sanitizedData),
              options.confidence !== undefined
                ? options.confidence
                : existing.confidence,
              now.toISOString(),
              options.userId || null,
              options.id
            ];

            const result = updateStmt.run(...updateParams);

            if (result.changes === 0) {
              throw new Error(`Entity ${options.id} not found or update failed`);
            }

            // 6. Invalidate cache BEFORE fetching updated data
            this.entityCache.delete(options.id);

            // 7. Query updated entity
            const fetchStmt = db.prepare('SELECT * FROM entities WHERE id = ? AND is_current = 1');
            const updatedRow = fetchStmt.get(options.id) as any;

            if (!updatedRow) {
              throw new Error(`Entity ${options.id} not found after update`);
            }

            const updatedEntity = this.rowToEntity(updatedRow);

            // 8. Repopulate cache with fresh data
            this.entityCache.set(options.id, updatedEntity);

            // Track KG operation
            trackKGOperation('update', updatedEntity.type, performance.now() - startTime);

            logService.info('Entity updated successfully', reqContext, {
              service: 'EntityCRUDService',
              operation: 'updateEntity',
              entityId: updatedEntity.id,
              entityType: updatedEntity.type,
            });

            return updatedEntity;
          })();
        } catch (error) {
          structuredLogger.error('Failed to update entity', reqContext, {
            error: error as Error,
            service: 'EntityCRUDService',
            operation: 'updateEntity',
            context: {
              entityId: options.id,
            },
          });
          throw error;
        }
      },
      'updateEntity',
      reqContext
    );
  }

  /**
   * DELETE: Soft delete an entity (mark as not current)
   */
  async deleteEntity(
    id: string,
    userId?: string,
    context?: RequestContext
  ): Promise<ServiceResult<void>> {
    const reqContext =
      context || this.createDefaultContext('deleteEntity', userId);

    logService.warn('Deleting entity', reqContext, {
      service: 'EntityCRUDService',
      operation: 'deleteEntity',
      entityId: id,
    });

    const startTime = performance.now();

    return this.withRetryAndContext(
      async () => {
        const db = (this.db as any).db;

        // Get entity type before deletion
        const entity = this.entityCache.get(id);
        const entityType = entity?.type || 'Unknown';

        // Invalidate cache BEFORE database update to prevent stale reads
        this.entityCache.delete(id);

        // Use transaction for atomicity
        return db.transaction(() => {
          const now = new Date().toISOString();

          // Soft delete entity
          const stmt = this.prepare(`
            UPDATE entities
            SET
              is_current = ?,
              valid_to = ?,
              updated_at = ?,
              updated_by = ?
            WHERE id = ? AND is_current = 1
          `);

          const result = stmt.run(0, now, now, userId || null, id);

          if (result.changes === 0) {
            throw new Error(`Entity ${id} not found`);
          }

          // CASCADE: Soft delete all relations where this entity is involved
          const relationStmt = this.prepare(`
            UPDATE relations
            SET
              is_current = ?,
              valid_to = ?,
              updated_at = ?
            WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1
          `);

          relationStmt.run(0, now, now, id, id);

          const duration = performance.now() - startTime;
          trackKGOperation('delete', entityType as EntityType, duration);

          logService.info('Entity deleted successfully', reqContext, {
            service: 'EntityCRUDService',
            operation: 'deleteEntity',
            entityId: id,
            entityType,
            performance: { duration },
          });
        })();
      },
      'deleteEntity',
      reqContext
    );
  }
}
