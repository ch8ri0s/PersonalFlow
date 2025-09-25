/**
 * Central middleware integration for IPC handlers
 */

export { rateLimit, rateLimitMiddleware, RateLimitConfigs } from './rateLimiter';
export {
  authorize,
  withAuthorization,
  setupWindowCleanup,
  authManager,
  AuthorizationConfigs,
  type UserContext,
  type AuthorizationConfig
} from './authorization';

import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { rateLimit } from './rateLimiter';
import { authorize } from './authorization';
import { logger } from '../../../utils/logger';

/**
 * Combined security middleware for IPC handlers
 * Applies both rate limiting and authorization
 */
export function withSecurity(channel: string) {
  return function securityWrapper(
    target: any,
    propertyKey: string,
    descriptor: PropertyDescriptor
  ) {
    const originalMethod = descriptor.value;

    descriptor.value = async function (
      event: IpcMainInvokeEvent,
      ...args: any[]
    ) {
      try {
        // Apply rate limiting
        const rateLimitResult = rateLimit(channel, event.sender.id.toString());
        if (!rateLimitResult.allowed) {
          logger.warn(`Rate limit exceeded for ${channel}`, {
            senderId: event.sender.id,
            channel,
          });
          throw new Error(rateLimitResult.message);
        }

        // Apply authorization
        const authResult = authorize(channel, event);
        if (!authResult.authorized) {
          logger.warn(`Authorization failed for ${channel}`, {
            senderId: event.sender.id,
            channel,
            reason: authResult.reason,
          });
          throw new Error(authResult.reason);
        }

        // Log the authorized request
        logger.info(`Authorized IPC request: ${channel}`, {
          userId: authResult.context?.userId,
          username: authResult.context?.username,
          role: authResult.context?.role,
          channel,
        });

        // Call original method with user context injected
        return originalMethod.call(this, event, authResult.context, ...args);
      } catch (error) {
        logger.error(`Security middleware error for ${channel}:`, error);
        throw error;
      }
    };

    return descriptor;
  };
}

/**
 * Apply security middleware to an IPC handler
 */
export function secureIpcHandler<T extends any[], R>(
  channel: string,
  handler: (event: IpcMainInvokeEvent, ...args: T) => Promise<R>
) {
  return async (event: IpcMainInvokeEvent, ...args: T): Promise<R> => {
    // Apply rate limiting
    const rateLimitResult = rateLimit(channel, event.sender.id.toString());
    if (!rateLimitResult.allowed) {
      logger.warn(`Rate limit exceeded for ${channel}`, {
        senderId: event.sender.id,
        channel,
      });
      throw new Error(rateLimitResult.message);
    }

    // Apply authorization
    const authResult = authorize(channel, event);
    if (!authResult.authorized) {
      logger.warn(`Authorization failed for ${channel}`, {
        senderId: event.sender.id,
        channel,
        reason: authResult.reason,
      });
      throw new Error(authResult.reason);
    }

    // Log the authorized request
    logger.info(`Authorized IPC request: ${channel}`, {
      userId: authResult.context?.userId,
      username: authResult.context?.username,
      role: authResult.context?.role,
      channel,
    });

    // Execute handler
    return handler(event, ...args);
  };
}

/**
 * Register a secure IPC handler with automatic security middleware
 */
export function handleSecure<T extends any[], R>(
  channel: string,
  handler: (event: IpcMainInvokeEvent, context: any, ...args: T) => Promise<R>
) {
  ipcMain.handle(channel, async (event, ...args: T) => {
    // Apply rate limiting
    const rateLimitResult = rateLimit(channel, event.sender.id.toString());
    if (!rateLimitResult.allowed) {
      logger.warn(`Rate limit exceeded for ${channel}`, {
        senderId: event.sender.id,
        channel,
      });
      throw new Error(rateLimitResult.message);
    }

    // Apply authorization
    const authResult = authorize(channel, event);
    if (!authResult.authorized) {
      logger.warn(`Authorization failed for ${channel}`, {
        senderId: event.sender.id,
        channel,
        reason: authResult.reason,
      });
      throw new Error(authResult.reason);
    }

    // Execute handler with context
    return handler(event, authResult.context, ...args);
  });
}

/**
 * Security audit logger
 */
export function auditLog(action: string, context: any, details: any = {}) {
  logger.info('[SECURITY AUDIT]', {
    action,
    timestamp: new Date().toISOString(),
    userId: context?.userId,
    username: context?.username,
    role: context?.role,
    ...details,
  });
}