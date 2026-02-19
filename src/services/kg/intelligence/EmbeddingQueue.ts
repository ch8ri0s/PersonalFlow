/**
 * EmbeddingQueue - Batch queue for embedding generation
 *
 * Manages a priority queue for entity embedding generation with:
 * - Batch processing for efficiency
 * - Priority support (user-created > imported)
 * - Progress tracking and events
 * - Background processing without blocking UI
 */

import { randomUUID } from 'crypto';
import type { ServiceResult } from '../../../types/services';
import { getAIConfigDefaults } from '../../../config/ai.config';
import { logger } from '../../../utils/logger';
import type { ActivityRegistryService } from '../orchestration/ActivityRegistryService';

/**
 * Embedding request in the queue
 */
export interface EmbeddingRequest {
  requestId: string;
  entityId: string;
  entityType: string;
  text: string;
  priority: number;
  createdAt: Date;
}

/**
 * Embedding result after processing
 */
export interface EmbeddingResult {
  entityId: string;
  embedding: Float32Array;
  status: 'complete' | 'failed';
  errorMessage?: string;
}

/**
 * Queue status for monitoring
 */
export interface EmbeddingQueueStatus {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  isProcessing: boolean;
  estimatedWaitMs: number;
  batchSize: number;
}

/**
 * Progress event for embedding generation
 */
export interface EmbeddingProgressEvent {
  type: 'started' | 'completed' | 'failed' | 'batch-complete';
  requestId?: string;
  entityId?: string;
  batchProcessed?: number;
  batchTotal?: number;
  error?: string;
}

/**
 * Embedding progress listener callback
 */
export type EmbeddingProgressListener = (event: EmbeddingProgressEvent) => void;

/**
 * Deferred result for async retrieval
 */
interface DeferredResult {
  promise: Promise<ServiceResult<EmbeddingResult>>;
  resolve: (result: ServiceResult<EmbeddingResult>) => void;
  reject: (error: Error) => void;
}

/**
 * Create a deferred result object
 */
