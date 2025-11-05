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
 * Phase 1C: Enhanced queue item with retry tracking
 */
export interface QueuedEmbeddingItem {
  id: string; // Unique queue item ID
  entityId: string;
  entityType: EntityType;
  text: string;
  priority: 'high' | 'normal' | 'low';

  // Retry tracking
  attempts: number;
  maxAttempts: number;
  lastAttemptAt?: Date;

  // Metadata
  queuedAt: Date;
  processingStartedAt?: Date;
}

/**
 * Phase 1C: Queue configuration
 */
export interface QueueConfig {
  maxConcurrency: number; // Max parallel operations (default: 3)
  maxRetries: number; // Max retry attempts (default: 3)
  rateLimitPerSecond: number; // Max ops/second (default: 10)
  retryDelayMs: number; // Initial retry delay (default: 1000)
  retryBackoffMultiplier: number; // Backoff multiplier (default: 2)
}

/**
 * Phase 1C: Token bucket rate limiter
 * Ensures embedding generation doesn't overwhelm TransformersService
 */
class RateLimiter {
  private tokens: number;
  private lastRefill: number;
  private readonly maxTokens: number;
  private readonly refillRate: number; // tokens per second

  constructor(maxTokens: number, refillRate: number) {
    this.maxTokens = maxTokens;
    this.refillRate = refillRate;
    this.tokens = maxTokens;
    this.lastRefill = Date.now();
  }

  async acquire(tokensNeeded: number = 1): Promise<void> {
    // Refill tokens based on time elapsed
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000; // seconds
    this.tokens = Math.min(this.maxTokens, this.tokens + elapsed * this.refillRate);
    this.lastRefill = now;

    // Wait if not enough tokens
    if (this.tokens < tokensNeeded) {
      const waitTime = ((tokensNeeded - this.tokens) / this.refillRate) * 1000;
      await new Promise((resolve) => setTimeout(resolve, waitTime));
      this.tokens = 0;
    } else {
      this.tokens -= tokensNeeded;
    }
  }

  getAvailableTokens(): number {
    return Math.floor(this.tokens);
  }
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

  // Phase 1C: Enhanced queue with retry tracking and priority support
  private embeddingQueue: Map<string, QueuedEmbeddingItem> = new Map();
  private isProcessing = false;
  private isPaused = false;

  // Phase 1C: Queue configuration
  private queueConfig: QueueConfig = {
    maxConcurrency: 3,
    maxRetries: 3,
    rateLimitPerSecond: 10,
    retryDelayMs: 1000,
    retryBackoffMultiplier: 2,
  };

  // Phase 1C: Rate limiter instance
  private rateLimiter: RateLimiter;

  // Phase 1C: Concurrency control
  private activeWorkers = 0;
  private readonly MAX_WORKERS: number;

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

    // Initialize concurrency control
    this.MAX_WORKERS = this.queueConfig.maxConcurrency;

    // Initialize rate limiter
    this.rateLimiter = new RateLimiter(
      this.queueConfig.rateLimitPerSecond,
      this.queueConfig.rateLimitPerSecond
    );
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
   * Phase 1C: Queue embedding generation with retry tracking
   *
   * @param entity - Entity to generate embedding for
   * @param priority - Priority level (high/normal/low)
   * @returns Queue item ID for tracking
   */
  async queueEmbeddingGeneration(
    entity: Entity,
    priority: 'high' | 'normal' | 'low' = 'normal'
  ): Promise<string> {
    if (!this.isAvailable() || !this.shouldGenerateEmbedding(entity.type)) {
      throw new Error('Embedding generation not available');
    }

    const text = this.entityToSearchableText(entity);
    if (!text || text.length < 3) {
      throw new Error('Insufficient text for embedding');
    }

    const itemId = `queue-${entity.id}-${Date.now()}`;

    const queueItem: QueuedEmbeddingItem = {
      id: itemId,
      entityId: entity.id,
      entityType: entity.type,
      text,
      priority,
      attempts: 0,
      maxAttempts: this.queueConfig.maxRetries,
      queuedAt: new Date(),
    };

    this.embeddingQueue.set(itemId, queueItem);

    logger.debug('Queued embedding generation', {
      itemId,
      entityId: entity.id,
      priority,
      queueSize: this.embeddingQueue.size,
    });

    // Start workers if needed
    if (this.canStartWorker()) {
      this.startWorkers();
    }

    return itemId;
  }

