import { logger } from '../../../utils/logger';
import { ErrorMigrationHelpers } from '../../../utils/modernErrorHandling';

export interface MiddlewareContext {
  eventName: string;
  entityName: string;
  operation: string;
  args: any[];
  startTime: number;
}

export type HandlerMiddleware = (
  context: MiddlewareContext,
  next: () => Promise<any>
) => Promise<any>;

export const standardMiddlewares = {
  logging: async (context: MiddlewareContext, next: () => Promise<any>) => {
    logger.debug(`Handler started: ${context.eventName}`, {
      entity: context.entityName,
      operation: context.operation,
      args: context.args,
    });

    try {
      const result = await next();
      logger.debug(`Handler completed: ${context.eventName}`, {
        entity: context.entityName,
        operation: context.operation,
        duration: Date.now() - context.startTime,
      });
      return result;
    } catch (error) {
      logger.error(`Handler failed: ${context.eventName}`, {
        entity: context.entityName,
        operation: context.operation,
        error: error instanceof Error ? error.message : error,
        duration: Date.now() - context.startTime,
      });
      throw error;
    }
  },

  validation:
    (requiredFields: string[]) =>
    async (context: MiddlewareContext, next: () => Promise<any>) => {
      if (requiredFields.length > 0 && context.args.length > 0) {
        const data = context.args[0];
        if (typeof data === 'object' && data !== null) {
          for (const field of requiredFields) {
            const fieldValidation = ErrorMigrationHelpers.validateCondition(
              field in data,
              `Required field '${field}' is missing`,
              {
                service: 'UnifiedHandlerFactory',
                operation: 'requiredFields',
              }
            );
            if (fieldValidation && 'error' in fieldValidation) {
              throw new Error(fieldValidation.error!);
            }
          }
        }
      }

      return next();
    },

  rateLimit: (maxRequests: number, windowMs: number) => {
    const requests = new Map<string, number[]>();

    return async (context: MiddlewareContext, next: () => Promise<any>) => {
      const key = context.eventName;
      const now = Date.now();
      const windowStart = now - windowMs;

      if (!requests.has(key)) {
        requests.set(key, []);
      }

      const timestamps = requests.get(key)!;
      const validTimestamps = timestamps.filter((t) => t > windowStart);

      const rateLimitValidation = ErrorMigrationHelpers.validateCondition(
        validTimestamps.length < maxRequests,
        `Rate limit exceeded for ${context.eventName}`,
        { service: 'UnifiedHandlerFactory', operation: 'rateLimit' }
      );
      if (rateLimitValidation && 'error' in rateLimitValidation) {
        throw new Error(rateLimitValidation.error!);
      }

      validTimestamps.push(now);
      requests.set(key, validTimestamps);

      return next();
    };
  },
};

export default standardMiddlewares;
