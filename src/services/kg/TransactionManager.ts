// SPDX-License-Identifier: EUPL-1.2
/**
 * Transaction Manager for Knowledge Graph operations
 * Handles atomic operations across entities, relations, and observations
 */
import type { IDatabaseAccess } from '../../types/IDatabaseAccess';
import { AsyncLocalStorage } from 'node:async_hooks';
import { logger } from '../../utils/logger';
import { DatabaseError } from '../../utils/errors';
import { SecurityValidator } from '../../utils/securityValidation';
import { openGraphChangeScope } from './graphChange/graphChangeScope';

// SQLite error codes that are retryable
const RETRYABLE_SQLITE_ERRORS = new Set([
  'SQLITE_BUSY',
  'SQLITE_LOCKED',
  'SQLITE_BUSY_RECOVERY',
  'SQLITE_BUSY_SNAPSHOT',
]);

export interface TransactionOptions {
  isolationLevel?:
    'READ_UNCOMMITTED' | 'READ_COMMITTED' | 'REPEATABLE_READ' | 'SERIALIZABLE';
  timeout?: number;
  maxRetries?: number;
}

type AsyncTransactionCallback<T> = (tx: IDatabaseAccess) => Promise<T>;

export class TransactionManager {
  /** Serialize async transactions sharing this SQLite connection. */
  private transactionQueue: Promise<void> = Promise.resolve();
  /** Calls nested in an active transaction already own the connection lock. */
  private readonly transactionContext = new AsyncLocalStorage<boolean>();
  // Accepts any IDatabaseAccess implementation (notably MainDatabaseService).
  // Previously this was `MainDatabaseService | any` to accommodate the pre-
  // commit 368383cf/36dd9967 era where callers passed `db as any`. The
  // refactor that landed IDatabaseAccess deliberately threaded the interface
  // through ~70 call sites — TransactionManager is the last gap. Narrowing
  // here lets callers like the LinkedIn-tab handler wiring drop their
  // `services.db as never` casts.
  constructor(private readonly db: IDatabaseAccess) {}

  /**
   * Execute a function within a database transaction with automatic retry
   * Uses MainDatabaseService.withTransaction() for proper ACID guarantees
   *
   * NOTE: Callback must be synchronous for proper atomicity.
   * For async operations, convert to synchronous batching or use executeWithRetry.
   */

  async withTransaction<T>(
    fn: AsyncTransactionCallback<T>,
    options: TransactionOptions = {}
  ): Promise<T> {
    // A nested transaction runs in the owning async chain. Reacquiring the
    // connection lock here would wait forever for the outer call to finish.
    if (this.transactionContext.getStore()) {
      return this.runTransaction(fn, options);
    }

    const release = await this.acquireTransactionLock();
    try {
      return await this.transactionContext.run(true, () =>
        this.runTransaction(fn, options)
      );
    } finally {
      release();
    }
  }

  private async runTransaction<T>(
    fn: AsyncTransactionCallback<T>,
    options: TransactionOptions
  ): Promise<T> {
    const { maxRetries = 3 } = options;
    let attempts = 0;

    while (attempts < maxRetries) {
      try {
        return await this.attemptTransaction(fn);
      } catch (error) {
        attempts++;

        const shouldContinue = await this.handleTransactionError(
          error,
          attempts,
          maxRetries
        );

        if (shouldContinue) continue;
        throw error;
      }
    }

    throw new Error(`Transaction failed after ${maxRetries} attempts`);
  }

  private async acquireTransactionLock(): Promise<() => void> {
    const previous = this.transactionQueue;
    let release!: () => void;
    this.transactionQueue = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    return release;
  }

  /**
   * Attempt a single transaction execution
   * @private
   */
  private async attemptTransaction<T>(
    fn: AsyncTransactionCallback<T>
  ): Promise<T> {
    // Manual transaction management for proper async support
    // Note: better-sqlite3's withTransaction is synchronous only
    // AD-28: graph changes emitted inside the attempt (across awaits) are
    // buffered in this scope, delivered after COMMIT, dropped on ROLLBACK.
    const changeScope = openGraphChangeScope();
    this.db.beginTransaction();

    try {
      const result = await changeScope.run(() => fn(this.db));
      this.db.commit();
      changeScope.commit();
      return result;
    } catch (error) {
      changeScope.discard();
      // A failing rollback must not replace the original error: the retry
      // decision reads its SQLite code (a BUSY COMMIT must stay retryable).
      try {
        this.db.rollback();
      } catch (rollbackError) {
        logger.error('Transaction rollback failed', {
          errorMessage: (rollbackError as Error).message,
        });
      }
      throw error;
    }
  }

