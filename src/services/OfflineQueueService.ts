// SPDX-License-Identifier: EUPL-1.2
/**
 * OfflineQueueService
 * Queues operations that require network connectivity and processes them
 * when the connection is restored.
 *
 * Story 6-8: Offline Operation
 */

import { randomUUID } from 'crypto';
import { logger } from '../utils/logger.js';
import { NetworkStatusService } from './NetworkStatusService.js';

export interface QueuedOperation {
  id: string;
  type: string;
  payload: Record<string, unknown>;
  created_at: string;
  retry_count: number;
  max_retries: number;
  last_error?: string;
}

export type OperationExecutor = (
  operation: QueuedOperation
) => Promise<{ success: boolean; error?: string }>;

type ExecuteResult = 'processed' | 'failed' | 'retry';

/** Minimal DB interface for persistence (compatible with DatabaseService.db) */
interface DatabaseServiceLike {
  db: {
    prepare(sql: string): {
      run(...params: unknown[]): unknown;
      all(...params: unknown[]): unknown[];
      get(...params: unknown[]): unknown;
    };
  };
}

export class OfflineQueueService {
  private queue: QueuedOperation[] = [];
  private executors: Map<string, OperationExecutor> = new Map();
  private processing = false;
  private unsubscribe: (() => void) | null = null;
  private networkStatusService: NetworkStatusService;
  private readonly default_max_retries: number;
  private readonly db: DatabaseServiceLike | null;

  constructor(
    networkStatusService: NetworkStatusService,
    options?: { default_max_retries?: number; db?: DatabaseServiceLike }
  ) {
    this.networkStatusService = networkStatusService;
    this.default_max_retries = options?.default_max_retries ?? 3;
    this.db = options?.db ?? null;
  }

  /**
   * Start listening for network status changes to auto-process queue.
   * Also loads any persisted operations from the database.
   */
  start(): void {
    this.loadPersistedQueue();
    this.unsubscribe = this.networkStatusService.onStatusChange(
      (is_online: boolean) => {
        if (is_online && this.queue.length > 0) {
          logger.info(
            `Network restored, processing ${this.queue.length} queued operations`
          );
          this.processQueue().catch((error) => {
            logger.error(
              'OfflineQueueService: processQueue failed on network restore',
              {
                error:
                  error instanceof Error ? error.message : String(error),
                queueLength: this.queue.length,
              }
            );
          });
        }
      }
    );
    logger.info('OfflineQueueService started');
  }

  /**
   * Stop listening and clear the queue.
   */
  stop(): void {
    if (this.unsubscribe) {
      this.unsubscribe();
      this.unsubscribe = null;
    }
    this.queue = [];
    this.executors.clear();
    logger.info('OfflineQueueService stopped');
  }

  /**
   * Register an executor for a specific operation type.
   */
  registerExecutor(type: string, executor: OperationExecutor): void {
    this.executors.set(type, executor);
  }

  /**
   * Enqueue an operation to be processed when connectivity returns.
   */
  enqueue(operation: {
    type: string;
    payload: Record<string, unknown>;
    max_retries?: number;
  }): QueuedOperation {
    const queued: QueuedOperation = {
      id: `op_${randomUUID()}`,
      type: operation.type,
      payload: operation.payload,
      created_at: new Date().toISOString(),
      retry_count: 0,
      max_retries: operation.max_retries ?? this.default_max_retries,
    };

    this.queue.push(queued);
    this.persistOperation(queued);
    logger.info(`Enqueued offline operation: ${queued.type} (${queued.id})`);
    return queued;
  }

  /**
   * Process all queued operations.
   * Called automatically when network is restored, or manually.
   */
  async processQueue(): Promise<{
    processed: number;
    failed: number;
    remaining: number;
  }> {
    if (this.processing || !this.networkStatusService.isOnline()) {
      if (!this.networkStatusService.isOnline()) {
        logger.warn('Cannot process queue: still offline');
      }
      return { processed: 0, failed: 0, remaining: this.queue.length };
    }

    this.processing = true;
    let processed = 0;
    let failed = 0;
    const retryable: QueuedOperation[] = [];

    try {
      while (this.queue.length > 0) {
        const operation = this.queue.shift()!;
        const outcome = await this.executeOperation(operation);

        if (outcome === 'processed') {
          processed++;
          this.removePersistedOperation(operation.id);
        } else if (outcome === 'retry') {
          retryable.push(operation);
          this.updatePersistedOperation(operation);
        } else {
          failed++;
          this.removePersistedOperation(operation.id);
        }
      }
      this.queue.push(...retryable);
    } finally {
      this.processing = false;
    }

    return { processed, failed, remaining: this.queue.length };
  }

