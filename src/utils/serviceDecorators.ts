// SPDX-License-Identifier: EUPL-1.2
/**
 * Service Method Decorators for Reducing Code Duplication
 *
 * Provides decorators and utility functions to eliminate repetitive patterns
 * in service methods, particularly:
 * - ensureInitialized() calls
 * - try-catch error handling
 * - ServiceResult formatting
 * - Logging consistency
 */

import { logger } from './logger';
import { ServiceResultBuilder } from './ServiceResultBuilder';

/**
 * Higher-order function that wraps service methods with common patterns
 * Eliminates duplication of ensureInitialized, try-catch, and error formatting
 */
export function withServiceInitialization<T extends any[], R>(
  serviceName: string,
  methodName: string
) {
  return function <This extends { ensureInitialized(): Promise<void> }>(
    target: (this: This, ...args: T) => Promise<R>,
    _context: ClassMethodDecoratorContext
  ) {
    return async function (this: This, ...args: T): Promise<R> {
      try {
        // Ensure service is initialized before proceeding
        await this.ensureInitialized();

        // Call the original method
        return await target.call(this, ...args);
      } catch (error) {
        // Consistent error logging
        logger.error(`Error in ${serviceName}.${methodName}`, {
          error,
          args: args.length > 0 ? `${args.length} arguments` : 'no arguments',
          serviceName,
          methodName,
        });

        // Return ServiceResult error format
        return ServiceResultBuilder.fromError(
          error,
          `Failed to execute ${serviceName}.${methodName}`
        ) as R;
      }
    };
  };
}

/**
 * Simplified wrapper function for methods that don't need decorator complexity
 * Can be used directly in method implementations
 */
export async function executeWithServiceInit<T>(
  service: { ensureInitialized(): Promise<void> },
  serviceName: string,
  methodName: string,
  operation: () => Promise<T>
): Promise<T> {
  try {
    await service.ensureInitialized();
    return await operation();
  } catch (error) {
    logger.error(`Error in ${serviceName}.${methodName}`, {
      error,
      serviceName,
      methodName,
    });
    return ServiceResultBuilder.fromError(
      error,
      `Failed to execute ${serviceName}.${methodName}`
    ) as T;
  }
}

/**
 * Batch operation wrapper that handles common patterns for bulk operations
 */
interface BatchOperationOptions {
  batchSize?: number;
  continueOnError?: boolean;
  logProgress?: boolean;
}

interface BatchOperationConfig<T, R> {
  service: { ensureInitialized(): Promise<void> };
  serviceName: string;
  methodName: string;
  items: T[];
  operation: (item: T) => Promise<R>;
  options?: BatchOperationOptions;
}

interface BatchItemContext {
  serviceName: string;
  methodName: string;
  continueOnError: boolean;
  errors: Error[];
}

interface BatchProgressContext {
  serviceName: string;
  methodName: string;
  logProgress: boolean;
}

interface BatchProcessContext<T, R> {
  items: T[];
  batchSize: number;
  operation: (item: T) => Promise<R>;
  serviceName: string;
  methodName: string;
  continueOnError: boolean;
  logProgress: boolean;
}

/**
 * Process a single item in the batch with error handling
 */
async function processBatchItem<T, R>(
  item: T,
  operation: (item: T) => Promise<R>,
  context: BatchItemContext
): Promise<R | null> {
  try {
    return await operation(item);
  } catch (error) {
    if (context.continueOnError) {
      logger.warn(
        `${context.serviceName}.${context.methodName}: Item failed but continuing`,
        { error }
      );
      context.errors.push(error as Error);
      return null;
    }
    throw error;
  }
}

/**
 * Log batch progress if enabled
 */
function logBatchProgress(
  batch: any[],
  batchIndex: number,
  totalBatches: number,
  totalItems: number,
  context: BatchProgressContext
): void {
  if (context.logProgress && batch.length > 1) {
    logger.info(
      `${context.serviceName}.${context.methodName}: Processing batch ${batchIndex}/${totalBatches}`,
      {
        batchSize: batch.length,
        totalItems,
      }
    );
  }
}

/**
 * Process all batches and collect results
 */
async function processBatches<T, R>(
  context: BatchProcessContext<T, R>
): Promise<{ results: R[]; errors: Error[] }> {
  const results: R[] = [];
  const errors: Error[] = [];
  const totalBatches = Math.ceil(context.items.length / context.batchSize);

  const itemContext: BatchItemContext = {
    serviceName: context.serviceName,
    methodName: context.methodName,
    continueOnError: context.continueOnError,
    errors,
  };

  const progressContext: BatchProgressContext = {
    serviceName: context.serviceName,
    methodName: context.methodName,
    logProgress: context.logProgress,
  };

  for (let i = 0; i < context.items.length; i += context.batchSize) {
    const batch = context.items.slice(i, i + context.batchSize);
    const batchIndex = Math.floor(i / context.batchSize) + 1;

    logBatchProgress(
      batch,
      batchIndex,
      totalBatches,
      context.items.length,
      progressContext
    );

    const batchPromises = batch.map((item) =>
      processBatchItem(item, context.operation, itemContext)
    );

    const batchResults = await Promise.all(batchPromises);
    results.push(...(batchResults.filter((result) => result !== null) as R[]));
  }

  return { results, errors };
}

export async function executeBatchOperation<T, R>(
  config: BatchOperationConfig<T, R>
): Promise<R[]> {
  const {
    service,
    serviceName,
    methodName,
    items,
    operation,
    options = {},
  } = config;
  const {
    batchSize = 50,
    continueOnError = false,
    logProgress = false,
  } = options;

  try {
    await service.ensureInitialized();

    if (!items || items.length === 0) {
      return [];
    }

    const { results, errors } = await processBatches({
      items,
      batchSize,
      operation,
      serviceName,
      methodName,
      continueOnError,
      logProgress,
    });

    if (errors.length > 0) {
      logger.warn(
        `${serviceName}.${methodName}: Completed with ${errors.length} errors`,
        {
          errorCount: errors.length,
          successCount: results.length,
        }
      );
    }

    return results;
  } catch (error) {
    logger.error(`Error in batch operation ${serviceName}.${methodName}`, {
      error,
      itemCount: items.length,
      serviceName,
      methodName,
    });
    throw error;
  }
}

/**
 * Database operation wrapper with transaction support
 */
export async function executeWithTransaction<T>(
  service: {
    ensureInitialized(): Promise<void>;
    db: any; // DatabaseService interface
  },
  serviceName: string,
  methodName: string,
  operation: () => Promise<T>
): Promise<T> {
  try {
    await service.ensureInitialized();

    await service.db.beginTransaction();

    try {
      const result = await operation();
      await service.db.commitTransaction();
      return result;
    } catch (error) {
      await service.db.rollbackTransaction();
      throw error;
    }
  } catch (error) {
    logger.error(
      `Error in transactional operation ${serviceName}.${methodName}`,
      {
        error,
        serviceName,
        methodName,
      }
    );
    return ServiceResultBuilder.fromError(
      error,
      `Transaction failed in ${serviceName}.${methodName}`
    ) as T;
  }
}
