/* eslint-disable max-lines-per-function */
/* eslint-disable max-lines */
/* eslint-disable complexity */
/* eslint-disable max-nested-callbacks */
/* eslint-disable no-console */
/* eslint-disable security/detect-object-injection */
/* eslint-disable sonarjs/cognitive-complexity */
/* global performance, setImmediate */
// EntityService requires comprehensive entity operations in a single file
// TODO: Consider refactoring into smaller focused services following SOLID principles

import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import type { IEntityEmbeddingService } from './interfaces/IEntityEmbeddingService';
import { safeExecute } from '../../utils/modernErrorHandling';
import { v4 as uuidv4 } from 'uuid';
import { ValidationService } from './ValidationService';
import { LRUCache } from 'lru-cache';
import { RequestContext } from '../../types/RequestContext';

// Import metrics and logging
import { trackKGOperation, trackCacheMetrics } from '../../utils/metrics';
import { logService, structuredLogger } from '../../utils/logging';
import { logger } from '../../utils/logger';

// Entity types following KG architecture
export type EntityType =
  // Core entities
  | 'User'
  | 'Contact'
  | 'Company'
  | 'Tag'
  // Contact method entities
  | 'Email'
  | 'Phone'
  | 'SocialProfile'
  // Interaction entities
  | 'Meeting'
  | 'Call'
  | 'Note'
  | 'Activity'
  // Configuration entities
  | 'Setting'
  | 'Preference'
  | 'Consent'
  | 'Integration'
  // Sync state entities
  | 'SyncState'
  | 'SyncConfig'
  // Platform entities
  | 'VideoConferencePlatform'
  | 'EmailProvider';

export interface Entity {
  id: string;
  type: EntityType;
  name: string;
  properties: Record<string, any>;
  embedding?: Buffer;

  // Knowledge Graph metadata
  confidence?: number;
  source?: string;

  // Encryption
  encrypted_properties?: string;  // TEXT in DB, not Buffer

  // Temporal
  valid_from?: Date;
  valid_to?: Date;
  is_current?: boolean;

  // Audit
  created_at?: Date;
  updated_at?: Date;
  created_by?: string;
  updated_by?: string;
}

export interface CreateEntityOptions {
  type: EntityType;
  name?: string;
  data: Record<string, any>;
  confidence?: number;
  source?: string;
  userId?: string;
}

export interface UpdateEntityOptions {
  id: string;
  name?: string;
  data?: Record<string, any>;
  confidence?: number;
  userId?: string;
}

// Batch operation result types
export interface BatchCreateResult {
  total: number;
  successful: number;
  failed: number;
  errors: Array<{ index: number; error: string }>;
  entities: Entity[];
}

export interface BatchUpdateResult {
  total: number;
  successful: number;
  failed: number;
  errors: Array<{ index: number; error: string }>;
  entities: Entity[];
}

export interface BatchDeleteResult {
  total: number;
  successful: number;
  failed: number;
  errors: Array<{ index: number; error: string }>;
}

export interface QueryEntityOptions {
  type?: EntityType;
  name?: string;
  properties?: Record<string, any>;
  is_current?: boolean;
  limit?: number;
  offset?: number;
  orderBy?: string;
  orderDirection?: 'asc' | 'desc';
}

export interface ContactListItem {
  // Primary identification
  id: string;

  // Core contact fields
  name: string;
  first_name?: string;
  last_name?: string;

  // Contact methods
  primary_email?: string;
  primary_phone?: string;
  email_count: number;
  phone_count: number;

  // Professional info
  current_company?: string;
  current_company_id?: string;
  current_position?: string;

  // Social/external
  linkedin_url?: string;

  // Categorization
  tags?: string; // JSON array as string
  tag_count: number;

  // Interaction tracking
  last_interaction_date?: Date;
  last_interaction_type?: string;
  note_count: number;
  meeting_count: number;

  // Metadata
  confidence: number;
  created_at: Date;
  cached_at: Date;
}

export interface ContactListOptions {
  search?: string;
  companyId?: string;
  tags?: string[];
  hasEmail?: boolean;
  hasPhone?: boolean;
  limit?: number;
  offset?: number;
  orderBy?: 'name' | 'created_at' | 'last_interaction_date';
  orderDirection?: 'ASC' | 'DESC';
}

export class EntityService extends BaseService {
  private validationService: ValidationService;
  private stmtCache: Map<string, any> = new Map();
  private entityEmbeddingService?: IEntityEmbeddingService;

  // Application-level LRU cache for entities
  private entityCache: LRUCache<string, Entity>;
  private cacheHits = 0;
  private cacheMisses = 0;

  // Security allowlists for dynamic SQL components
  private readonly allowedJsonPaths = new Set([
    'first_name',
    'last_name',
    'email',
    'phone',
    'company_name',
    'title',
    'department',
    'linkedin_url',
    'address',
    'website',
    'bio',
    'notes',
    'status',
    'priority',
    'tags',
    // Settings and configuration properties (used during service initialization)
    'key',
    'category',
    'user_id',
    'consent_type',
    'service',
    // Integration properties (used for OAuth integrations)
    'provider',
    'integration_type',
    'user_email',
    // User properties (used during initialization)
    'username',
    'role',
    'is_active',
  ]);

  private readonly allowedOrderColumns = new Set([
    'id',
    'type',
    'name',
    'created_at',
    'updated_at',
    'confidence',
  ]);

  private readonly allowedCacheOrderColumns = new Set([
    'name',
    'created_at',
    'last_interaction_date',
    'confidence',
  ]);

  constructor(db: DatabaseService, entityEmbeddingService?: IEntityEmbeddingService) {
    super('EntityService', db);
    this.validationService = new ValidationService();
    this.entityEmbeddingService = entityEmbeddingService;

    // Configure LRU cache
    this.entityCache = new LRUCache({
      max: 1000, // Maximum 1000 entities
      ttl: 60_000, // 60 second TTL
      updateAgeOnGet: true, // Reset TTL on access
      allowStale: false, // Don't return expired entries
    });
  }

  protected async initializeService(): Promise<void> {
    // Entity service specific initialization if needed
    // For now, just ensure database is ready
  }

