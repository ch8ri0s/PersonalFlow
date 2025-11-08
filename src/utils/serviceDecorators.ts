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
  return function<This extends { ensureInitialized(): Promise<void> }>(
    target: (this: This, ...args: T) => Promise<R>,
    _context: ClassMethodDecoratorContext
  ) {
    return async function(this: This, ...args: T): Promise<R> {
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
          methodName 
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
    logger.error(`Error in ${serviceName}.${methodName}`, { error, serviceName, methodName });
    return ServiceResultBuilder.fromError(error, `Failed to execute ${serviceName}.${methodName}`) as T;
  }
}

/**
 * Batch operation wrapper that handles common patterns for bulk operations
 */
export async function executeBatchOperation<T, R>(
  service: { ensureInitialized(): Promise<void> },
  serviceName: string,
  methodName: string,
  items: T[],
  operation: (item: T) => Promise<R>,
  options: {
    batchSize?: number;
    continueOnError?: boolean;
    logProgress?: boolean;
  } = {}
): Promise<R[]> {
  const { batchSize = 50, continueOnError = false, logProgress = false } = options;
  
  try {
    await service.ensureInitialized();
    
    if (!items || items.length === 0) {
      return [] as R[];
    }

    const results: R[] = [];
    const errors: Error[] = [];
    
    // Process items in batches to avoid memory issues
    for (let i = 0; i < items.length; i += batchSize) {
      const batch = items.slice(i, i + batchSize);
      
      if (logProgress && batch.length > 1) {
        logger.info(`${serviceName}.${methodName}: Processing batch ${Math.floor(i / batchSize) + 1}/${Math.ceil(items.length / batchSize)}`, {
          batchSize: batch.length,
          totalItems: items.length
        });
      }
      
      // Process batch items
      const batchPromises = batch.map(async (item) => {
        try {
          return await operation(item);
        } catch (error) {
          if (continueOnError) {
            logger.warn(`${serviceName}.${methodName}: Item failed but continuing`, { error });
            errors.push(error as Error);
            return null;
          } else {
            throw error;
          }
        }
      });
      
      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults.filter(result => result !== null) as R[]);
    }
    
    if (errors.length > 0) {
      logger.warn(`${serviceName}.${methodName}: Completed with ${errors.length} errors`, {
        errorCount: errors.length,
        successCount: results.length
      });
    }
    
    return results;
    
  } catch (error) {
    logger.error(`Error in batch operation ${serviceName}.${methodName}`, { 
      error, 
      itemCount: items.length,
      serviceName,
      methodName 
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
    logger.error(`Error in transactional operation ${serviceName}.${methodName}`, { 
      error, 
      serviceName,
      methodName 
    });
    return ServiceResultBuilder.fromError(error, `Transaction failed in ${serviceName}.${methodName}`) as T;
  }
}