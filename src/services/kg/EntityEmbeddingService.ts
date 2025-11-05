/**
 * Entity Embedding Service
 * Orchestrates embedding generation for entities in the Knowledge Graph
 *
 * This service handles:
 * - Automatic embedding generation during entity creation
 * - Embedding regeneration during entity updates
 * - Background processing queue for async operations
 * - Graceful degradation when embedding services unavailable
 */

import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import type { Entity, EntityType } from './EntityService';
import type { TransformersService } from './TransformersService';
import type { IVectorRepository } from '../../repositories/interfaces/IVectorRepository';
import type { IEntityRepository } from '../../repositories/interfaces/IEntityRepository';
import type { IEntityEmbeddingService } from './interfaces/IEntityEmbeddingService';
import { logger } from '../../utils/logger';

export interface EmbeddingGenerationOptions {
  entityId: string;
  entityType: EntityType;
  text: string;
  priority?: 'high' | 'normal' | 'low';
}

export interface EmbeddingGenerationResult {
  entityId: string;
  success: boolean;
  embeddingGenerated: boolean;
  error?: string;
}

/**
 * EntityEmbeddingService orchestrates embedding generation lifecycle
 *
 * Design Philosophy:
 * - Non-blocking: Embedding generation failures don't block entity creation
 * - Eventual consistency: Embeddings may be generated asynchronously
 * - Graceful degradation: App functions without embeddings if services unavailable
 */
export class EntityEmbeddingService extends BaseService implements IEntityEmbeddingService {
  private transformersService?: TransformersService;
  private vectorRepository?: IVectorRepository;
  private entityRepository?: IEntityRepository;

  // Track embedding queue for async processing
  private embeddingQueue: EmbeddingGenerationOptions[] = [];
  private isProcessing = false;

  constructor(
    db: DatabaseService,
    transformersService?: TransformersService,
    vectorRepository?: IVectorRepository,
    entityRepository?: IEntityRepository
  ) {
    super('EntityEmbeddingService', db);
    this.transformersService = transformersService;
    this.vectorRepository = vectorRepository;
    this.entityRepository = entityRepository;
  }

  protected async initializeService(): Promise<void> {
    logger.info('EntityEmbeddingService initialized', {
      hasTransformersService: !!this.transformersService,
      hasVectorRepository: !!this.vectorRepository,
    });
  }

  /**
   * Check if embedding generation is available
   */
  isAvailable(): boolean {
    return !!this.transformersService && !!this.vectorRepository;
  }

  /**
   * Determine if entity type should have embeddings
   */
  shouldGenerateEmbedding(entityType: EntityType): boolean {
    const embeddableTypes: EntityType[] = [
      'Contact',
      'Company',
      'Email',
      'Phone',
      'Meeting',
      'Note',
    ];
    return embeddableTypes.includes(entityType);
  }

  /**
   * Convert entity to searchable text for embedding generation
   */
  entityToSearchableText(entity: Entity): string {
    const parts: string[] = [];

    // Always include entity name and type
    if (entity.name) parts.push(entity.name);
    parts.push(entity.type);

    // Extract type-specific properties
    const props = entity.properties || {};

    switch (entity.type) {
      case 'Contact':
        if (props.first_name) parts.push(props.first_name);
        if (props.last_name) parts.push(props.last_name);
        if (props.email) parts.push(props.email);
        if (props.company) parts.push(props.company);
        if (props.job_title) parts.push(props.job_title);
        if (props.title) parts.push(props.title);
        if (props.bio) parts.push(props.bio);
        if (props.notes) parts.push(props.notes);
        break;

      case 'Company':
        if (props.name) parts.push(props.name);
        if (props.description) parts.push(props.description);
        if (props.industry) parts.push(props.industry);
        if (props.location) parts.push(props.location);
        if (props.website) parts.push(props.website);
        break;

      case 'Email':
        if (props.address) parts.push(props.address);
        break;

      case 'Phone':
        if (props.number) parts.push(props.number);
        break;

      case 'Meeting':
        if (props.title) parts.push(props.title);
        if (props.description) parts.push(props.description);
        if (props.agenda) parts.push(props.agenda);
        break;

      case 'Note':
        if (props.content) parts.push(props.content);
        if (props.title) parts.push(props.title);
        break;

      default:
        // For other types, include name and any text-like properties
        Object.values(props).forEach((value) => {
          if (typeof value === 'string' && value.length > 0 && value.length < 500) {
            parts.push(value);
          }
        });
    }

    return parts.filter(Boolean).join(' ').trim();
  }