  /**
   * Set the entity embedding service (post-initialization injection)
   * Used to resolve circular dependency between EntityService and EntityEmbeddingService
   */
  setEntityEmbeddingService(service: IEntityEmbeddingService): void {
    if (this.entityEmbeddingService) {
      logger.warn('EntityEmbeddingService already set, overwriting');
    }
    this.entityEmbeddingService = service;
    logger.info('EntityEmbeddingService injected into EntityService');
  }

  /**
   * Get or create a prepared statement with caching
   * @param sql SQL query string (used as cache key)
   * @returns Prepared statement
   */
  private prepare(sql: string): import('better-sqlite3').Statement {
    if (!this.stmtCache.has(sql)) {
      const stmt = this.db.db.prepare(sql);
      this.stmtCache.set(sql, stmt);
    }
    return this.stmtCache.get(sql)!;
  }

  /**
   * Clear prepared statement cache
   */
  clearStatementCache(): void {
    this.stmtCache.clear();
  }

  /**
   * Validate JSON path against allowlist
   * @param path JSON path to validate
   * @returns true if allowed, false otherwise
   */
  private validateJsonPath(path: string): boolean {
    return this.allowedJsonPaths.has(path);
  }

  /**
   * Validate ORDER BY column against allowlist
   * @param column Column name to validate
   * @returns true if allowed, false otherwise
   */
  private validateOrderColumn(column: string): boolean {
    return this.allowedOrderColumns.has(column);
  }