  /**
   * Phase 1C: Process queue with concurrency control and retry logic
   */
  private async processQueue(): Promise<void> {
    this.activeWorkers++;

    try {
      while (this.embeddingQueue.size > 0 && !this.isPaused) {
        // Get next item by priority
        const item = this.getNextQueueItem();
        if (!item) break;

        // Apply rate limiting
        await this.rateLimiter.acquire();

        // Mark processing started
        item.processingStartedAt = new Date();
        item.attempts++;

        try {
          // Update status to pending
          await this.updateEmbeddingStatus(item.entityId, 'pending');

          // Generate embedding
          const embeddingResult = await this.transformersService!.generateEmbedding(item.text);

          if (embeddingResult.success && embeddingResult.data) {
            // Store embedding
            const buffer = Buffer.from(embeddingResult.data.embedding.buffer);

            if (this.entityRepository) {
              await this.entityRepository.updateEmbedding(item.entityId, buffer);
            } else {
              const stmt = (this.db as any).db.prepare(`
                UPDATE entities SET embedding = ?, updated_at = ? WHERE id = ?
              `);
              stmt.run(buffer, new Date().toISOString(), item.entityId);
            }

            // Update status to ready
            await this.updateEmbeddingStatus(item.entityId, 'ready');

            // Remove from queue on success
            this.embeddingQueue.delete(item.id);

            logger.info('Queue embedding generated successfully', {
              entityId: item.entityId,
              attempts: item.attempts,
            });
          } else {
            // Handle failure
            await this.handleQueueItemFailure(item, embeddingResult.error);
          }
        } catch (error) {
          // Handle exception
          await this.handleQueueItemFailure(item, (error as Error).message);
        }

        // Small delay between items
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    } finally {
      this.activeWorkers--;
    }
  }

  /**
   * Phase 1C: Get next queue item based on priority
   */
  private getNextQueueItem(): QueuedEmbeddingItem | null {
    const items = Array.from(this.embeddingQueue.values());

    // Sort by priority (high > normal > low), then by queue time
    items.sort((a, b) => {
      const priorityOrder = { high: 0, normal: 1, low: 2 };
      const priorityDiff = priorityOrder[a.priority] - priorityOrder[b.priority];

      if (priorityDiff !== 0) return priorityDiff;

      return a.queuedAt.getTime() - b.queuedAt.getTime();
    });

    return items[0] || null;
  }

  /**
   * Phase 1C: Handle queue item failure with retry logic
   */
  private async handleQueueItemFailure(
    item: QueuedEmbeddingItem,
    errorMessage?: string
  ): Promise<void> {
    item.lastAttemptAt = new Date();

    if (item.attempts >= item.maxAttempts) {
      // Max retries exceeded - mark as failed
      await this.updateEmbeddingStatus(item.entityId, 'failed');
      await this.trackEmbeddingError(
        item.entityId,
        item.entityType,
        new Error(errorMessage || 'Max retries exceeded')
      );

      this.embeddingQueue.delete(item.id);

      logger.warn('Queue item failed after max retries', {
        entityId: item.entityId,
        attempts: item.attempts,
        error: errorMessage,
      });
    } else {
      // Calculate backoff delay
      const delay =
        this.queueConfig.retryDelayMs *
        Math.pow(this.queueConfig.retryBackoffMultiplier, item.attempts - 1);

      logger.debug('Queue item will retry', {
        entityId: item.entityId,
        attempt: item.attempts,
        maxAttempts: item.maxAttempts,
        retryInMs: delay,
      });

      // Keep in queue for retry (will be picked up by next worker iteration)
      await new Promise((resolve) => setTimeout(resolve, delay));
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
   * Phase 1C: Get detailed queue statistics
   */
  getQueueStats(): {
    queueSize: number;
    activeWorkers: number;
    maxWorkers: number;
    isProcessing: boolean;
    isAvailable: boolean;
    isPaused: boolean;
    rateLimitTokens: number;
    byPriority: { high: number; normal: number; low: number };
    oldestItem?: Date;
  } {
    const items = Array.from(this.embeddingQueue.values());

    const byPriority = {
      high: items.filter((i) => i.priority === 'high').length,
      normal: items.filter((i) => i.priority === 'normal').length,
      low: items.filter((i) => i.priority === 'low').length,
    };

    const oldestItem =
      items.length > 0
        ? items.reduce((oldest, item) => (item.queuedAt < oldest.queuedAt ? item : oldest))
            .queuedAt
        : undefined;

    return {
      queueSize: this.embeddingQueue.size,
      activeWorkers: this.activeWorkers,
      maxWorkers: this.MAX_WORKERS,
      isProcessing: this.activeWorkers > 0,
      isAvailable: this.isAvailable(),
      isPaused: this.isPaused,
      rateLimitTokens: this.rateLimiter.getAvailableTokens(),
      byPriority,
      oldestItem,
    };
  }

  /**
   * Phase 1C: Pause queue processing
   */
  pauseQueue(): void {
    this.isPaused = true;
    logger.info('Queue processing paused');
  }

  /**
   * Phase 1C: Resume queue processing
   */
  resumeQueue(): void {
    this.isPaused = false;
    logger.info('Queue processing resumed');

    if (this.canStartWorker()) {
      this.startWorkers();
    }
  }

  /**
   * Phase 1C: Clear all pending queue items
   */
  clearQueue(): number {
    const count = this.embeddingQueue.size;
    this.embeddingQueue.clear();
    logger.info('Queue cleared', { itemsRemoved: count });
    return count;
  }

  /**
   * Phase 1C: Update queue configuration at runtime
   */
  updateQueueConfig(config: Partial<QueueConfig>): void {
    this.queueConfig = { ...this.queueConfig, ...config };

    // Update rate limiter if rate changed
    if (config.rateLimitPerSecond) {
      this.rateLimiter = new RateLimiter(config.rateLimitPerSecond, config.rateLimitPerSecond);
    }

    logger.info('Queue configuration updated', this.queueConfig);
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
   * Phase 1D: Register as event listener for entity lifecycle events
   * Called after EntityService is fully initialized
   */
  registerEntityEventListeners(entityService: any): void {
    // Listen for entity creation events
    entityService.onEntityEvent('created', async (entity: Entity) => {
      await this.handleEntityCreated(entity);
    });

    // Listen for entity update events
    entityService.onEntityEvent('updated', async (event: { entity: Entity; oldEntity: Entity }) => {
      await this.handleEntityUpdated(event.entity, event.oldEntity);
    });

    logger.info('EntityEmbeddingService registered as event listener', {
      events: ['entity:created', 'entity:updated'],
    });
  }

  /**
   * Phase 1D: Handle entity created event
   */
  private async handleEntityCreated(entity: Entity): Promise<void> {
    // Check if embedding needed
    if (!this.isAvailable() || !this.shouldGenerateEmbedding(entity.type)) {
      logger.debug('Skipping embedding generation', {
        entityId: entity.id,
        entityType: entity.type,
        reason: !this.isAvailable() ? 'service_unavailable' : 'type_not_embeddable',
      });
      return;
    }

    try {
      // Set status to pending
      await this.updateEmbeddingStatus(entity.id, 'pending');

      // Queue for background processing with normal priority
      const queueItemId = await this.queueEmbeddingGeneration(entity, 'normal');

      logger.info('Entity queued for embedding generation', {
        entityId: entity.id,
        entityType: entity.type,
        queueItemId,
      });
    } catch (error) {
      // Track error and mark as failed
      await this.trackEmbeddingError(entity.id, entity.type, error as Error);
      await this.updateEmbeddingStatus(entity.id, 'failed');

      logger.error('Failed to queue embedding for created entity', error as Error, {
        entityId: entity.id,
        entityType: entity.type,
      });
    }
  }

  /**
   * Phase 1D: Handle entity updated event
   */
  private async handleEntityUpdated(entity: Entity, oldEntity: Entity): Promise<void> {
    // Check if embedding needed
    if (!this.isAvailable() || !this.shouldGenerateEmbedding(entity.type)) {
      return;
    }

    // Check if searchable fields changed
    const fieldsChanged = this.hasSearchableFieldsChanged(oldEntity, entity.properties);

    if (!fieldsChanged) {
      logger.debug('Skipping embedding regeneration - no searchable fields changed', {
        entityId: entity.id,
        entityType: entity.type,
      });
      return;
    }

    try {
      // Set status to pending
      await this.updateEmbeddingStatus(entity.id, 'pending');

      // Queue for background processing with normal priority
      const queueItemId = await this.queueEmbeddingGeneration(entity, 'normal');

      logger.info('Entity queued for embedding regeneration', {
        entityId: entity.id,
        entityType: entity.type,
        queueItemId,
        reason: 'searchable_fields_changed',
      });
    } catch (error) {
      // Track error and mark as failed
      await this.trackEmbeddingError(entity.id, entity.type, error as Error);
      await this.updateEmbeddingStatus(entity.id, 'failed');

      logger.error('Failed to queue embedding for updated entity', error as Error, {
        entityId: entity.id,
        entityType: entity.type,
      });
    }
  }

  /**
   * Phase 1C: Check if new worker can be spawned
   */
  private canStartWorker(): boolean {
    return this.activeWorkers < this.MAX_WORKERS && this.embeddingQueue.size > 0 && !this.isPaused;
  }

  /**
   * Phase 1C: Spawn multiple workers for parallel processing
   */
  private async startWorkers(): Promise<void> {
    const workersToStart = Math.min(
      this.MAX_WORKERS - this.activeWorkers,
      this.embeddingQueue.size
    );

    for (let i = 0; i < workersToStart; i++) {
      this.processQueue().catch((error) => {
        logger.error('Worker crashed', error as Error);
      });
    }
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
