// SPDX-License-Identifier: EUPL-1.2
/**
 * ExtractionQueue - Request queue management for entity extraction
 *
 * Manages a FIFO queue of extraction requests with:
 * - Maximum queue size (50 items)
 * - Priority support for urgent requests
 * - Status reporting for UI consumption
 * - Automatic processing of queued requests
 */

import { v4 as uuidv4 } from 'uuid';
import { logger } from '../../../utils/logger';
import type {
  EntityExtractionOptions,
  ExtractedEntity,
} from '../IntelligenceService.types';
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';

/**
 * Extraction request with metadata
 */
export interface QueuedExtractionRequest {
  /** Unique request ID */
  id: string;
  /** Extraction options */
  options: EntityExtractionOptions;
  /** Priority (higher = processed first) */
  priority: number;
  /** When the request was queued */
  queuedAt: Date;
  /** Resolve function for the promise */
  resolve: (result: ServiceResult<ExtractedEntity[]>) => void;
  /** Reject function for the promise */
  reject: (error: Error) => void;
}

/**
 * Queue status for UI consumption
 */
export interface QueueStatus {
  /** Number of pending requests */
  pending: number;
  /** Whether the queue is currently processing */
  isProcessing: boolean;
  /** Estimated wait time in milliseconds */
  estimatedWaitMs: number;
  /** Maximum queue size */
  maxSize: number;
}

/**
 * Progress event emitted during processing
 */
export interface ExtractionProgressEvent {
  /** Request ID being processed */
  requestId: string;
  /** Progress status */
  status: 'started' | 'completed' | 'failed';
  /** Error message if failed */
  error?: string;
  /** Remaining items in queue */
  queueRemaining: number;
}

/**
 * Error thrown when queue is full
 */
export class QueueFullError extends Error {
  constructor(message: string = 'Extraction queue is full') {
    super(message);
    this.name = 'QueueFullError';
  }
}

/**
 * Extraction processor function type
 */
export type ExtractionProcessor = (
  options: EntityExtractionOptions
) => Promise<ServiceResult<ExtractedEntity[]>>;

/**
 * Progress listener function type
 */
export type ProgressListener = (event: ExtractionProgressEvent) => void;

/**
 * Deferred result that can be resolved/rejected and later retrieved
 */
interface DeferredResult {
  /** Promise that resolves when processing completes */
  promise: Promise<ServiceResult<ExtractedEntity[]>>;
  /** Resolve the deferred result */
  resolve: (result: ServiceResult<ExtractedEntity[]>) => void;
  /** Reject the deferred result */
  reject: (error: Error) => void;
}

/**
 * Create a deferred result that can be resolved later
 */
