/**
 * Database Transaction Mixin
 * 
 * Eliminates duplication of transaction patterns across services.
 * Found in ContactService, OrganizationService, KnowledgeGraphService, etc.
 * 
 * Before: ~50 lines of duplicated transaction code per service
 * After: 3-5 lines to use the mixin
 */

import { logger } from '../utils/logger';
import { ServiceResult } from '../types/services';
import { DatabaseService as DatabaseServiceType } from '../types/services';

export interface TransactionOptions {
  retries?: number;
  retryDelay?: number;
  rollbackOnError?: boolean;
  logLevel?: 'debug' | 'info' | 'warn' | 'error';
}

/**
 * Mixin for database transaction management
 * Provides standardized transaction patterns with error handling and retry logic
 */
export class DatabaseTransactionMixin {
  protected db: DatabaseServiceType;
  
  constructor(db: DatabaseServiceType) {
    this.db = db;
  }

  /**
   * Execute an operation within a database transaction with standardized error handling
   */
  protected async withTransaction<T>(
    operation: (db: DatabaseServiceType) => Promise<T>,
    options: TransactionOptions = {}
  ): Promise<ServiceResult<T>> {
    const {
      retries = 3,
      retryDelay = 100,
      rollbackOnError = true,
      logLevel = 'error'
    } = options;

    let lastError: Error | null = null;
    
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        await this.db.beginTransaction();
        
        try {
          const result = await operation(this.db);
          await this.db.commitTransaction();
          
          if (logLevel === 'debug') {
            logger.debug('Transaction completed successfully', { 
              attempt: attempt + 1,
              retries 
            });
          }
          
          return { success: true, data: result };
        } catch (operationError) {
          if (rollbackOnError) {
            try {
              await this.db.rollbackTransaction();
            } catch (rollbackError) {
              logger.error('Failed to rollback transaction:', {
                operationError: operationError instanceof Error ? operationError.message : String(operationError),
                rollbackError: rollbackError instanceof Error ? rollbackError.message : String(rollbackError)
              });
            }
          }
          throw operationError;
        }
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        
        if (attempt < retries - 1) {
          logger.warn(`Transaction attempt ${attempt + 1} failed, retrying...`, {
            error: lastError.message,
            nextAttemptIn: retryDelay
          });
          
          // Wait before retry
          await new Promise(resolve => setTimeout(resolve, retryDelay));
          continue;
        }
        
        // Final attempt failed
        break;
      }
    }

    // All attempts failed
    const errorMessage = lastError?.message || 'Transaction failed';
    
    if (logLevel !== 'debug') {
      logger[logLevel]('Transaction failed after all retries:', {
        error: errorMessage,
        attempts: retries,
        stack: lastError?.stack
      });
    }

    return {
      success: false,
      error: errorMessage,
      code: 500
    };
  }

  /**
   * Execute multiple operations in a single transaction
   */
  protected async withBatchTransaction<T>(
    operations: Array<(db: DatabaseServiceType) => Promise<T>>,
    options: TransactionOptions = {}
  ): Promise<ServiceResult<T[]>> {
    return this.withTransaction(async (db) => {
      const results: T[] = [];
      
      for (const operation of operations) {
        const result = await operation(db);
        results.push(result);
      }
      
      return results;
    }, options);
  }

  /**
   * Execute an operation with transaction if not already in one
   */
  protected async withOptionalTransaction<T>(
    operation: (db: DatabaseServiceType) => Promise<T>,
    forceTransaction: boolean = false,
    options: TransactionOptions = {}
  ): Promise<ServiceResult<T>> {
    // Simple check - in a real implementation you'd want to track transaction state
    if (forceTransaction) {
      return this.withTransaction(operation, options);
    }

    try {
      const result = await operation(this.db);
      return { success: true, data: result };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      logger.error('Operation failed without transaction:', { error: errorMessage });
      
      return {
        success: false,
        error: errorMessage,
        code: 500
      };
    }
  }

  /**
   * Helper for common CRUD operations that need transactions
   */
  protected async createWithTransaction<T>(
    createOperation: (db: DatabaseServiceType) => Promise<T>,
    options: TransactionOptions = {}
  ): Promise<ServiceResult<T>> {
    return this.withTransaction(createOperation, {
      ...options,
      logLevel: options.logLevel || 'info'
    });
  }

  /**
   * Helper for update operations that need transactions
   */
  protected async updateWithTransaction<T>(
    updateOperation: (db: DatabaseServiceType) => Promise<T>,
    options: TransactionOptions = {}
  ): Promise<ServiceResult<T>> {
    return this.withTransaction(updateOperation, {
      ...options,
      logLevel: options.logLevel || 'info'
    });
  }

  /**
   * Helper for delete operations that need transactions
   */
  protected async deleteWithTransaction<T>(
    deleteOperation: (db: DatabaseServiceType) => Promise<T>,
    options: TransactionOptions = {}
  ): Promise<ServiceResult<T>> {
    return this.withTransaction(deleteOperation, {
      ...options,
      logLevel: options.logLevel || 'info'
    });
  }
}

/**
 * Factory function to create transaction mixin for services
 */
export function createTransactionMixin(db: DatabaseServiceType): DatabaseTransactionMixin {
  return new DatabaseTransactionMixin(db);
}

/**
 * Decorator for automatic transaction wrapping (TypeScript decorator)
 */
export function WithTransaction(options: TransactionOptions = {}) {
  return function (target: any, propertyKey: string, descriptor: PropertyDescriptor) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (this: any, ...args: any[]) {
      if (this.db && typeof this.withTransaction === 'function') {
        return this.withTransaction(
          async (db: DatabaseServiceType) => originalMethod.apply(this, args),
          options
        );
      } else {
        // Fallback to original method if transaction support not available
        return originalMethod.apply(this, args);
      }
    };

    return descriptor;
  };
} 