  /**
   * Get the count of queued operations.
   */
  getQueuedCount(): number {
    return this.queue.length;
  }

  /**
   * Get all queued operations (for inspection/debugging).
   */
  getQueuedOperations(): readonly QueuedOperation[] {
    return [...this.queue];
  }

  // ==================== Persistence Helpers ====================

  /**
   * Load persisted operations from SQLite into the in-memory queue
   */
  private loadPersistedQueue(): void {
    if (!this.db) return;
    try {
      const rows = this.db.db
        .prepare('SELECT * FROM offline_queue ORDER BY created_at ASC')
        .all() as Array<{
        id: string;
        type: string;
        payload: string;
        created_at: string;
        retry_count: number;
        max_retries: number;
        last_error: string | null;
      }>;

      for (const row of rows) {
        if (!this.queue.some((op) => op.id === row.id)) {
          this.queue.push({
            id: row.id,
            type: row.type,
            payload: JSON.parse(row.payload),
            created_at: row.created_at,
            retry_count: row.retry_count,
            max_retries: row.max_retries,
            last_error: row.last_error || undefined,
          });
        }
      }

      if (rows.length > 0) {
        logger.info(
          `Loaded ${rows.length} persisted operations from offline queue`
        );
      }
    } catch (error) {
      logger.warn('Failed to load persisted offline queue', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Persist a new operation to SQLite
   */
  private persistOperation(op: QueuedOperation): void {
    if (!this.db) return;
    try {
      this.db.db
        .prepare(
          'INSERT INTO offline_queue (id, type, payload, created_at, retry_count, max_retries, last_error) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          op.id,
          op.type,
          JSON.stringify(op.payload),
          op.created_at,
          op.retry_count,
          op.max_retries,
          op.last_error || null
        );
    } catch (error) {
      logger.warn('Failed to persist offline operation', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Update a persisted operation (retry count, last error)
   */
  private updatePersistedOperation(op: QueuedOperation): void {
    if (!this.db) return;
    try {
      this.db.db
        .prepare(
          'UPDATE offline_queue SET retry_count = ?, last_error = ? WHERE id = ?'
        )
        .run(op.retry_count, op.last_error || null, op.id);
    } catch (error) {
      logger.warn('Failed to update persisted offline operation', {
        error: (error as Error).message,
      });
    }
  }

  /**
   * Remove a processed or permanently failed operation from SQLite
   */
  private removePersistedOperation(id: string): void {
    if (!this.db) return;
    try {
      this.db.db.prepare('DELETE FROM offline_queue WHERE id = ?').run(id);
    } catch (error) {
      logger.warn('Failed to remove persisted offline operation', {
        error: (error as Error).message,
      });
    }
  }

  // ==================== Execution Helpers ====================

  /**
   * Execute a single operation and determine the outcome.
   */
  private async executeOperation(
    operation: QueuedOperation
  ): Promise<ExecuteResult> {
    const executor = this.executors.get(operation.type);
    if (!executor) {
      logger.warn(
        `No executor registered for operation type: ${operation.type}`
      );
      return 'failed';
    }

    try {
      const result = await executor(operation);
      if (result.success) {
        logger.info(
          `Processed queued operation: ${operation.type} (${operation.id})`
        );
        return 'processed';
      }
      return this.handleOperationFailure(
        operation,
        result.error ?? 'Unknown error'
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      return this.handleOperationFailure(operation, message);
    }
  }

  /**
   * Handle a failed operation: increment retry count and decide retry or permanent fail.
   */
  private handleOperationFailure(
    operation: QueuedOperation,
    error_message: string
  ): ExecuteResult {
    operation.retry_count++;
    operation.last_error = error_message;

    if (operation.retry_count < operation.max_retries) {
      logger.warn(
        `Operation ${operation.id} failed (retry ${operation.retry_count}/${operation.max_retries}): ${error_message}`
      );
      return 'retry';
    }

    logger.error(
      `Operation ${operation.id} permanently failed after ${operation.max_retries} retries: ${error_message}`
    );
    return 'failed';
  }
}
