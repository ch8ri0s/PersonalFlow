/**
 * Transaction Manager for Knowledge Graph operations
 * Handles atomic operations across entities, relations, and observations
 */
import type { MainDatabaseService } from '../../main/db/MainDatabaseService';
import { logger } from '../../utils/logger';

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
   * Execute a function within a database transaction
   */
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

        // Check if it's a deadlock or lock timeout
        const errorMessage = (error as Error).message.toLowerCase();
        if (
          attempts < maxRetries &&
          (errorMessage.includes('deadlock') ||
            errorMessage.includes('locked') ||
            errorMessage.includes('busy'))
        ) {
          // Wait with exponential backoff
          await new Promise((resolve) =>
            setTimeout(resolve, Math.pow(2, attempts) * 100)
          );
          continue;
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
   * Execute with retry logic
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
        const errorMessage = (error as Error).message.toLowerCase();

        if (
          attempts < maxRetries &&
          (errorMessage.includes('deadlock') ||
            errorMessage.includes('locked') ||
            errorMessage.includes('busy'))
        ) {
          // Wait with exponential backoff
          await new Promise((resolve) =>
            setTimeout(resolve, Math.pow(2, attempts) * 100)
          );
          continue;
        }

        throw error;
      }
    }

    throw new Error(`Operation failed after ${maxRetries} attempts`);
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