  /**
   * Generate and store embedding for an entity (synchronous)
   *
   * @param entity - Entity to generate embedding for
   * @returns Result indicating success/failure
   */
  async generateAndStoreEmbedding(entity: Entity): Promise<ServiceResult<EmbeddingGenerationResult>> {
    const result: EmbeddingGenerationResult = {
      entityId: entity.id,
      success: false,
      embeddingGenerated: false,
    };

    try {
      // Check if services are available
      if (!this.isAvailable()) {
        logger.debug('Embedding services not available, skipping', {
          entityId: entity.id,
          entityType: entity.type,
        });
        return {
          success: true,
          data: {
            ...result,
            success: true,
            embeddingGenerated: false,
          },
        };
      }

      // Check if entity type should have embedding
      if (!this.shouldGenerateEmbedding(entity.type)) {
        logger.debug('Entity type does not require embedding', {
          entityId: entity.id,
          entityType: entity.type,
        });
        return {
          success: true,
          data: {
            ...result,
            success: true,
            embeddingGenerated: false,
          },
        };
      }

      // Extract searchable text
      const text = this.entityToSearchableText(entity);
      if (!text || text.length < 3) {
        logger.warn('Insufficient text for embedding generation', {
          entityId: entity.id,
          entityType: entity.type,
          textLength: text.length,
        });
        return {
          success: true,
          data: {
            ...result,
            success: true,
            embeddingGenerated: false,
          },
        };
      }

      // Generate embedding
      logger.debug('Generating embedding', {
        entityId: entity.id,
        entityType: entity.type,
        textLength: text.length,
      });

      const embeddingResult = await this.transformersService!.generateEmbedding(text);

      if (!embeddingResult.success || !embeddingResult.data) {
        logger.warn('Failed to generate embedding', {
          entityId: entity.id,
          error: embeddingResult.error,
        });
        return {
          success: false,
          error: embeddingResult.error || 'Failed to generate embedding',
          data: {
            ...result,
            error: embeddingResult.error,
          },
        };
      }

      // Store embedding in database using Repository pattern
      const buffer = Buffer.from(embeddingResult.data.embedding.buffer);

      if (this.entityRepository) {
        // Use EntityRepository for proper abstraction
        const updated = await this.entityRepository.updateEmbedding(entity.id, buffer);
        if (!updated) {
          logger.warn('Failed to update embedding in database', {
            entityId: entity.id,
          });
        }
      } else {
        // Fallback to direct database update if repository not available
        const stmt = (this.db as any).db.prepare(`
          UPDATE entities
          SET embedding = ?,
              updated_at = ?
          WHERE id = ?
        `);
        stmt.run(buffer, new Date().toISOString(), entity.id);
      }

      // Update in-memory entity
      entity.embedding = buffer;

      logger.info('Embedding generated and stored successfully', {
        entityId: entity.id,
        entityType: entity.type,
        dimensions: embeddingResult.data.dimensions,
      });

      return {
        success: true,
        data: {
          ...result,
          success: true,
          embeddingGenerated: true,
        },
      };
    } catch (error) {
      logger.error('Error generating embedding', error as Error, {
        entityId: entity.id,
        entityType: entity.type,
      });

      return {
        success: false,
        error: (error as Error).message,
        data: {
          ...result,
          error: (error as Error).message,
        },
      };
    }
  }

  /**
   * Queue embedding generation for background processing
   *
   * @param entity - Entity to generate embedding for
   * @param priority - Priority level (high/normal/low)
   */
  async queueEmbeddingGeneration(
    entity: Entity,
    priority: 'high' | 'normal' | 'low' = 'normal'
  ): Promise<void> {
    if (!this.isAvailable() || !this.shouldGenerateEmbedding(entity.type)) {
      return;
    }

    const text = this.entityToSearchableText(entity);
    if (!text || text.length < 3) {
      return;
    }

    this.embeddingQueue.push({
      entityId: entity.id,
      entityType: entity.type,
      text,
      priority,
    });

    logger.debug('Queued embedding generation', {
      entityId: entity.id,
      entityType: entity.type,
      queueSize: this.embeddingQueue.length,
    });

    // Start processing if not already running
    if (!this.isProcessing) {
      this.processQueue().catch((error) => {
        logger.error('Error processing embedding queue', error as Error);
      });
    }
  }