  /**
   * Handle transaction error and determine if retry should continue
   * @private
   */
  private async handleTransactionError(
    error: unknown,
    attempts: number,
    maxRetries: number
  ): Promise<boolean> {
    const sqliteError = error as { code?: string; message?: string };
    const isRetryable = !!(
      sqliteError.code && RETRYABLE_SQLITE_ERRORS.has(sqliteError.code)
    );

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
      return true; // Continue retry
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

    return false; // Do not continue retry
  }

  /**
   * Handle sync transaction error and determine if retry is needed
   * @private
   */
  private handleSyncTransactionError(
    error: unknown,
    attempts: number,
    maxRetries: number
  ): { shouldRetry: boolean; isRetryable: boolean } {
    const sqliteError = error as { code?: string; message?: string };
    const isRetryable = !!(
      sqliteError.code && RETRYABLE_SQLITE_ERRORS.has(sqliteError.code)
    );

    if (attempts < maxRetries && isRetryable) {
      logger.warn(
        `Sync transaction attempt ${attempts} failed, retrying immediately...`,
        {
          errorCode: sqliteError.code,
          errorMessage: sqliteError.message,
          attemptsRemaining: maxRetries - attempts,
        }
      );
      return { shouldRetry: true, isRetryable };
    }

    logger.error('Sync transaction failed', {
      errorCode: sqliteError.code,
      errorMessage: sqliteError.message,
      attempts,
      maxRetries,
    });

    return { shouldRetry: false, isRetryable };
  }

  /**
   * Execute a synchronous function within a transaction (preferred method)
   * Provides true atomic guarantees using MainDatabaseService.withTransaction()
   *
   * @example
   * await transactionManager.withTransactionSync(() => {
   *   const contact = contactService.createContactSync(data);
   *   const email = emailService.createEmailSync(emailData);
   *   relationService.createRelationSync(contact.id, email.id, 'has_email');
   *   return contact;
   * });
   */
  withTransactionSync<T>(fn: () => T, options: TransactionOptions = {}): T {
    const { maxRetries = 3 } = options;
    let attempts = 0;
    let lastError: any;

    while (attempts < maxRetries) {
      // AD-28: one graph-change scope per attempt (see attemptTransaction).
      const changeScope = openGraphChangeScope();
      try {
        const result = changeScope.run(() => this.db.withTransaction(fn));
        changeScope.commit();
        return result;
      } catch (error) {
        changeScope.discard();
        attempts++;
        lastError = error;

        const { shouldRetry, isRetryable } = this.handleSyncTransactionError(
          error,
          attempts,
          maxRetries
        );

        if (shouldRetry) {
          continue;
        }

        if (attempts >= maxRetries && isRetryable) {
          const sqliteErr = error as { code?: string; message?: string };
          throw new DatabaseError(
            `Sync transaction failed after ${maxRetries} attempts due to database lock/busy`,
            {
              code: sqliteErr.code,
              attempts,
              originalError: sqliteErr.message,
            }
          );
        }

        throw error;
      }
    }

    throw (
      lastError ||
      new Error(`Sync transaction failed after ${maxRetries} attempts`)
    );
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
        const sqliteError = error as { code?: string; message?: string };
        const isRetryable = !!(
          sqliteError.code && RETRYABLE_SQLITE_ERRORS.has(sqliteError.code)
        );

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
    SecurityValidator.validateSavepointName(name);
    await this.db.run(`SAVEPOINT ${name}`);
  }

  /**
   * Release a savepoint
   */
  async releaseSavepoint(name: string): Promise<void> {
    SecurityValidator.validateSavepointName(name);
    await this.db.run(`RELEASE SAVEPOINT ${name}`);
  }

  /**
   * Rollback to a savepoint
   */
  async rollbackToSavepoint(name: string): Promise<void> {
    SecurityValidator.validateSavepointName(name);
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