  /**
   * Create a new entity in the Knowledge Graph
   */
  async createEntity(
    options: CreateEntityOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Entity>> {
    const reqContext =
      context || this.createDefaultContext('createEntity', options.userId);

    // Log operation start
    logService.debug('Creating entity', reqContext, {
      service: 'EntityService',
      operation: 'createEntity',
      entityType: options.type,
      metadata: {
        hasName: !!options.name,
        dataSize: JSON.stringify(options.data).length,
        source: options.source || 'manual',
      },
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

        // ✅ Phase 1B: Generate embedding with status tracking
        if (this.entityEmbeddingService && this.entityEmbeddingService.shouldGenerateEmbedding(entity.type)) {
          try {
            // Set status to pending before generation
            await this.entityEmbeddingService.updateEmbeddingStatus(entity.id, 'pending');

            // Generate embedding synchronously
            const result = await this.entityEmbeddingService.generateAndStoreEmbedding(entity);

            if (result.success && result.data?.embeddingGenerated) {
              // Mark as ready on success
              await this.entityEmbeddingService.updateEmbeddingStatus(entity.id, 'ready');
              logger.debug('Embedding generated successfully', {
                entityId: entity.id,
                entityType: entity.type,
              });
            } else {
              // Mark as failed if generation didn't happen
              await this.entityEmbeddingService.updateEmbeddingStatus(entity.id, 'failed');
              logger.warn('Embedding generation did not complete', {
                entityId: entity.id,
                error: result.error,
              });
            }
          } catch (embeddingError) {
            // Non-blocking: entity creation succeeds even if embedding fails
            // Track the error and mark status as failed
            await this.entityEmbeddingService.trackEmbeddingError(
              entity.id,
              entity.type,
              embeddingError as Error
            );
            await this.entityEmbeddingService.updateEmbeddingStatus(entity.id, 'failed');

            logger.warn('Failed to generate embedding for entity, continuing without it', {
              entityId: entity.id,
              entityType: entity.type,
              error: embeddingError instanceof Error ? embeddingError.message : String(embeddingError),
            });
          }
        }

        const duration = performance.now() - startTime;

        // Track KG-specific metrics
        trackKGOperation('create', options.type, duration);

        // Track cache metrics
        const hitRate = this.cacheHits / (this.cacheHits + this.cacheMisses || 1);
        trackCacheMetrics('EntityService', this.entityCache.size, hitRate);

        // Log successful creation
        logService.info('Entity created successfully', reqContext, {
          service: 'EntityService',
          operation: 'createEntity',
          entityId: entity.id,
          entityType: entity.type,
          performance: { duration },
          metadata: {
            cached: true,
            cacheSize: this.entityCache.size,
            embeddingGenerated: !!entity.embedding,
          },
        });

        return entity;
      },
      'createEntity',
      reqContext
    );
  }

  /**
   * Get an entity by ID
   */
  async getEntity(
    id: string,
    context?: RequestContext
  ): Promise<ServiceResult<Entity | null>> {
    const reqContext = context || this.createDefaultContext('getEntity');

    return this.withRetryAndContext(
      async () => {
        const startTime = performance.now();

        // Check cache first
        const cached = this.entityCache.get(id);
        if (cached) {
          this.cacheHits++;

          // Log cache hit
          logService.debug('Entity cache hit', reqContext, {
            service: 'EntityService',
            operation: 'getEntity',
            entityId: id,
            metadata: {
              cacheHit: true,
              hitRate: this.cacheHits / (this.cacheHits + this.cacheMisses),
            },
          });

          return cached;
        }

        this.cacheMisses++;

        // FIX: Add is_current to WHERE clause - database handles filtering
        const stmt = this.prepare(`
        SELECT * FROM entities WHERE id = ? AND is_current = 1
      `);

        const row = stmt.get(id) as any;

        // No need for application-level filtering - database does it
        if (!row) {
          logService.debug('Entity not found', reqContext, {
            service: 'EntityService',
            operation: 'getEntity',
            entityId: id,
          });
          return null;
        }

        const entity = this.rowToEntity(row);

        // Store in cache
        this.entityCache.set(id, entity);

        const duration = performance.now() - startTime;

        // Track KG operation
        trackKGOperation('query', entity.type, duration);

        // Track cache metrics
        const hitRate = this.cacheHits / (this.cacheHits + this.cacheMisses || 1);
        trackCacheMetrics('EntityService', this.entityCache.size, hitRate);

        logService.debug('Entity fetched from database', reqContext, {
          service: 'EntityService',
          operation: 'getEntity',
          entityId: id,
          entityType: entity.type,
          performance: { duration },
          metadata: {
            cacheHit: false,
            addedToCache: true,
          },
        });

        return entity;
      },
      'getEntity',
      reqContext
    );
  }

  /**
   * Get multiple entities by IDs in a single query (batch operation)
   * Eliminates N+1 query problem by fetching all entities at once
   *
   * @param ids - Array of entity IDs to fetch
   * @param context - Optional request context
   * @returns ServiceResult containing array of entities (order preserved, nulls filtered)
   *
   * @example
   * // Fetch email/phone/company entities for 100 contacts in 1 query instead of 300
   * const entityIds = [...emailIds, ...phoneIds, ...companyIds];
   * const entities = await entityService.getEntitiesByIds(entityIds);
   */
  async getEntitiesByIds(
    ids: string[],
    context?: RequestContext
  ): Promise<ServiceResult<Entity[]>> {
    const reqContext = context || this.createDefaultContext('getEntitiesByIds');

    return this.withRetryAndContext(
      async () => {
        // Handle empty input
        if (!ids || ids.length === 0) {
          return [];
        }

        // Chunk large requests to prevent SQLite query planning issues
        // SQLite optimizes best with < 500 parameters
        const CHUNK_SIZE = 500;
        const allEntities: Entity[] = [];

        // Check cache first for all IDs
        const cacheMisses: string[] = [];
        const idSet = new Set(ids); // Deduplicate IDs

        for (const id of idSet) {
          const cached = this.entityCache.get(id);
          if (cached) {
            this.cacheHits++;
            allEntities.push(cached);
          } else {
            this.cacheMisses++;
            cacheMisses.push(id);
          }
        }

        // Process cache misses in chunks
        for (let i = 0; i < cacheMisses.length; i += CHUNK_SIZE) {
          const chunk = cacheMisses.slice(i, i + CHUNK_SIZE);
          const chunkEntities = await this.fetchEntityChunk(chunk);
          allEntities.push(...chunkEntities);
        }

        // Sort results to match input order
        const entityMap = new Map(allEntities.map(e => [e.id, e]));
        return ids
          .map(id => entityMap.get(id))
          .filter((e): e is Entity => e !== undefined);
      },
      'getEntitiesByIds',
      reqContext
    );
  }

  /**
   * Fetch a chunk of entities (internal helper)
   */
  private async fetchEntityChunk(ids: string[]): Promise<Entity[]> {
    // Build SQL query with IN clause
    // FIX: Add is_current to WHERE clause - database handles filtering
    const placeholders = ids.map(() => '?').join(',');
    const query = `
      SELECT * FROM entities
      WHERE id IN (${placeholders})
        AND is_current = 1
      ORDER BY created_at DESC
    `;

    // Execute query with prepared statement caching
    const stmt = this.prepare(query);
    const rows = stmt.all(...ids) as any[];

    // Convert rows to entities and populate cache
    // No need for application-level filtering - database does it
    const entities: Entity[] = [];
    for (const row of rows) {
      const entity = this.rowToEntity(row);
      entities.push(entity);

      // Populate cache
      this.entityCache.set(entity.id, entity);
    }

    return entities;
  }

  /**
   * Update an existing entity
   * SECURITY FIXES:
   * - Added transaction management for atomicity
   * - Added cache invalidation
   * - Improved error handling
   * - Deep merge for nested object updates
   */
  async updateEntity(
    options: UpdateEntityOptions,
    context?: RequestContext
  ): Promise<ServiceResult<Entity>> {
    const reqContext =
      context || this.createDefaultContext('updateEntity', options.userId);

    logService.debug('Updating entity', reqContext, {
      service: 'EntityService',
      operation: 'updateEntity',
      entityId: options.id,
      metadata: {
        hasNameUpdate: !!options.name,
        hasDataUpdate: !!options.data,
      },
    });

    return this.withRetryAndContext(
      async () => {
        const startTime = performance.now();
        const db = this.db.db;

        // 1. Fetch existing entity BEFORE transaction
        const sql = 'SELECT * FROM entities WHERE id = ? AND is_current = 1';
        const stmt = db.prepare(sql);
        const existingRow = stmt.get(options.id) as any;

        // No need for application-level filtering - database does it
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

        // ✅ Use transaction for atomicity - UPDATE ONLY
        try {
          return db.transaction(() => {
          // 5. Update entity - WORKAROUND: Remove is_current from WHERE due to better-sqlite3 bug
          // We already validated is_current in step 1 with application-level filtering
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
          const updateStmt = db.prepare(updateSql);  // Bypass cache

          const updateParams = [
            updatedName,
            JSON.stringify(sanitizedData),
            options.confidence !== undefined
              ? options.confidence
              : existing.confidence,
            now.toISOString(),
            options.userId || null,
            options.id
            // NOTE: is_current check removed from WHERE due to better-sqlite3 parameter binding bug
            // Already validated with application-level filtering in step 1
          ];

          const result = updateStmt.run(...updateParams);

          if (result.changes === 0) {
            throw new Error(`Entity ${options.id} not found or update failed`);
          }

          // 7. ✅ Invalidate cache BEFORE fetching updated data
          this.entityCache.delete(options.id);

          // 8. Query updated entity - FIX: Add is_current to WHERE clause
          const fetchStmt = db.prepare('SELECT * FROM entities WHERE id = ? AND is_current = 1');
          const updatedRow = fetchStmt.get(options.id) as any;

          // No need for application-level filtering - database does it
          if (!updatedRow) {
            throw new Error(`Entity ${options.id} not found after update`);
          }

          const updatedEntity = this.rowToEntity(updatedRow);

          // 9. ✅ Repopulate cache with fresh data
          this.entityCache.set(options.id, updatedEntity);

          // ✅ Phase 1B: Regenerate embedding with status tracking if searchable fields changed
          if (this.entityEmbeddingService && options.data) {
            const fieldsChanged = this.entityEmbeddingService.hasSearchableFieldsChanged(
              existing,
              options.data
            );

            if (fieldsChanged) {
              try {
                // Set status to pending before regeneration
                await this.entityEmbeddingService.updateEmbeddingStatus(updatedEntity.id, 'pending');

                // Regenerate embedding
                const result = await this.entityEmbeddingService.generateAndStoreEmbedding(updatedEntity);

                if (result.success && result.data?.embeddingGenerated) {
                  // Mark as ready on success
                  await this.entityEmbeddingService.updateEmbeddingStatus(updatedEntity.id, 'ready');
                  logger.info('Embedding regenerated after entity update', {
                    entityId: updatedEntity.id,
                    entityType: updatedEntity.type,
                  });
                } else {
                  // Mark as failed if regeneration didn't happen
                  await this.entityEmbeddingService.updateEmbeddingStatus(updatedEntity.id, 'failed');
                  logger.warn('Embedding regeneration did not complete', {
                    entityId: updatedEntity.id,
                    error: result.error,
                  });
                }
              } catch (embeddingError) {
                // Non-blocking: entity update succeeds even if embedding regeneration fails
                // Track the error and mark status as failed
                await this.entityEmbeddingService.trackEmbeddingError(
                  updatedEntity.id,
                  updatedEntity.type,
                  embeddingError as Error
                );
                await this.entityEmbeddingService.updateEmbeddingStatus(updatedEntity.id, 'failed');

                logger.warn('Failed to regenerate embedding after entity update', {
                  entityId: updatedEntity.id,
                  error: embeddingError instanceof Error ? embeddingError.message : String(embeddingError),
                });
              }
            }
          }

          // Track KG operation
          trackKGOperation('update', updatedEntity.type, performance.now() - startTime);

          // 10. ✅ Refresh contact list cache if Contact entity (async, non-blocking)
          if (updatedEntity.type === 'Contact') {
            // Schedule cache refresh asynchronously (don't block transaction)
            setImmediate(() => {
              this.refreshContactCache(options.id).catch((err) => {
                // Use electron logger if available, fallback to console
                if (typeof console !== 'undefined') {
                  console.error('Failed to refresh contact cache', {
                    entityId: options.id,
                    error: err,
                  });
                }
              });
            });
          }

          logService.info('Entity updated successfully', reqContext, {
            service: 'EntityService',
            operation: 'updateEntity',
            entityId: updatedEntity.id,
            entityType: updatedEntity.type,
            metadata: {
              cacheInvalidated: true,
              embeddingRegenerated: !!updatedEntity.embedding,
            },
          });

            return updatedEntity;
          })(); // CRITICAL: Call transaction immediately
        } catch (error) {
          const errorMsg = error instanceof Error ? error.message : String(error);

          structuredLogger.error('Failed to update entity', reqContext, {
            error: error as Error,
            service: 'EntityService',
            operation: 'updateEntity',
            context: {
              entityId: options.id,
            },
          });

          console.error('updateEntity transaction failed:', errorMsg, error);
          throw error;
        }
      },
      'updateEntity',
      reqContext
    );
  }

  /**
   * Deep merge entity data (handles nested objects)
   * @param existing - Existing entity properties
   * @param updates - Update payload
   * @returns Merged properties object
   */
  private mergeEntityData(
    existing: Record<string, any>,
    updates: Record<string, any>
  ): Record<string, any> {
    const merged = { ...existing };

    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === undefined) {
        // Explicitly remove the field
        delete merged[key];
      } else if (
        typeof value === 'object' &&
        !Array.isArray(value) &&
        typeof existing[key] === 'object' &&
        existing[key] !== null &&
        !Array.isArray(existing[key])
      ) {
        // Deep merge for nested objects (not arrays)
        merged[key] = this.mergeEntityData(existing[key], value);
      } else {
        // Overwrite primitive values and arrays
        merged[key] = value;
      }
    }

