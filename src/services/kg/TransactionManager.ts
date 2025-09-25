import type { DatabaseService, ServiceResult } from '../../types/services';
import { safeExecute } from '../../utils/modernErrorHandling';
import { logger } from '../../utils/logger';

/**
 * Transaction manager for atomic Knowledge Graph operations
 * Ensures data consistency across entity, relation, and observation operations
 */
export class TransactionManager {
  constructor(private db: DatabaseService) {}

  /**
   * Execute operations within a database transaction
   * All operations succeed or all fail atomically
   */
  async executeTransaction<T>(
    operations: (tx: any) => Promise<T>,
    context?: string
  ): Promise<ServiceResult<T>> {
    return safeExecute(
      async () => {
        const database = (this.db as any).db;

        if (!database) {
          throw new Error('Database not initialized');
        }

        let result: T;

        // Use better-sqlite3 transaction
        const transaction = database.transaction(async () => {
          result = await operations(database);
        });

        try {
          await transaction();
          logger.info(`Transaction completed successfully`, { context });
          return result!;
        } catch (error) {
          logger.error(`Transaction failed, rolling back`, { context, error });
          throw error;
        }
      },
      { context: context || 'Transaction' }
    );
  }

  /**
   * Execute multiple operations in sequence within a transaction
   */
  async executeSequentialTransaction<T>(
    operations: Array<() => Promise<any>>,
    context?: string
  ): Promise<ServiceResult<T[]>> {
    return this.executeTransaction(async (tx) => {
      const results: T[] = [];

      for (const operation of operations) {
        const result = await operation();
        results.push(result);
      }

      return results;
    }, context);
  }

  /**
   * Execute operations with retry logic for deadlocks
   */
  async executeWithRetry<T>(
    operations: (tx: any) => Promise<T>,
    maxRetries: number = 3,
    context?: string
  ): Promise<ServiceResult<T>> {
    let lastError: Error | undefined;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      const result = await this.executeTransaction(operations, context);

      if (result.success) {
        return result;
      }

      lastError = new Error(result.error || 'Transaction failed');

      // Check if error is retryable (deadlock, busy, etc)
      const errorMessage = result.error?.toLowerCase() || '';
      const isRetryable =
        errorMessage.includes('busy') ||
        errorMessage.includes('locked') ||
        errorMessage.includes('deadlock');

      if (!isRetryable) {
        return result;
      }

      // Exponential backoff
      const delay = Math.min(100 * Math.pow(2, attempt - 1), 1000);
      logger.warn(`Transaction retry attempt ${attempt}/${maxRetries}`, {
        context,
        delay,
        error: result.error,
      });

      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    return {
      success: false,
      error: lastError?.message || 'Transaction failed after retries',
      data: undefined as any,
    };
  }

  /**
   * Create savepoint for nested transactions
   */
  async withSavepoint<T>(
    name: string,
    operations: () => Promise<T>
  ): Promise<ServiceResult<T>> {
    return safeExecute(
      async () => {
        const database = (this.db as any).db;

        // Create savepoint
        database.exec(`SAVEPOINT ${name}`);

        try {
          const result = await operations();
          database.exec(`RELEASE SAVEPOINT ${name}`);
          return result;
        } catch (error) {
          database.exec(`ROLLBACK TO SAVEPOINT ${name}`);
          throw error;
        }
      },
      { context: `Savepoint: ${name}` }
    );
  }
}
