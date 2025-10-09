/**
 * Transaction Manager for Knowledge Graph operations
 * Handles atomic operations across entities, relations, and observations
 */
import type { MainDatabaseService } from '../../main/db/MainDatabaseService';
import { logger } from '../../utils/logger';
import { DatabaseError } from '../../utils/errors';

// SQLite error codes that are retryable
const RETRYABLE_SQLITE_ERRORS = new Set([
  'SQLITE_BUSY',
  'SQLITE_LOCKED',
  'SQLITE_BUSY_RECOVERY',
  'SQLITE_BUSY_SNAPSHOT',
]);

export interface TransactionOptions {
  isolationLevel?:
    | 'READ_UNCOMMITTED'
    | 'READ_COMMITTED'
    | 'REPEATABLE_READ'
    | 'SERIALIZABLE';
  timeout?: number;
  maxRetries?: number;
}

export class TransactionManager {
  constructor(private db: MainDatabaseService | any) {}

  /**
   * Execute a function within a database transaction with automatic retry
   * Combines transaction rollback with retry logic for transient errors
   */
  // eslint-disable-next-line complexity -- Error handling with retries requires checking multiple conditions
  async withTransaction<T>(
    fn: (tx: any) => Promise<T>,
    options: TransactionOptions = {}
  ): Promise<T> {
    const { maxRetries = 3 } = options;
    let attempts = 0;

    while (attempts < maxRetries) {
      try {
        // Begin transaction
        await this.db.run('BEGIN');

        try {
          // Execute the transactional function
          const result = await fn(this.db);

          // Commit if successful
          await this.db.run('COMMIT');
          return result;
        } catch (error) {
          // Rollback on error
          await this.db.run('ROLLBACK');
          throw error;
        }
      } catch (error) {
        attempts++;

        // Check if it's a retryable SQLite error by examining the error code
        const sqliteError = error as any;
        const isRetryable =
          sqliteError.code && RETRYABLE_SQLITE_ERRORS.has(sqliteError.code);

        if (attempts < maxRetries && isRetryable) {
          // Wait with exponential backoff before retrying the entire transaction
          const backoffMs = Math.pow(2, attempts) * 100;
          logger.warn(
            `Transaction attempt ${attempts} failed with retryable error, retrying...`,
            {
              errorCode: sqliteError.code,
              errorMessage: sqliteError.message,
              attemptsRemaining: maxRetries - attempts,
              backoffMs,
            }
          );
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
          continue; // Retry the entire transaction
        }

        // Non-retryable error or max retries exceeded - wrap in DatabaseError
        logger.error('Transaction failed', {
          errorCode: sqliteError.code,
          errorMessage: sqliteError.message,
          attempts,
          maxRetries,
        });

        if (attempts >= maxRetries && isRetryable) {
          throw new DatabaseError(
            `Transaction failed after ${maxRetries} attempts due to database lock/busy`,
            {
              code: sqliteError.code,
              attempts,
              originalError: sqliteError.message,
            }
          );
        }

        throw error;
      }
    }

    throw new Error(`Transaction failed after ${maxRetries} attempts`);
  }

  /**
   * Execute multiple operations as a batch within a transaction
   */
  async batchExecute(
    operations: Array<() => Promise<any>>,
    options: TransactionOptions = {}
  ): Promise<any[]> {
    return this.withTransaction(async () => {
      const results: any[] = [];
      for (const operation of operations) {
        results.push(await operation());
      }
      return results;
    }, options);
  }

  /**
   * Execute with retry logic (no transaction management)
   */
  async executeWithRetry<T>(
    fn: () => Promise<T>,
    options: TransactionOptions = {}
  ): Promise<T> {
    const { maxRetries = 3 } = options;
    let attempts = 0;

    while (attempts < maxRetries) {
      try {
        return await fn();
      } catch (error) {
        attempts++;

        // Check if it's a retryable SQLite error by examining the error code
        const sqliteError = error as any;
        const isRetryable =
          sqliteError.code && RETRYABLE_SQLITE_ERRORS.has(sqliteError.code);

        if (attempts < maxRetries && isRetryable) {
          // Wait with exponential backoff
          const backoffMs = Math.pow(2, attempts) * 100;
          logger.warn(
            `Retry attempt ${attempts} failed with retryable error, retrying...`,
            {
              errorCode: sqliteError.code,
              errorMessage: sqliteError.message,
              attemptsRemaining: maxRetries - attempts,
              backoffMs,
            }
          );
          await new Promise((resolve) => setTimeout(resolve, backoffMs));
          continue;
        }

        // Non-retryable error or max retries exceeded
        logger.error('Operation failed', {
          errorCode: sqliteError.code,
          errorMessage: sqliteError.message,
          attempts,
          maxRetries,
        });

        if (attempts >= maxRetries && isRetryable) {
          throw new DatabaseError(
            `Operation failed after ${maxRetries} attempts due to database lock/busy`,
            {
              code: sqliteError.code,
              attempts,
              originalError: sqliteError.message,
            }
          );
        }

        throw error;
      }
    }

    throw new DatabaseError(`Operation failed after ${maxRetries} attempts`, {
      maxRetries,
    });
  }

  /**
   * Create a savepoint within a transaction
   */
  async createSavepoint(name: string): Promise<void> {
    await this.db.run(`SAVEPOINT ${name}`);
  }

  /**
   * Release a savepoint
   */
  async releaseSavepoint(name: string): Promise<void> {
    await this.db.run(`RELEASE SAVEPOINT ${name}`);
  }

  /**
   * Rollback to a savepoint
   */
  async rollbackToSavepoint(name: string): Promise<void> {
    await this.db.run(`ROLLBACK TO SAVEPOINT ${name}`);
  }

  /**
   * Check if currently in a transaction
   */
  isInTransaction(): boolean {
    try {
      // SQLite specific check
      const result = this.db.get(
        'SELECT COUNT(*) as count FROM sqlite_master WHERE type="table" AND name="sqlite_sequence"'
      );
      return result !== undefined;
    } catch {
      return false;
    }
  }
}
