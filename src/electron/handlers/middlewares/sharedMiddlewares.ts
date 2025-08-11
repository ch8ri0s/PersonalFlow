import { createRateLimitMiddleware, rateLimiterManager } from '../../../utils/rateLimiter';
import { logger } from '../../../utils/logger';
import { z } from 'zod';

// Ensure predefined limiters exist
rateLimiterManager.initializePredefinedLimiters();

export const loggingMiddleware = async (context: any, next: () => Promise<any>) => {
  logger.debug(`Handler started: ${context.eventName}`, {
    entity: context.entityName,
    operation: context.operation,
    args: context.args,
  });
  const start = Date.now();
  try {
    const result = await next();
    logger.debug(`Handler completed: ${context.eventName}`, {
      entity: context.entityName,
      operation: context.operation,
      duration: Date.now() - start,
    });
    return result;
  } catch (error) {
    logger.error(`Handler failed: ${context.eventName}`, {
      entity: context.entityName,
      operation: context.operation,
      error: error instanceof Error ? error.message : error,
      duration: Date.now() - start,
    });
    throw error;
  }
};

// Adapter to use createRateLimitMiddleware (args,next) with handler middleware (context,next)
export function createLimiterMiddleware(limiterName: string) {
  const rl = createRateLimitMiddleware(limiterName);
  return async (context: any, next: () => Promise<any>) => rl({ userId: 'default' }, next);
}

export function withLimiter<T extends any[]>(limiterName: string, fn: (...args: T) => Promise<any>) {
  const rl = createRateLimitMiddleware(limiterName);
  return async (...args: T) => rl({ userId: 'default' }, () => fn(...args));
}

// Domain-specific helpers
export const aiRequestsRateLimitMiddleware = createLimiterMiddleware('ai_requests');
export const withAIRequestsRateLimit = <T extends any[]>(fn: (...args: T) => Promise<any>) => withLimiter('ai_requests', fn);

export const linkedinEnrichmentRateLimitMiddleware = createLimiterMiddleware('linkedin_enrichment');
export const withLinkedInEnrichmentRateLimit = <T extends any[]>(fn: (...args: T) => Promise<any>) => withLimiter('linkedin_enrichment', fn);

export const csvImportRateLimitMiddleware = createLimiterMiddleware('csv_import');
export const withCsvImportRateLimit = <T extends any[]>(fn: (...args: T) => Promise<any>) => withLimiter('csv_import', fn);

// Validation middleware using Zod tuple schemas
export function createValidationMiddleware<T extends z.ZodTuple<any>>(schema: T) {
  return async (context: any, next: () => Promise<any>) => {
    try {
      // Validate the arguments tuple
      const validatedArgs = schema.parse(context.args);
      
      // Replace context.args with validated args
      context.args = validatedArgs;
      
      logger.debug(`Arguments validated for ${context.eventName}`, {
        operation: context.operation,
        argsCount: validatedArgs.length
      });
      
      return await next();
    } catch (error) {
      if (error instanceof z.ZodError) {
        const validationError = new Error(
          `Invalid arguments for ${context.eventName}: ${error.issues
            .map(issue => `${issue.path.join('.')}: ${issue.message}`)
            .join(', ')}`
        );
        
        logger.error('Argument validation failed', {
          eventName: context.eventName,
          operation: context.operation,
          validationErrors: error.issues,
          receivedArgs: context.args
        });
        
        throw validationError;
      }
      throw error;
    }
  };
}

// Per-entity helpers
export function createEntityRateLimiters(entity: string) {
  const prefix = entity.toLowerCase();
  return {
    createMiddleware: createLimiterMiddleware(`${prefix}_create`),
    opsMiddleware: createLimiterMiddleware(`${prefix}_ops`),
    searchMiddleware: createLimiterMiddleware(`${prefix}_search`),
    withCreate: <T extends any[]>(fn: (...args: T) => Promise<any>) => withLimiter(`${prefix}_create`, fn),
    withOps: <T extends any[]>(fn: (...args: T) => Promise<any>) => withLimiter(`${prefix}_ops`, fn),
    withSearch: <T extends any[]>(fn: (...args: T) => Promise<any>) => withLimiter(`${prefix}_search`, fn),
  };
}


