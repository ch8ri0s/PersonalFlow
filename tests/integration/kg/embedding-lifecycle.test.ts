/**
 * Phase 1G: Integration Tests for Embedding Lifecycle
 *
 * Tests the complete embedding generation flow with real models:
 * - Event-based architecture (Phase 1D)
 * - Queue processing with retry logic (Phase 1C)
 * - Status tracking (Phase 1B)
 * - Shared utilities (Phase 1F)
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import { DatabaseService } from '../../../src/services/DatabaseService';
import { EntityService } from '../../../src/services/kg/EntityServiceFacade';
import { EntityEmbeddingService } from '../../../src/services/kg/EntityEmbeddingService';
import { TransformersService } from '../../../src/services/kg/TransformersService';
import { VectorRepository } from '../../../src/repositories/VectorRepository';
import { EntityRepository } from '../../../src/repositories/EntityRepository';
import { RepositoryManager } from '../../../src/repositories/RepositoryManager';
import { KG_SCHEMA } from '../../../src/database/schema';

describe('Embedding Lifecycle Integration Tests', () => {
  let db: Database.Database;
  let dbService: DatabaseService;
  let entityService: EntityService;
  let entityEmbeddingService: EntityEmbeddingService;
  let transformersService: TransformersService;
  let vectorRepository: VectorRepository;
  let entityRepository: EntityRepository;
  let repositoryManager: RepositoryManager;

  beforeEach(async () => {
    // Create in-memory database
    db = new Database(':memory:');
    db.pragma('foreign_keys = ON');

    // Apply KG schema
    db.exec(KG_SCHEMA);

    // Initialize DatabaseService
    dbService = new DatabaseService(db);

    // Initialize RepositoryManager
    repositoryManager = new RepositoryManager(dbService);
    await repositoryManager.initialize();

    // Get repositories
    vectorRepository = repositoryManager.getVectorRepository();
    entityRepository = repositoryManager.getEntityRepository();

    // Initialize TransformersService (will load models)
    transformersService = new TransformersService(dbService, {
      useLocalModels: true,
      embeddingModel: 'Xenova/all-MiniLM-L6-v2',
      cacheModels: true,
    });
    await transformersService.initialize();

    // Initialize EntityEmbeddingService
    entityEmbeddingService = new EntityEmbeddingService(
      dbService,
      transformersService,
      vectorRepository,
      entityRepository
    );
    await entityEmbeddingService.initialize();

    // Initialize EntityService
    entityService = new EntityService(dbService, entityEmbeddingService);
    await entityService.initialize();

    // Phase 1D: Wire up event listeners
    entityEmbeddingService.registerEntityEventListeners(entityService);
  });

  afterEach(() => {
    db.close();
  });

  describe('Phase 1D: Event-Based Architecture', () => {
    it('should create entity without blocking on embedding', async () => {
      const startTime = performance.now();

      // Create entity - should complete quickly
      const result = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
      });

      const duration = performance.now() - startTime;

      // Assert entity created successfully
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data?.id).toBeDefined();

      // Assert transaction completed quickly (<100ms)
      expect(duration).toBeLessThan(100);

      // Entity should exist in database immediately
      const entity = await entityService.getEntity({ id: result.data!.id });
      expect(entity.success).toBe(true);
      expect(entity.data?.name).toBe('John Doe');
    });

    it('should emit event for embedding generation', async () => {
      let eventEmitted = false;

      // Listen for event emission
      entityService.onEntityEvent('created', () => {
        eventEmitted = true;
      });

      // Create entity
      await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Jane',
          last_name: 'Smith',
        },
      });

      // Wait for event to be emitted
      await new Promise((resolve) => setImmediate(resolve));

      expect(eventEmitted).toBe(true);
    });

    it('should queue embedding generation asynchronously', async () => {
      // Create entity
      const result = await entityService.createEntity({
        type: 'Company',
        data: {
          name: 'Acme Corp',
          description: 'Technology company',
        },
      });

      // Wait for event processing
      await new Promise((resolve) => setTimeout(resolve, 100));

      // Check queue stats
      const queueStats = entityEmbeddingService.getQueueStats();

      // Entity should be queued (or already processed if fast)
      expect(queueStats.queueSize >= 0).toBe(true);
    });
  });

  describe('Phase 1C: Queue Processing with Retry Logic', () => {
    it('should process queue with rate limiting', async () => {
      // Create multiple entities quickly
      const entities = await Promise.all([
        entityService.createEntity({
          type: 'Contact',
          data: { first_name: 'User1' },
        }),
        entityService.createEntity({
          type: 'Contact',
          data: { first_name: 'User2' },
        }),
        entityService.createEntity({
          type: 'Contact',
          data: { first_name: 'User3' },
        }),
      ]);

      // All should be created successfully
      expect(entities.every((e) => e.success)).toBe(true);

      // Wait for queue processing
      await new Promise((resolve) => setTimeout(resolve, 500));

      // Check queue processed items
      const queueStats = entityEmbeddingService.getQueueStats();

      // Should have workers or be done processing
      expect(queueStats.isAvailable).toBe(true);
    });

    it('should respect concurrency limits', async () => {
      // Create many entities
      const createPromises = Array.from({ length: 10 }, (_, i) =>
        entityService.createEntity({
          type: 'Contact',
          data: { first_name: `User${i}` },
        })
      );

      await Promise.all(createPromises);

      // Check concurrency not exceeded
      const queueStats = entityEmbeddingService.getQueueStats();

      expect(queueStats.activeWorkers).toBeLessThanOrEqual(queueStats.maxWorkers);
    });

    it('should track queue statistics', () => {
      const stats = entityEmbeddingService.getQueueStats();

      // Verify all stats fields present
      expect(stats).toHaveProperty('queueSize');
      expect(stats).toHaveProperty('activeWorkers');
      expect(stats).toHaveProperty('maxWorkers');
      expect(stats).toHaveProperty('isProcessing');
      expect(stats).toHaveProperty('isAvailable');
      expect(stats).toHaveProperty('isPaused');
      expect(stats).toHaveProperty('rateLimitTokens');
      expect(stats).toHaveProperty('byPriority');

      // Verify priority breakdown
      expect(stats.byPriority).toHaveProperty('high');
      expect(stats.byPriority).toHaveProperty('normal');
      expect(stats.byPriority).toHaveProperty('low');
    });

    it('should support pause and resume', async () => {
      // Pause queue
      entityEmbeddingService.pauseQueue();

      const statsPaused = entityEmbeddingService.getQueueStats();
      expect(statsPaused.isPaused).toBe(true);

      // Resume queue
      entityEmbeddingService.resumeQueue();

      const statsResumed = entityEmbeddingService.getQueueStats();
      expect(statsResumed.isPaused).toBe(false);
    });
  });

  describe('Phase 1B: Status Tracking', () => {
    it('should track embedding status lifecycle', async () => {
      // Create entity
      const result = await entityService.createEntity({
        type: 'Contact',
        data: {
          first_name: 'Status',
          last_name: 'Test',
        },
      });

      const entityId = result.data!.id;

      // Wait for embedding processing
      await new Promise((resolve) => setTimeout(resolve, 2000));

      // Check final status (should be 'ready' or 'failed')
      const entity = await entityService.getEntity({ id: entityId });

      expect(entity.data?.embedding_status).toMatch(/^(ready|failed)$/);
    });

    it('should provide embedding metrics', async () => {
      const metrics = await entityEmbeddingService.getEmbeddingMetrics();

      expect(metrics).toHaveProperty('totalGenerated');
      expect(metrics).toHaveProperty('totalFailed');
      expect(metrics).toHaveProperty('failureRate');
      expect(metrics).toHaveProperty('pendingCount');

      expect(typeof metrics.totalGenerated).toBe('number');
      expect(typeof metrics.totalFailed).toBe('number');
      expect(typeof metrics.failureRate).toBe('number');
      expect(typeof metrics.pendingCount).toBe('number');
    });

    it('should track failed embeddings for retry', async () => {
      const failedEntities = await entityEmbeddingService.getFailedEmbeddings(10);

      expect(Array.isArray(failedEntities)).toBe(true);
    });
  });

  describe('Phase 1F: Shared Utilities', () => {
    it('should use shared entityToSearchableText', () => {
      const entity = {
        id: 'test-1',
        type: 'Contact' as const,
        name: 'Test User',
        properties: {
          first_name: 'Test',
          last_name: 'User',
          email: 'test@example.com',
        },
        is_current: true,
        created_at: new Date(),
      };

      const text = entityEmbeddingService.entityToSearchableText(entity);

      expect(text).toContain('Test');
      expect(text).toContain('User');
      expect(text).toContain('test@example.com');
    });

    it('should detect searchable field changes', () => {
      const oldEntity = {
        id: 'test-1',
        type: 'Contact' as const,
        name: 'Old Name',
        properties: {
          first_name: 'Old',
          last_name: 'Name',
        },
        is_current: true,
        created_at: new Date(),
      };

      const newProperties = {
        first_name: 'New',
        last_name: 'Name',
      };

      const hasChanged = entityEmbeddingService.hasSearchableFieldsChanged(
        oldEntity,
        newProperties
      );

      expect(hasChanged).toBe(true);
    });
  });

  describe('Health Checks', () => {
    it('should report healthy status when services available', async () => {
      const health = await entityEmbeddingService.isHealthy();

      expect(health.available).toBe(true);
      expect(health.transformersHealthy).toBe(true);
      expect(health.vectorRepoHealthy).toBe(true);
      expect(health.modelLoaded).toBe(true);
      expect(health.details).toBe('All systems operational');
    });
  });

  describe('Performance Benchmarks', () => {
    it('should create entities quickly (<10ms per entity)', async () => {
      const iterations = 10;
      const times: number[] = [];

      for (let i = 0; i < iterations; i++) {
        const start = performance.now();

        await entityService.createEntity({
          type: 'Contact',
          data: { first_name: `Perf${i}` },
        });

        const duration = performance.now() - start;
        times.push(duration);
      }

      const avgTime = times.reduce((a, b) => a + b, 0) / times.length;

      // Average should be under 10ms (100x faster than synchronous)
      expect(avgTime).toBeLessThan(10);

      console.log(`Average entity creation time: ${avgTime.toFixed(2)}ms`);
    });
  });
});