function createDeferredResult(): DeferredResult {
  let resolve!: (result: ServiceResult<ExtractedEntity[]>) => void;
  let reject!: (error: Error) => void;

  const promise = new Promise<ServiceResult<ExtractedEntity[]>>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

/**
 * ExtractionQueue class for managing extraction requests
 */
export class ExtractionQueue {
  private readonly queue: QueuedExtractionRequest[] = [];
  private readonly maxSize: number;
  private readonly estimatedProcessingTimeMs: number;
  private processing = false;
  private processor: ExtractionProcessor | null = null;
  private progressListeners: ProgressListener[] = [];
  private readonly deferredResults: Map<string, DeferredResult> = new Map();

  constructor(options?: {
    maxSize?: number;
    estimatedProcessingTimeMs?: number;
  }) {
    this.maxSize = options?.maxSize ?? 50;
    this.estimatedProcessingTimeMs = options?.estimatedProcessingTimeMs ?? 2000;
  }

  /**
   * Set the extraction processor function
   */
  setProcessor(processor: ExtractionProcessor): void {
    this.processor = processor;
  }

  /**
   * Add a progress listener
   */
  addProgressListener(listener: ProgressListener): void {
    this.progressListeners.push(listener);
  }

  /**
   * Remove a progress listener
   */
  removeProgressListener(listener: ProgressListener): void {
    const index = this.progressListeners.indexOf(listener);
    if (index !== -1) {
      this.progressListeners.splice(index, 1);
    }
  }

  /**
   * Emit a progress event to all listeners
   */
  private emitProgress(event: ExtractionProgressEvent): void {
    for (const listener of this.progressListeners) {
      try {
        listener(event);
      } catch (error) {
        logger.warn('Progress listener error', { error });
      }
    }
  }

  /**
   * Enqueue an extraction request
   * @returns Request ID for tracking
   * @throws QueueFullError if queue is at capacity
   */
  async enqueue(
    options: EntityExtractionOptions,
    priority = 0
  ): Promise<string> {
    if (this.queue.length >= this.maxSize) {
      throw new QueueFullError(
        `Extraction queue is full (max ${this.maxSize} items). Please try again later.`
      );
    }

    const requestId = uuidv4();

    const request: QueuedExtractionRequest = {
      id: requestId,
      options,
      priority,
      queuedAt: new Date(),
      resolve: () => {}, // Will be set by getResult or resultPromises
      reject: () => {}, // Will be set by getResult or resultPromises
    };

    // Pre-register deferred result so getResult() works even if processing starts immediately
    // This solves the race condition where processNext() finishes before getResult() is called
    this.deferredResults.set(requestId, createDeferredResult());

    // Insert in priority order (higher priority first)
    let inserted = false;
    for (let i = 0; i < this.queue.length; i++) {
      if (this.queue[i].priority < priority) {
        this.queue.splice(i, 0, request);
        inserted = true;
        break;
      }
    }
    if (!inserted) {
      this.queue.push(request);
    }

    logger.info('Extraction request queued', {
      requestId,
      queuePosition: this.queue.findIndex((r) => r.id === requestId) + 1,
      totalQueued: this.queue.length,
    });

    // Start processing if not already running
    this.processNext().catch((error) => {
      logger.error('ExtractionQueue: processNext failed after enqueue', {
        error: error instanceof Error ? error.message : String(error),
        requestId,
      });
    });

    return requestId;
  }

  /**
   * Get the result of a queued request
   * @returns Promise that resolves when the request is processed
   */
  getResult(requestId: string): Promise<ServiceResult<ExtractedEntity[]>> {
    // Check if we have a deferred result for this request
    const deferred = this.deferredResults.get(requestId);
    if (deferred) {
      return deferred.promise;
    }

    // Request not found - it was never enqueued or was already cleaned up
    return Promise.reject(new Error(`Request ${requestId} not found in queue`));
  }

  /**
   * Cancel a queued request
   * @returns true if request was cancelled, false if not found
   */
  cancel(requestId: string): boolean {
    const index = this.queue.findIndex((r) => r.id === requestId);
    if (index !== -1) {
      this.queue.splice(index, 1);

      // Reject the deferred result
      const cancelError = new Error('Request cancelled');
      const deferred = this.deferredResults.get(requestId);
      if (deferred) {
        deferred.reject(cancelError);
        this.deferredResults.delete(requestId);
      }

      logger.info('Extraction request cancelled', { requestId });
      return true;
    }
    return false;
  }

  /**
   * Get current queue status
   */
  getStatus(): QueueStatus {
    return {
      pending: this.queue.length,
      isProcessing: this.processing,
      estimatedWaitMs: this.queue.length * this.estimatedProcessingTimeMs,
      maxSize: this.maxSize,
    };
  }

  /**
   * Get position of a request in the queue
   * @returns 0-based position, or -1 if not found
   */
  getPosition(requestId: string): number {
    return this.queue.findIndex((r) => r.id === requestId);
  }

  /**
   * Clear all queued requests
   */
  clear(): void {
    const clearError = new Error('Queue cleared');
    for (const request of this.queue) {
      // Reject the deferred result
      const deferred = this.deferredResults.get(request.id);
      if (deferred) {
        deferred.reject(clearError);
        this.deferredResults.delete(request.id);
      }
    }
    this.queue.length = 0;
    // Also clear any orphaned deferred results
    this.deferredResults.clear();
    logger.info('Extraction queue cleared');
  }

  /**
   * Process the next item in the queue
   */
  private async processNext(): Promise<void> {
    if (this.processing || this.queue.length === 0 || !this.processor) {
      return;
    }

    this.processing = true;
    const request = this.queue.shift()!;

    try {
      this.emitProgress({
        requestId: request.id,
        status: 'started',
        queueRemaining: this.queue.length,
      });

      logger.info('Processing extraction request', {
        requestId: request.id,
        queueRemaining: this.queue.length,
      });

      const result = await this.processor(request.options);

      // Resolve the deferred result
      const deferred = this.deferredResults.get(request.id);
      if (deferred) {
        deferred.resolve(result);
        // Note: We keep the deferred in the map so getResult() can still retrieve the promise
        // It will be cleaned up on next enqueue or clear
      }

      this.emitProgress({
        requestId: request.id,
        status: 'completed',
        queueRemaining: this.queue.length,
      });

      logger.info('Extraction request completed', {
        requestId: request.id,
        entitiesExtracted: result.data?.length ?? 0,
      });
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      const errorObj = error instanceof Error ? error : new Error(errorMessage);

      // Reject the deferred result
      const deferred = this.deferredResults.get(request.id);
      if (deferred) {
        deferred.reject(errorObj);
        // Note: We keep the deferred in the map so getResult() can still retrieve the promise
      }

      this.emitProgress({
        requestId: request.id,
        status: 'failed',
        error: errorMessage,
        queueRemaining: this.queue.length,
      });

      logger.error('Extraction request failed', {
        requestId: request.id,
        error: errorMessage,
      });
    } finally {
      this.processing = false;
      // Process next item if available
      this.processNext().catch((error) => {
        logger.error('ExtractionQueue: processNext failed', {
          error: error instanceof Error ? error.message : String(error),
          queueLength: this.queue.length,
        });
      });
    }
  }

  /**
   * Check if queue is empty
   */
  isEmpty(): boolean {
    return this.queue.length === 0;
  }

  /**
   * Get queue length
   */
  get length(): number {
    return this.queue.length;
  }
}