function createDeferredResult(): DeferredResult {
  let resolve!: (result: ServiceResult<EmbeddingResult>) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<ServiceResult<EmbeddingResult>>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/**
 * EmbeddingQueue - Batch queue for embedding generation
 *
 * Configuration values are centralized in src/config/ai.config.ts
 */
export class EmbeddingQueue {
  private queue: EmbeddingRequest[] = [];
  // Use centralized config for magic numbers
  private readonly config = getAIConfigDefaults();
  private readonly MAX_SIZE = this.config.EMBEDDING_QUEUE_MAX_SIZE;
  private readonly BATCH_SIZE = this.config.EMBEDDING_BATCH_SIZE;
  private readonly MS_PER_EMBEDDING = this.config.EMBEDDING_MS_PER_ITEM;
  private readonly BATCH_DELAY_MS = this.config.EMBEDDING_BATCH_DELAY_MS;
  private isProcessing = false;
  private completedCount = 0;
  private failedCount = 0;

  private deferredResults = new Map<string, DeferredResult>();
  private listeners: EmbeddingProgressListener[] = [];
  private activityRegistryService: ActivityRegistryService | null = null;
  private activityId: string | null = null;

  // Processor function injected from EmbeddingService
  private processor?: (text: string) => Promise<ServiceResult<Float32Array>>;

  /** Inject ActivityRegistryService (Story 15.3) */
  setActivityRegistry(registry: ActivityRegistryService): void {
    this.activityRegistryService = registry;
  }

  /**
   * Set the embedding processor function
   */
  setProcessor(
    processor: (text: string) => Promise<ServiceResult<Float32Array>>
  ): void {
    this.processor = processor;
    // Start processing any pending items
    this.processNext().catch((error) => {
      logger.error('EmbeddingQueue: processNext failed after setProcessor', {
        error: error instanceof Error ? error.message : String(error),
        queueLength: this.queue.length,
      });
    });
  }

  /**
   * Enqueue an entity for embedding generation
   */
  enqueue(request: Omit<EmbeddingRequest, 'requestId' | 'createdAt'>): string {
    if (this.queue.length >= this.MAX_SIZE) {
      throw new Error('Embedding queue is full');
    }

    const requestId = randomUUID();
    const fullRequest: EmbeddingRequest = {
      ...request,
      requestId,
      createdAt: new Date(),
    };

    // Story 15.3: Register activity on first enqueue when queue was idle
    if (this.activityRegistryService && !this.activityId && this.queue.length === 0) {
      const activity = this.activityRegistryService.registerActivity({
        workflow_type: 'embedding_generation',
        title: 'Embedding Generation',
        status: 'running',
        total_stages: 2,
        notification_tier: 'silent',
      });
      this.activityId = activity.id;
      this.activityRegistryService.updateActivity(activity.id, { current_stage: 'Queue' });
    }

    // Insert based on priority (higher priority = earlier in queue)
    const insertIndex = this.queue.findIndex(
      (r) => r.priority < request.priority
    );
    if (insertIndex === -1) {
      this.queue.push(fullRequest);
    } else {
      this.queue.splice(insertIndex, 0, fullRequest);
    }

    // Create deferred result
    this.deferredResults.set(requestId, createDeferredResult());

    // Start processing if not already running
    this.processNext().catch((error) => {
      logger.error('EmbeddingQueue: processNext failed after enqueue', {
        error: error instanceof Error ? error.message : String(error),
        queueLength: this.queue.length,
      });
    });

    return requestId;
  }

  /**
   * Enqueue multiple entities as a batch
   */
  enqueueBatch(
    requests: Array<Omit<EmbeddingRequest, 'requestId' | 'createdAt'>>
  ): string[] {
    return requests.map((req) => this.enqueue(req));
  }

  /**
   * Get the result of an embedding request
   */
  getResult(requestId: string): Promise<ServiceResult<EmbeddingResult>> {
    const deferred = this.deferredResults.get(requestId);
    if (deferred) {
      return deferred.promise;
    }
    return Promise.reject(new Error(`Request ${requestId} not found in queue`));
  }

  /**
   * Cancel an embedding request
   */
  cancel(requestId: string): boolean {
    const index = this.queue.findIndex((r) => r.requestId === requestId);
    if (index !== -1) {
      this.queue.splice(index, 1);

      // Resolve with cancelled status
      const deferred = this.deferredResults.get(requestId);
      if (deferred) {
        deferred.resolve({
          success: false,
          error: 'Request cancelled',
        });
        this.deferredResults.delete(requestId);
      }

      return true;
    }
    return false;
  }

  /**
   * Get current queue status
   */
  getStatus(): EmbeddingQueueStatus {
    return {
      pending: this.queue.length,
      processing: this.isProcessing ? 1 : 0,
      completed: this.completedCount,
      failed: this.failedCount,
      isProcessing: this.isProcessing,
      estimatedWaitMs: this.queue.length * this.MS_PER_EMBEDDING,
      batchSize: this.BATCH_SIZE,
    };
  }

  /**
   * Get position of a request in the queue
   */
  getPosition(requestId: string): number {
    return this.queue.findIndex((r) => r.requestId === requestId);
  }

  /**
   * Add a progress listener
   */
  addProgressListener(listener: EmbeddingProgressListener): void {
    this.listeners.push(listener);
  }

  /**
   * Remove a progress listener
   */
  removeProgressListener(listener: EmbeddingProgressListener): void {
    const index = this.listeners.indexOf(listener);
    if (index !== -1) {
      this.listeners.splice(index, 1);
    }
  }

  /**
   * Clear the queue
   */
  clear(): void {
    // Reject all pending requests
    for (const request of this.queue) {
      const deferred = this.deferredResults.get(request.requestId);
      if (deferred) {
        deferred.resolve({
          success: false,
          error: 'Queue cleared',
        });
      }
    }

    this.queue = [];
    this.deferredResults.clear();
    this.completedCount = 0;
    this.failedCount = 0;
  }

  /**
   * Process the next batch of requests
   */
  private async processNext(): Promise<void> {
    if (this.isProcessing || this.queue.length === 0 || !this.processor) {
      return;
    }

    this.isProcessing = true;

    try {
      const batch = this.queue.splice(0, this.BATCH_SIZE);
      const batchProcessed = await this.processBatch(batch);

      this.emitProgress({
        type: 'batch-complete',
        batchProcessed,
        batchTotal: batch.length,
      });

      this.updateActivityProgress();
    } finally {
      this.isProcessing = false;
      this.finalizeIfDrained();
      this.scheduleNextBatch();
    }
  }

  /** Process a single batch of requests, returning the count processed. */
  private async processBatch(batch: EmbeddingRequest[]): Promise<number> {
    let batchProcessed = 0;

    for (const request of batch) {
      this.emitProgress({
        type: 'started',
        requestId: request.requestId,
        entityId: request.entityId,
      });

      await this.processOneRequest(request);
      batchProcessed++;
    }

    return batchProcessed;
  }

  /** Process a single embedding request. */
  private async processOneRequest(request: EmbeddingRequest): Promise<void> {
    try {
      const result = await this.processor!(request.text);

      if (result.success && result.data) {
        this.resolveSuccess(request, result.data);
      } else {
        this.handleFailure(request, result.error || 'Unknown error');
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      this.handleFailure(request, message);
    }
  }

  /** Resolve a successful embedding result. */
  private resolveSuccess(request: EmbeddingRequest, embedding: Float32Array): void {
    const embeddingResult: EmbeddingResult = {
      entityId: request.entityId,
      embedding,
      status: 'complete',
    };

    const deferred = this.deferredResults.get(request.requestId);
    if (deferred) {
      deferred.resolve({ success: true, data: embeddingResult });
    }

    this.completedCount++;
    this.emitProgress({
      type: 'completed',
      requestId: request.requestId,
      entityId: request.entityId,
    });
  }

  /** Update activity progress after a batch completes. */
  private updateActivityProgress(): void {
    if (!this.activityRegistryService || !this.activityId) return;
    const totalItems = this.completedCount + this.failedCount + this.queue.length;
    const processed = this.completedCount + this.failedCount;
    const percent = totalItems > 0 ? Math.round((processed / totalItems) * 100) : 0;
    this.activityRegistryService.updateActivity(this.activityId, {
      current_stage: 'Process',
      completed_stages: 1,
      items_total: totalItems,
      items_processed: processed,
      progress_percent: percent,
    });
  }

  /** Complete activity when queue drains. */
  private finalizeIfDrained(): void {
    if (this.queue.length > 0 || !this.activityRegistryService || !this.activityId) return;
    this.activityRegistryService.updateActivity(this.activityId, {
      completed_stages: 2,
      progress_percent: 100,
      context: { completed: this.completedCount, failed: this.failedCount },
    });
    this.activityRegistryService.completeActivity(this.activityId);
    this.activityId = null;
  }

  /** Schedule next batch processing with delay. */
  private scheduleNextBatch(): void {
    if (this.queue.length === 0) return;
    setTimeout(() => {
      this.processNext().catch((error) => {
        logger.error('EmbeddingQueue: processNext failed', {
          error: error instanceof Error ? error.message : String(error),
          queueLength: this.queue.length,
        });
      });
    }, this.BATCH_DELAY_MS);
  }

  /**
   * Handle a failed embedding request
   */
  private handleFailure(request: EmbeddingRequest, error: string): void {
    const deferred = this.deferredResults.get(request.requestId);
    if (deferred) {
      deferred.resolve({
        success: false,
        error,
        data: {
          entityId: request.entityId,
          embedding: new Float32Array(0),
          status: 'failed',
          errorMessage: error,
        },
      });
    }

    this.failedCount++;
    this.emitProgress({
      type: 'failed',
      requestId: request.requestId,
      entityId: request.entityId,
      error,
    });
  }

  /**
   * Emit progress event to listeners
   */
  private emitProgress(event: EmbeddingProgressEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Ignore listener errors
      }
    }
  }
}