    return merged;
  }

  /**
   * Delete an entity (soft delete by marking as not current)
   */
  async deleteEntity(
    id: string,
    userId?: string,
    context?: RequestContext
  ): Promise<ServiceResult<void>> {
    const reqContext =
      context || this.createDefaultContext('deleteEntity', userId);

    // Log deletion attempt (important for audit)
    logService.warn('Deleting entity', reqContext, {
      service: 'EntityService',
      operation: 'deleteEntity',
      entityId: id,
      metadata: {
        action: 'delete',
        irreversible: true,
      },
    });

    const startTime = performance.now();

    return this.withRetryAndContext(
      async () => {
        const db = this.db.db;

        // Get entity type before deletion
        const entity = this.entityCache.get(id);
        const entityType = entity?.type || 'Unknown';

        // ✅ Use transaction for atomicity
        return db.transaction(() => {
          const now = new Date().toISOString();

          // Use placeholder for is_current instead of literal to avoid parameter binding issues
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

          // ✅ Invalidate entity cache after successful delete
          this.entityCache.delete(id);

          const duration = performance.now() - startTime;

          // Track KG operation
          trackKGOperation('delete', entityType as EntityType, duration);

          logService.info('Entity deleted successfully', reqContext, {
            service: 'EntityService',
            operation: 'deleteEntity',
            entityId: id,
            entityType,
            performance: { duration },
          });
        })(); // CRITICAL: Call transaction immediately
      },
      'deleteEntity',
      reqContext
    );
  }

  /**
   * Query entities with filters
   */
  async queryEntities(
    options: QueryEntityOptions
  ): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
       
      async () => {
        // Validate pagination parameters
        const paginationResult = this.validationService.validatePagination(
          options.limit,
          options.offset
        );

        if (!paginationResult.success) {
          throw new Error(
            `Pagination validation failed: ${paginationResult.error || 'Unknown validation error'}`
          );
        }

        const limit = options.limit || 100;
        const offset = options.offset || 0;
        let query = 'SELECT * FROM entities WHERE 1=1';
        const params: any[] = [];

        if (options.type) {
          query += ' AND type = ?';
          params.push(options.type);
        }

        if (options.name) {
          query += ' AND name LIKE ?';
          params.push(`%${options.name}%`);
        }

        if (options.is_current !== undefined) {
          query += ' AND is_current = ?';
          params.push(options.is_current ? 1 : 0);
        } else {
          // Default to current entities only
          query += ' AND is_current = 1';
        }

        // Add properties filter if provided (SECURITY: validate JSON paths)
        if (options.properties) {
          for (const [key, value] of Object.entries(options.properties)) {
            if (!this.validateJsonPath(key)) {
              throw new Error(
                `Invalid property filter: ${key} not in allowlist`
              );
            }
            query += ` AND json_extract(properties, ?) = ?`;
            params.push(`$.${key}`);
            params.push(value);
          }
        }

        // Add ORDER BY clause with security validation
        const orderBy = options.orderBy || 'created_at';
        const orderDirection = options.orderDirection || 'desc';

        // SECURITY: Allowlist of valid column names to prevent SQL injection
        const ALLOWED_ORDER_COLUMNS = new Set([
          'id', 'type', 'name', 'created_at', 'updated_at', 'confidence', 'source'
        ]);

        if (!ALLOWED_ORDER_COLUMNS.has(orderBy)) {
          throw new Error(`Invalid ORDER BY column: ${orderBy}. Only allowed columns can be used for sorting.`);
        }

        if (orderDirection !== 'asc' && orderDirection !== 'desc') {
          throw new Error(`Invalid ORDER BY direction: ${orderDirection}. Must be 'asc' or 'desc'.`);
        }

        query += ` ORDER BY ${orderBy} ${orderDirection.toUpperCase()}`;

        query += ' LIMIT ?';
        params.push(limit);

        if (offset > 0) {
          query += ' OFFSET ?';
          params.push(offset);
        }

        try {
          const stmt = this.prepare(query);
          const rows = stmt.all(...params) as any[];

          return rows.map((row) => this.rowToEntity(row));
        } catch (error) {
          // Enhanced error logging for parameter binding issues
          const errorMsg = error instanceof Error ? error.message : String(error);
          throw new Error(
            `Query execution failed: ${errorMsg}\nQuery: ${query}\nParams count: ${params.length}\nParams: ${JSON.stringify(params)}`
          );
        }
      },
      {
        service: this.serviceName,
        operation: 'queryEntities',
      }
    );
  }

  /**
   * Get entities by type
   */
  async getEntitiesByType(
    type: EntityType,
    limit?: number
  ): Promise<ServiceResult<Entity[]>> {
    return this.queryEntities({ type, limit });
  }

  /**
   * Search entities by name (case-insensitive)
   */
  async searchByName(
    name: string,
    type?: EntityType
  ): Promise<ServiceResult<Entity[]>> {
    return this.queryEntities({ name, type });
  }

  /**
   * Check if an entity exists
   */
  async exists(id: string): Promise<ServiceResult<boolean>> {
    return safeExecute(
      async () => {
        const stmt = this.prepare(`
        SELECT COUNT(*) as count FROM entities WHERE id = ? AND is_current = 1
      `);

        const result = stmt.get(id) as any;
        return result.count > 0;
      },
      {
        service: this.serviceName,
        operation: 'exists',
      }
    );
  }

  /**
   * Batch create entities
   * FIXED: Rewritten to use synchronous transaction (better-sqlite3 requirement)
   */
  async batchCreate(
    entities: CreateEntityOptions[]
  ): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        const db = this.db.db;

        // Step 1: Validate ALL entities BEFORE transaction
        for (const entityOptions of entities) {
          const validationResult = await this.validationService.validateEntity(
            entityOptions.type,
            entityOptions.data
          );

          if (!validationResult.success) {
            throw new Error(
              `Entity validation failed for ${entityOptions.type}: ${validationResult.error || 'Unknown validation error'}`
            );
          }
        }

        // Step 2: Execute transaction synchronously (match batchCreateEntities pattern)
        return db.transaction(() => {
          const created: Entity[] = [];

          // Use cached statement via this.prepare()
          const insertStmt = this.prepare(`
            INSERT INTO entities (id, type, name, properties, confidence, is_current, created_at, source)
            VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, ?)
          `);

          for (const entityOptions of entities) {
            // Sanitize data (synchronous)
            const validatedData = this.validationService.sanitizeEntityData(
              entityOptions.type,
              entityOptions.data
            );

            // Generate entity fields
            const id = uuidv4();
            const name =
              entityOptions.name ||
              this.extractEntityName(entityOptions.type, validatedData);
            const properties = JSON.stringify(validatedData);
            const confidence = entityOptions.confidence || 1.0;
            const source = entityOptions.source || 'manual';
            const now = new Date().toISOString();

            // Execute INSERT (SQLite doesn't support RETURNING in better-sqlite3)
            insertStmt.run(
              id,
              entityOptions.type,
              name,
              properties,
              confidence,
              source
            );

            // Create the entity object to return
            const entity: Entity = {
              id,
              type: entityOptions.type,
              name,
              properties: JSON.parse(properties),
              confidence,
              source,
              is_current: true,
              created_at: new Date(now),
              updated_at: new Date(now),
            };

            created.push(entity);

            // Populate cache
            this.entityCache.set(id, entity);
          }

          return created;
        })(); // CRITICAL: Call transaction immediately with ()()
      },
      {
        service: this.serviceName,
        operation: 'batchCreate',
      }
    );
  }

  /**
   * Get entity history (temporal versions)
   */
  async getEntityHistory(id: string): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        const stmt = this.prepare(`
        SELECT * FROM entities
        WHERE id = ?
        ORDER BY created_at DESC
      `);

        const rows = stmt.all(id) as any[];
        return rows.map((row) => this.rowToEntity(row));
      },
      {
        service: this.serviceName,
        operation: 'queryEntities',
      }
    );
  }

  /**
   * Get contact list using cached table for 100x performance improvement
   * Uses contact_list_cache for fast list queries instead of slow virtual view
   *
   * @param options - Filtering, pagination, and sorting options
   * @returns ServiceResult containing ContactListItem array
   */
  async getContactList(
    options: ContactListOptions = {}
  ): Promise<ServiceResult<ContactListItem[]>> {
    return safeExecute(
      async () => {
        // Validate pagination parameters
        const paginationResult = this.validationService.validatePagination(
          options.limit,
          options.offset
        );

        if (!paginationResult.success) {
          throw new Error(
            `Pagination validation failed: ${paginationResult.error || 'Unknown validation error'}`
          );
        }

        // Use cached table (100x faster than view)
        let sql = 'SELECT * FROM contact_list_cache WHERE 1=1';
        const params: any[] = [];

        // Search filter (name or email)
        if (options.search) {
          sql += ' AND (name LIKE ? OR primary_email LIKE ?)';
          const searchPattern = `%${options.search}%`;
          params.push(searchPattern, searchPattern);
        }

        // Company filter
        if (options.companyId) {
          sql += ' AND current_company_id = ?';
          params.push(options.companyId);
        }

        // Tag filter
        if (options.tags && options.tags.length > 0) {
          sql +=
            ' AND (' + options.tags.map(() => 'tags LIKE ?').join(' OR ') + ')';
          options.tags.forEach((tag) => params.push(`%"${tag}"%`)); // Search in JSON array
        }

        // Contact method filters
        if (options.hasEmail) {
          sql += ' AND primary_email IS NOT NULL';
        }
        if (options.hasPhone) {
          sql += ' AND primary_phone IS NOT NULL';
        }

        // Ordering (with security allowlist)
        const orderBy =
          options.orderBy && this.allowedCacheOrderColumns.has(options.orderBy)
            ? options.orderBy
            : 'name';
        const orderDirection =
          options.orderDirection === 'DESC' ? 'DESC' : 'ASC';
        sql += ` ORDER BY ${orderBy} ${orderDirection}`;

        // Pagination
        const limit = Math.min(options.limit || 50, 1000); // Cap at 1000 for performance
        const offset = options.offset || 0;
        sql += ' LIMIT ? OFFSET ?';
        params.push(limit, offset);

        const stmt = this.prepare(sql);
        const results = stmt.all(...params) as any[];

        // Convert database rows to ContactListItem objects
        const contacts: ContactListItem[] = results.map((row) => ({
          id: row.id,
          name: row.name,
          first_name: row.first_name,
          last_name: row.last_name,
          primary_email: row.primary_email,
          primary_phone: row.primary_phone,
          email_count: row.email_count || 0,
          phone_count: row.phone_count || 0,
          current_company: row.current_company,
          current_company_id: row.current_company_id,
          current_position: row.current_position,
          linkedin_url: row.linkedin_url,
          tags: row.tags,
          tag_count: row.tag_count || 0,
          last_interaction_date: row.last_interaction_date
            ? new Date(row.last_interaction_date)
            : undefined,
          last_interaction_type: row.last_interaction_type,
          note_count: row.note_count || 0,
          meeting_count: row.meeting_count || 0,
          confidence: row.confidence || 1.0,
          created_at: new Date(row.created_at),
          cached_at: new Date(row.cached_at),
        }));

        return contacts;
      },
      {
        service: this.serviceName,
        operation: 'getContactList',
      }
    );
  }

  /**
   * Force refresh cache for specific contact
   * Triggers will automatically refresh when we update the entity
   *
   * @param contactId - Contact entity ID to refresh cache for
   * @returns ServiceResult indicating success or failure
   */
  async refreshContactCache(contactId: string): Promise<ServiceResult<void>> {
    return safeExecute(
      async () => {
        await this.validateContactExists(contactId);
        await this.ensureCacheEntryExists(contactId);
        await this.recalculateAllCacheFields(contactId);
      },
      {
        service: this.serviceName,
        operation: 'refreshContactCache',
      }
    );
  }

  /**
   * Validate that contact exists and is indeed a contact
   */
  private async validateContactExists(contactId: string): Promise<void> {
    const existsResult = await this.exists(contactId);
    if (!existsResult.success || !existsResult.data) {
      throw new Error(`Contact ${contactId} not found`);
    }

    const entityResult = await this.getEntity(contactId);
    if (!entityResult.success || !entityResult.data) {
      throw new Error(`Failed to fetch contact ${contactId}`);
    }

    if (entityResult.data.type !== 'Contact') {
      throw new Error(
        `Entity ${contactId} is not a Contact (type: ${entityResult.data.type})`
      );
    }
  }

  /**
   * Ensure cache entry exists for contact
   */
  private async ensureCacheEntryExists(contactId: string): Promise<void> {
    const stmt = this.prepare(`
      UPDATE contact_list_cache
      SET cached_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);

    const result = stmt.run(contactId);

    if (result.changes === 0) {
      // Cache entry doesn't exist, create it
      const insertStmt = this.prepare(`
        INSERT OR REPLACE INTO contact_list_cache (
          id, name, first_name, last_name, linkedin_url,
          confidence, created_at, cached_at
        )
        SELECT
          id, name,
          json_extract(properties, '$.first_name'),
          json_extract(properties, '$.last_name'),
          json_extract(properties, '$.linkedin_url'),
          confidence, created_at, CURRENT_TIMESTAMP
        FROM entities
        WHERE id = ? AND type = 'Contact' AND is_current = 1
      `);

      insertStmt.run(contactId);
    }
  }

  /**
   * Recalculate all cache fields for a contact
   */
  private async recalculateAllCacheFields(contactId: string): Promise<void> {
    const updateStmt = this.prepare(this.getCacheUpdateSql());
    updateStmt.run(
      contactId,
      contactId,
      contactId,
      contactId,
      contactId,
      contactId,
      contactId,
      contactId,
      contactId,
      contactId,
      contactId,
      contactId,
      contactId,
      contactId
    );
  }

  /**
   * Get the SQL for updating all cache fields
   */
  private getCacheUpdateSql(): string {
    return `
      UPDATE contact_list_cache
      SET
        primary_email = (
          SELECT e.properties->>'$.address'
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Email'
            AND COALESCE(json_extract(r.properties, '$.is_primary'), 'false') = 'true'
          LIMIT 1
        ),
        primary_phone = (
          SELECT p.properties->>'$.number'
          FROM entities p
          JOIN relations r ON r.to_entity_id = p.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND p.is_current = 1
            AND p.type = 'Phone'
            AND COALESCE(json_extract(r.properties, '$.is_primary'), 'false') = 'true'
          LIMIT 1
        ),
        email_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_email'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Email'
        ),
        phone_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities p ON r.to_entity_id = p.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_phone'
            AND r.is_current = 1
            AND p.is_current = 1
            AND p.type = 'Phone'
        ),
        current_company = (
          SELECT e.name
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'works_at'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Company'
            AND (r.properties->>'$.is_current' = 'true' OR r.properties->>'$.is_current' IS NULL)
          ORDER BY r.created_at DESC
          LIMIT 1
        ),
        current_company_id = (
          SELECT r.to_entity_id
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'works_at'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Company'
            AND (r.properties->>'$.is_current' = 'true' OR r.properties->>'$.is_current' IS NULL)
          ORDER BY r.created_at DESC
          LIMIT 1
        ),
        current_position = (
          SELECT json_extract(r.properties, '$.position')
          FROM entities e
          JOIN relations r ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'works_at'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Company'
            AND (r.properties->>'$.is_current' = 'true' OR r.properties->>'$.is_current' IS NULL)
          ORDER BY r.created_at DESC
          LIMIT 1
        ),
        tags = (
          SELECT json_group_array(e.name)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_tag'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Tag'
        ),
        tag_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_tag'
            AND r.is_current = 1
            AND e.is_current = 1
            AND e.type = 'Tag'
        ),
        last_interaction_date = (
          SELECT MAX(e.created_at)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type IN ('participated_in', 'has_note')
            AND r.is_current = 1
            AND e.type IN ('Meeting', 'Call', 'Note')
            AND e.is_current = 1
        ),
        last_interaction_type = (
          SELECT e.type
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type IN ('participated_in', 'has_note')
            AND r.is_current = 1
            AND e.type IN ('Meeting', 'Call', 'Note')
            AND e.is_current = 1
          ORDER BY e.created_at DESC
          LIMIT 1
        ),
        meeting_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'participated_in'
            AND e.type = 'Meeting'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        note_count = (
          SELECT COUNT(*)
          FROM relations r
          JOIN entities e ON r.to_entity_id = e.id
          WHERE r.from_entity_id = ?
            AND r.relation_type = 'has_note'
            AND e.type = 'Note'
            AND r.is_current = 1
            AND e.is_current = 1
        ),
        cached_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `;
  }

  /**
   * Get contact list performance statistics
   * Useful for monitoring cache effectiveness
   *
   * @returns ServiceResult with cache statistics
   */
  async getContactListStats(): Promise<
    ServiceResult<{
      cached_contacts: number;
      oldest_cache_entry: Date | null;
      newest_cache_entry: Date | null;
      avg_email_count: number;
      avg_phone_count: number;
      contacts_with_company: number;
      contacts_with_interactions: number;
    }>
  > {
    return safeExecute(
      async () => {
        const stmt = this.prepare(`
          SELECT
            COUNT(*) as cached_contacts,
            MIN(cached_at) as oldest_cache_entry,
            MAX(cached_at) as newest_cache_entry,
            AVG(CAST(email_count AS REAL)) as avg_email_count,
            AVG(CAST(phone_count AS REAL)) as avg_phone_count,
            COUNT(CASE WHEN current_company_id IS NOT NULL THEN 1 END) as contacts_with_company,
            COUNT(CASE WHEN last_interaction_date IS NOT NULL THEN 1 END) as contacts_with_interactions
          FROM contact_list_cache
        `);

        const result = stmt.get() as any;

        return {
          cached_contacts: result.cached_contacts || 0,
          oldest_cache_entry: result.oldest_cache_entry
            ? new Date(result.oldest_cache_entry)
            : null,
          newest_cache_entry: result.newest_cache_entry
            ? new Date(result.newest_cache_entry)
            : null,
          avg_email_count: result.avg_email_count || 0,
          avg_phone_count: result.avg_phone_count || 0,
          contacts_with_company: result.contacts_with_company || 0,
          contacts_with_interactions: result.contacts_with_interactions || 0,
        };
      },
      {
        service: this.serviceName,
        operation: 'getContactListStats',
      }
    );
  }

  // Helper methods

   
  private extractEntityName(
    type: EntityType,
    data: Record<string, any>
  ): string {
    switch (type) {
      case 'Contact':
        return (
          `${data.first_name || ''} ${data.last_name || ''}`.trim() ||
          'Unnamed Contact'
        );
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

  // Cache management methods
  clearEntityCache(): void {
    this.entityCache.clear();
    this.cacheHits = 0;
    this.cacheMisses = 0;
  }

  getCacheStats() {
    const total = this.cacheHits + this.cacheMisses;
    return {
      hits: this.cacheHits,
      misses: this.cacheMisses,
      hitRate: total > 0 ? (this.cacheHits / total) * 100 : 0,
      size: this.entityCache.size,
      max: this.entityCache.max || 0,
    };
  }

  async warmCache(entityIds: string[]): Promise<void> {
    const stmt = this.prepare(`
      SELECT * FROM entities
      WHERE id IN (${entityIds.map(() => '?').join(',')})
      AND is_current = 1
    `);

    const entities = stmt.all(...entityIds);

    entities.forEach((row: any) => {
      const entity = this.rowToEntity(row);
      this.entityCache.set(entity.id, entity);
    });
  }

  /**
   * Get navigation info for an entity (previous and next IDs)
   * Optimized for cursor-based navigation without loading all entities
   */
  async getEntityNavigation(
    currentId: string,
    entityType?: EntityType
  ): Promise<ServiceResult<{ previousId?: string; nextId?: string }>> {
    return safeExecute(
      async () => {
        const startTime = performance.now();

        // Get current entity to determine its type if not provided
        let type = entityType;
        if (!type) {
          const currentEntity = await this.getEntity(currentId);
          if (!currentEntity.success || !currentEntity.data) {
            return { previousId: undefined, nextId: undefined };
          }
          type = currentEntity.data.type;
        }

        // Get previous entity ID (ordered by created_at DESC, then by id for consistency)
        const prevStmt = this.prepare(`
          SELECT id FROM entities
          WHERE type = ?
            AND is_current = 1
            AND (created_at < (SELECT created_at FROM entities WHERE id = ?)
                 OR (created_at = (SELECT created_at FROM entities WHERE id = ?) AND id < ?))
          ORDER BY created_at DESC, id DESC
          LIMIT 1
        `);

        const prevRow = prevStmt.get(type, currentId, currentId, currentId) as any;
        const previousId = prevRow?.id;

        // Get next entity ID (ordered by created_at ASC, then by id for consistency)
        const nextStmt = this.prepare(`
          SELECT id FROM entities
          WHERE type = ?
            AND is_current = 1
            AND (created_at > (SELECT created_at FROM entities WHERE id = ?)
                 OR (created_at = (SELECT created_at FROM entities WHERE id = ?) AND id > ?))
          ORDER BY created_at ASC, id ASC
          LIMIT 1
        `);

        const nextRow = nextStmt.get(type, currentId, currentId, currentId) as any;
        const nextId = nextRow?.id;

        const duration = performance.now() - startTime;

        // Track navigation query performance as a query operation
        trackKGOperation('query', type || 'unknown', duration);

        logService.debug(
          'Entity navigation query completed',
          undefined as any,
          {
            service: 'EntityService',
            operation: 'getEntityNavigation',
            entityId: currentId,
            entityType: type,
            performance: { duration },
            metadata: {
              has_previous: !!previousId,
              has_next: !!nextId,
            },
          }
        );

        return { previousId, nextId };
      },
      {
        context: 'getEntityNavigation',
        additionalData: { entityId: currentId, entityType },
      }
    );
  }

  // Batch Operations

  /**
   * Batch create multiple entities in a single transaction
   */
  async batchCreateEntities(
    entities: Array<{
      type: EntityType;
      name: string;
      data: any;
      confidence?: number;
    }>
  ): Promise<ServiceResult<BatchCreateResult>> {
    return safeExecute(
      async () => {
        const result: BatchCreateResult = {
          total: entities.length,
          successful: 0,
          failed: 0,
          errors: [],
          entities: [],
        };

        if (!this.db?.db?.transaction) {
          throw new Error('Database transaction not available');
        }

        return this.db.db.transaction(() => {
          const stmt = this.prepare(`
            INSERT INTO entities (id, type, name, properties, confidence, is_current, created_at)
            VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP)
            RETURNING *
          `);

          entities.forEach((entity, index) => {
            try {
              const id = uuidv4();
              const properties = JSON.stringify(entity.data || {});
              const confidence = entity.confidence || 1.0;

              const created = stmt.get(
                id,
                entity.type,
                entity.name,
                properties,
                confidence
              );

              if (created) {
                const entityResult = this.rowToEntity(created);
                result.entities.push(entityResult);
                result.successful++;

                // Populate cache
                this.entityCache.set(id, entityResult);
              }
            } catch (error) {
              result.failed++;
              result.errors.push({
                index,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          });

          return result;
        })();
      },
      {
        service: this.serviceName,
        operation: 'batchCreateEntities',
      }
    );
  }

  /**
   * Batch update multiple entities in a single transaction
   */
  async batchUpdateEntities(
    updates: Array<{
      id: string;
      name?: string;
      data?: any;
      confidence?: number;
    }>
  ): Promise<ServiceResult<BatchUpdateResult>> {
    return safeExecute(
      async () => {
        const result: BatchUpdateResult = {
          total: updates.length,
          successful: 0,
          failed: 0,
          errors: [],
          entities: [],
        };

        if (!this.db?.db?.transaction) {
          throw new Error('Database transaction not available');
        }

        return this.db.db.transaction(() => {
          const stmt = this.prepare(`
            UPDATE entities
            SET
              name = COALESCE(?, name),
              properties = COALESCE(?, properties),
              confidence = COALESCE(?, confidence),
              updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND is_current = 1
            RETURNING *
          `);

          updates.forEach((update, index) => {
            try {
              // Invalidate cache first
              this.entityCache.delete(update.id);

              const properties = update.data
                ? JSON.stringify(update.data)
                : null;

              const updated = stmt.get(
                update.name || null,
                properties,
                update.confidence || null,
                update.id
              );

              if (updated) {
                const entityResult = this.rowToEntity(updated);
                result.entities.push(entityResult);
                result.successful++;

                // Update cache
                this.entityCache.set(update.id, entityResult);
              } else {
                result.failed++;
                result.errors.push({
                  index,
                  error: `Entity ${update.id} not found`,
                });
              }
            } catch (error) {
              result.failed++;
              result.errors.push({
                index,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          });

          return result;
        })();
      },
      {
        service: this.serviceName,
        operation: 'batchUpdateEntities',
      }
    );
  }

  /**
   * Batch delete multiple entities in a single transaction
   */
  async batchDeleteEntities(
    ids: string[],
    userId?: string
  ): Promise<ServiceResult<BatchDeleteResult>> {
    return safeExecute(
      async () => {
        const result: BatchDeleteResult = {
          total: ids.length,
          successful: 0,
          failed: 0,
          errors: [],
        };

        if (!this.db?.db?.transaction) {
          throw new Error('Database transaction not available');
        }

        return this.db.db.transaction(() => {
          const stmt = this.prepare(`
            UPDATE entities
            SET
              is_current = 0,
              valid_to = CURRENT_TIMESTAMP,
              updated_at = CURRENT_TIMESTAMP,
              updated_by = ?
            WHERE id = ? AND is_current = 1
          `);

          ids.forEach((id, index) => {
            try {
              const deleteResult = stmt.run(userId, id);

              if (deleteResult.changes > 0) {
                result.successful++;
                // Invalidate cache
                this.entityCache.delete(id);
              } else {
                result.failed++;
                result.errors.push({
                  index,
                  error: `Entity ${id} not found`,
                });
              }
            } catch (error) {
              result.failed++;
              result.errors.push({
                index,
                error: error instanceof Error ? error.message : String(error),
              });
            }
          });

          return result;
        })();
      },
      {
        service: this.serviceName,
        operation: 'batchDeleteEntities',
      }
    );
  }

  /**
   * Batch get multiple entities by IDs
   */
  async batchGetEntities(ids: string[]): Promise<ServiceResult<Entity[]>> {
    return safeExecute(
      async () => {
        const results: Entity[] = [];
        const cacheMisses: string[] = [];

        // Check cache first
        for (const id of ids) {
          const cached = this.entityCache.get(id);
          if (cached) {
            this.cacheHits++;
            results.push({
              ...cached,
              metadata: { source: 'app-cache' },
            } as Entity);
          } else {
            this.cacheMisses++;
            cacheMisses.push(id);
          }
        }

        // Fetch cache misses from database
        if (cacheMisses.length > 0) {
          const stmt = this.prepare(`
            SELECT * FROM entities
            WHERE id IN (${cacheMisses.map(() => '?').join(',')})
            AND is_current = 1
          `);

          const dbResults = stmt.all(...cacheMisses);

          dbResults.forEach((row: any) => {
            const entity = this.rowToEntity(row);

            // Add to cache
            this.entityCache.set(entity.id, entity);

            results.push({
              ...entity,
              metadata: { source: 'database' },
            } as Entity);
          });
        }

        // Sort results to match input order
        return ids
          .map((id) => results.find((entity) => entity.id === id))
          .filter(Boolean) as Entity[];
      },
      {
        service: this.serviceName,
        operation: 'batchGetEntities',
      }
    );
  }
}
