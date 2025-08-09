import { createRateLimitMiddleware, rateLimiterManager } from '../../../utils/rateLimiter';
import { UnifiedHandlerFactory } from '../UnifiedHandlerFactory';
import { validateAndTransformContactData } from '../../../utils/contactHandlerUtils';

// Ensure predefined limiters exist
rateLimiterManager.initializePredefinedLimiters();

// Adapter to use createRateLimitMiddleware (args,next) with handler middleware (context,next)
function adapt(limiterName: string) {
  const rl = createRateLimitMiddleware(limiterName);
  return async (context: any, next: () => Promise<any>) => rl({ userId: 'default' }, next);
}

export const contactCreationRateLimit = adapt('contact_creation');
export const contactOperationsRateLimit = adapt('contact_operations');

export const loggingMiddleware = UnifiedHandlerFactory.middleware.logging;

// Shared transformation middleware for create/update
export const transformCreateUpdateMiddleware = async (
  context: any,
  next: () => Promise<any>
) => {
  if (context.operation === 'create' || context.operation === 'update') {
    const [data] = context.args;
    if (data) {
      context.args[0] = validateAndTransformContactData(data);
    }
  }
  return next();
};

// Helper to wrap custom handlers with operations rate limit
export function withContactOpsRateLimit<T extends any[]>(
  fn: (...args: T) => Promise<any>
) {
  const mw = createRateLimitMiddleware('contact_operations');
  return async (...args: T) => mw({ userId: 'default' }, () => fn(...args));
}