  /**
   * Process embedding queue (background worker)
   */
  private async processQueue(): Promise<void> {
    if (this.isProcessing) {
      return;
    }

    this.isProcessing = true;

    try {
      while (this.embeddingQueue.length > 0) {
        const item = this.embeddingQueue.shift();
        if (!item) break;

        try {
          // Generate embedding
          const embeddingResult = await this.transformersService!.generateEmbedding(item.text);

          if (embeddingResult.success && embeddingResult.data) {
            const buffer = Buffer.from(embeddingResult.data.embedding.buffer);

            // Store in database using Repository pattern
            if (this.entityRepository) {
              const updated = await this.entityRepository.updateEmbedding(item.entityId, buffer);
              if (!updated) {
                logger.warn('Failed to update queued embedding in database', {
                  entityId: item.entityId,
                });
              }
            } else {
              // Fallback to direct database update
              const stmt = (this.db as any).db.prepare(`
                UPDATE entities
                SET embedding = ?,
                    updated_at = ?
                WHERE id = ?
              `);
              stmt.run(buffer, new Date().toISOString(), item.entityId);
            }

            logger.debug('Background embedding generated', {
              entityId: item.entityId,
              entityType: item.entityType,
            });
          }
        } catch (error) {
          logger.error('Error processing queued embedding', error as Error, {
            entityId: item.entityId,
          });
        }

        // Small delay to prevent CPU starvation
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
    } finally {
      this.isProcessing = false;
    }
  }

  /**
   * Check if entity has searchable fields that changed
   */
  hasSearchableFieldsChanged(
    oldEntity: Entity,
    newProperties: Record<string, any>
  ): boolean {
    const searchableFields: Record<EntityType, string[]> = {
      Contact: ['first_name', 'last_name', 'email', 'company', 'job_title', 'title', 'bio', 'notes'],
      Company: ['name', 'description', 'industry', 'location', 'website'],
      Email: ['address'],
      Phone: ['number'],
      Meeting: ['title', 'description', 'agenda'],
      Note: ['content', 'title'],
      User: ['username', 'email'],
      Tag: ['name'],
      SocialProfile: ['username', 'url'],
      Call: ['notes', 'summary'],
      Activity: ['description'],
      Setting: [],
      Preference: [],
      Consent: [],
      Integration: [],
      SyncState: [],
      SyncConfig: [],
      VideoConferencePlatform: [],
      EmailProvider: [],
    };

    const fieldsToCheck = searchableFields[oldEntity.type] || [];

    for (const field of fieldsToCheck) {
      const oldValue = oldEntity.properties?.[field];
      const newValue = newProperties[field];

      if (newValue !== undefined && oldValue !== newValue) {
        return true;
      }
    }

    return false;
  }

  /**
   * Get embedding queue statistics
   */
  getQueueStats() {
    return {
      queueSize: this.embeddingQueue.length,
      isProcessing: this.isProcessing,
      isAvailable: this.isAvailable(),
    };
  }

  /**
   * Health check method for monitoring
   * Addresses Quality Review CRITICAL issue: "Service appears healthy but fails on first operation"
   *
   * This method performs actual validation of service functionality:
   * - Tests TransformersService with real embedding generation
   * - Validates VectorRepository database connectivity
   * - Checks EntityRepository embedding operations
   * - Verifies model loading status
   */
  async isHealthy(): Promise<{
    available: boolean;
    transformersHealthy: boolean;
    vectorRepoHealthy: boolean;
    entityRepoHealthy: boolean;
    modelLoaded: boolean;
    details: string;
  }> {
    const health = {
      available: false,
      transformersHealthy: false,
      vectorRepoHealthy: false,
      entityRepoHealthy: false,
      modelLoaded: false,
      details: '',
    };

    // Check if services exist
    if (!this.transformersService || !this.vectorRepository) {
      health.details = 'Missing required services (TransformersService or VectorRepository)';
      return health;
    }

    // Check TransformersService health with actual embedding generation
    try {
      const testResult = await this.transformersService.generateEmbedding('health check test');
      if (testResult.success && testResult.data) {
        health.transformersHealthy = true;
        health.modelLoaded = true;
      } else {
        health.details = `TransformersService unhealthy: ${testResult.error || 'Unknown error'}`;
        return health;
      }
    } catch (error) {
      health.details = `TransformersService error: ${(error as Error).message}`;
      return health;
    }

    // Check VectorRepository health with database query
    try {
      // Create test embedding buffer (all-MiniLM-L6-v2 has 384 dimensions)
      const testBuffer = Buffer.alloc(384);
      await this.vectorRepository.searchSimilar(testBuffer, 0.9, 1);
      health.vectorRepoHealthy = true;
    } catch (error) {
      health.details = `VectorRepository unhealthy: ${(error as Error).message}`;
      return health;
    }

    // Check EntityRepository health
    if (this.entityRepository) {
      try {
        await this.entityRepository.getEmbeddingMetrics();
        health.entityRepoHealthy = true;
      } catch (error) {
        health.details = `EntityRepository unhealthy: ${(error as Error).message}`;
        return health;
      }
    } else {
      health.entityRepoHealthy = false;
      health.details = 'EntityRepository not available (using fallback mode)';
    }

    health.available = true;
    health.details = 'All systems operational';
    return health;
  }

  /**
   * Update embedding status for an entity
   * Uses EntityRepository for proper abstraction (Phase 1B fix)
   * @param entityId - Entity ID
   * @param status - New status ('none' | 'pending' | 'ready' | 'failed')
   */
  async updateEmbeddingStatus(
    entityId: string,
    status: 'none' | 'pending' | 'ready' | 'failed'
  ): Promise<void> {
    try {
      if (this.entityRepository) {
        // Use repository pattern (preferred)
        await this.entityRepository.updateEmbeddingStatus(entityId, status);
      } else {
        // Fallback to direct SQL if repository not available
        const stmt = (this.db as any).db.prepare(`
          UPDATE entities
          SET embedding_status = ?,
              updated_at = ?
          WHERE id = ?
        `);
        stmt.run(status, new Date().toISOString(), entityId);
      }

      logger.debug('Embedding status updated', {
        entityId,
        status,
      });
    } catch (error) {
      logger.error('Failed to update embedding status', error as Error, {
        entityId,
        status,
      });
    }
  }

  /**
   * Track embedding generation error for debugging and retry
   * Uses EntityRepository for proper abstraction (Phase 1B fix)
   * @param entityId - Entity ID
   * @param entityType - Entity type
   * @param error - Error that occurred
   */
  async trackEmbeddingError(
    entityId: string,
    entityType: EntityType,
    error: Error
  ): Promise<void> {
    try {
      if (this.entityRepository) {
        // Use repository pattern (preferred)
        await this.entityRepository.trackEmbeddingError(entityId, entityType, {
          message: error.message,
          stack: error.stack,
        });

        logger.debug('Embedding error tracked via repository', {
          entityId,
          entityType,
        });
      } else {
        // Fallback to direct SQL if repository not available
        const db = (this.db as any).db;

        const existingStmt = db.prepare(`
          SELECT id, attempt_count FROM embeddings_errors
          WHERE entity_id = ?
        `);

        const existing = existingStmt.get(entityId) as any;

        if (existing) {
          const updateStmt = db.prepare(`
            UPDATE embeddings_errors
            SET error_message = ?,
                error_stack = ?,
                attempt_count = ?,
                last_attempt_at = CURRENT_TIMESTAMP
            WHERE entity_id = ?
          `);

          updateStmt.run(
            error.message,
            error.stack || null,
            existing.attempt_count + 1,
            entityId
          );
        } else {
          const insertStmt = db.prepare(`
            INSERT INTO embeddings_errors (
              id, entity_id, entity_type, error_message, error_stack,
              attempt_count, created_at, last_attempt_at
            ) VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
          `);

          const errorId = `emb-err-${entityId}-${Date.now()}`;
          insertStmt.run(
            errorId,
            entityId,
            entityType,
            error.message,
            error.stack || null
          );
        }

        logger.debug('Embedding error tracked via fallback', {
          entityId,
          entityType,
        });
      }
    } catch (trackError) {
      logger.error('Failed to track embedding error', trackError as Error, {
        entityId,
        entityType,
        originalError: error.message,
      });
    }
  }

  /**
   * Get embedding metrics for monitoring
   * Uses EntityRepository for proper abstraction (Phase 1B fix)
   */
  async getEmbeddingMetrics(): Promise<{
    totalGenerated: number;
    totalFailed: number;
    failureRate: number;
    pendingCount: number;
  }> {
    try {
      if (this.entityRepository) {
        // Use repository pattern (preferred)
        return await this.entityRepository.getEmbeddingMetrics();
      } else {
        // Fallback to direct SQL if repository not available
        const db = (this.db as any).db;

        const statusStmt = db.prepare(`
          SELECT
            COUNT(CASE WHEN embedding_status = 'ready' THEN 1 END) as ready_count,
            COUNT(CASE WHEN embedding_status = 'failed' THEN 1 END) as failed_count,
            COUNT(CASE WHEN embedding_status = 'pending' THEN 1 END) as pending_count
          FROM entities
          WHERE type IN ('Contact', 'Company', 'Email', 'Phone', 'Meeting', 'Note')
        `);

        const statusResult = statusStmt.get() as any;

        const totalGenerated = statusResult.ready_count || 0;
        const totalFailed = statusResult.failed_count || 0;
        const pendingCount = statusResult.pending_count || 0;
        const total = totalGenerated + totalFailed;

        const failureRate = total > 0 ? (totalFailed / total) * 100 : 0;

        return {
          totalGenerated,
          totalFailed,
          failureRate: Math.round(failureRate * 100) / 100,
          pendingCount,
        };
      }
    } catch (error) {
      logger.error('Failed to get embedding metrics', error as Error);
      return {
        totalGenerated: 0,
        totalFailed: 0,
        failureRate: 0,
        pendingCount: 0,
      };
    }
  }

  /**
   * Get entities with failed embeddings for retry
   * Uses EntityRepository for proper abstraction (Phase 1B fix)
   * @param limit - Maximum number of failed entities to return
   */
  async getFailedEmbeddings(limit = 100): Promise<Entity[]> {
    try {
      if (this.entityRepository) {
        // Use repository pattern (preferred)
        return await this.entityRepository.getFailedEmbeddings(limit);
      } else {
        // Fallback to direct SQL if repository not available
        const stmt = (this.db as any).db.prepare(`
          SELECT e.*
          FROM entities e
          LEFT JOIN embeddings_errors ee ON e.id = ee.entity_id
          WHERE e.embedding_status = 'failed'
            AND e.is_current = 1
            AND e.type IN ('Contact', 'Company', 'Email', 'Phone', 'Meeting', 'Note')
          ORDER BY COALESCE(ee.attempt_count, 0) ASC, e.created_at DESC
          LIMIT ?
        `);

        const rows = stmt.all(limit) as any[];

        // Convert rows to Entity objects
        return rows.map((row) => ({
          id: row.id,
          type: row.type,
          name: row.name,
          properties: JSON.parse(row.properties || '{}'),
          embedding: row.embedding,
          confidence: row.confidence,
          source: row.source,
          is_current: Boolean(row.is_current),
          created_at: row.created_at ? new Date(row.created_at) : undefined,
          updated_at: row.updated_at ? new Date(row.updated_at) : undefined,
          created_by: row.created_by,
          updated_by: row.updated_by,
        }));
      }
    } catch (error) {
      logger.error('Failed to get failed embeddings', error as Error);
      return [];
    }
  }

  /**
   * Retry failed embeddings (background job)
   */
  async retryFailedEmbeddings(): Promise<{
    attempted: number;
    succeeded: number;
    failed: number;
  }> {
    const failedEntities = await this.getFailedEmbeddings(100);

    const result = {
      attempted: failedEntities.length,
      succeeded: 0,
      failed: 0,
    };

    logger.info('Retrying failed embeddings', {
      count: failedEntities.length,
    });

    for (const entity of failedEntities) {
      try {
        // Queue for retry with low priority
        await this.queueEmbeddingGeneration(entity, 'low');
        result.succeeded++;
      } catch (error) {
        logger.error('Failed to queue embedding retry', error as Error, {
          entityId: entity.id,
        });
        result.failed++;
      }
    }

    logger.info('Failed embeddings retry completed', result);

    return result;
  }
}
