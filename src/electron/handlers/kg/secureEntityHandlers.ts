import { ipcMain } from 'electron';
import type {
  EntityService,
  CreateEntityOptions,
  UpdateEntityOptions,
  QueryEntityOptions,
} from '../../../services/kg/EntityService';
import { logger } from '../../../utils/logger';
import {
  createEntitySchema,
  updateEntitySchema,
  queryEntitySchema,
  idSchema,
  withValidation,
  sanitizeForLogging,
} from '../validation';
import { rateLimit } from '../middleware/rateLimiter';
import { authorize, type UserContext } from '../middleware/authorization';

/**
 * Secure wrapper for handlers with rate limiting and authorization
 */
function secureHandler<T extends any[], R>(
  channel: string,
  handler: (event: Electron.IpcMainInvokeEvent, context: UserContext | undefined, ...args: T) => Promise<R>
) {
  return async (event: Electron.IpcMainInvokeEvent, ...args: T): Promise<R> => {
    // Apply rate limiting
    const { allowed, message } = rateLimit(channel, event.sender.id.toString());
    if (!allowed) {
      logger.warn(`Rate limit exceeded for ${channel}`, {
        senderId: event.sender.id,
        channel,
      });
      throw new Error(message);
    }

    // Apply authorization
    const { authorized, context, reason } = authorize(channel, event);
    if (!authorized) {
      logger.warn(`Authorization failed for ${channel}`, {
        senderId: event.sender.id,
        channel,
        reason,
      });
      throw new Error(reason);
    }

    // Log the request with user context
    logger.info(`IPC request: ${channel}`, {
      userId: context?.userId,
      username: context?.username,
      role: context?.role,
      channel,
    });

    // Execute the handler with user context
    return handler(event, context, ...args);
  };
}

/**
 * Register all entity-related IPC handlers with security middleware
 */
export function registerSecureEntityHandlers(entityService: EntityService) {
  logger.info('Registering secure entity IPC handlers...');

  /**
   * Create a new entity - with rate limiting and authorization
   */
  ipcMain.handle(
    'entity:create',
    secureHandler(
      'entity:create',
      withValidation(
        createEntitySchema,
        async (
          event: Electron.IpcMainInvokeEvent,
          context: UserContext | undefined,
          options: CreateEntityOptions
        ) => {
          logger.info('Creating entity', {
            type: options.type,
            userId: context?.userId,
            sanitized: sanitizeForLogging(options),
          });

          // Add user context to entity metadata
          const enrichedOptions = {
            ...options,
            metadata: {
              ...options.metadata,
              created_by: context?.userId,
              created_by_username: context?.username,
            },
          };

          const result = await entityService.createEntity(enrichedOptions);

          if (result.success) {
            logger.info('Entity created successfully', {
              entityId: result.data?.id,
              type: options.type,
              userId: context?.userId,
            });
          }

          return result;
        }
      )
    )
  );

  /**
   * Get entity by ID - with rate limiting and authorization
   */
  ipcMain.handle(
    'entity:get',
    secureHandler(
      'entity:get',
      withValidation(
        idSchema,
        async (
          event: Electron.IpcMainInvokeEvent,
          context: UserContext | undefined,
          id: string
        ) => {
          logger.info('Getting entity', { id, userId: context?.userId });

          const result = await entityService.getEntity(id);

          // Filter sensitive data based on user role
          if (result.success && result.data && context?.role === 'readonly') {
            // Remove sensitive metadata for readonly users
            delete result.data.metadata?.created_by;
            delete result.data.metadata?.updated_by;
          }

          return result;
        }
      )
    )
  );

  /**
   * Update entity - with rate limiting and authorization
   */
  ipcMain.handle(
    'entity:update',
    secureHandler(
      'entity:update',
      withValidation(
        updateEntitySchema,
        async (
          event: Electron.IpcMainInvokeEvent,
          context: UserContext | undefined,
          options: UpdateEntityOptions
        ) => {
          logger.info('Updating entity', {
            id: options.id,
            userId: context?.userId,
            sanitized: sanitizeForLogging(options),
          });

          // Add user context to update metadata
          const enrichedOptions = {
            ...options,
            metadata: {
              ...options.metadata,
              updated_by: context?.userId,
              updated_by_username: context?.username,
              updated_at: new Date().toISOString(),
            },
          };

          const result = await entityService.updateEntity(enrichedOptions);

          if (result.success) {
            logger.info('Entity updated successfully', {
              entityId: options.id,
              userId: context?.userId,
            });
          }

          return result;
        }
      )
    )
  );

  /**
   * Delete entity - with rate limiting and authorization
   */
  ipcMain.handle(
    'entity:delete',
    secureHandler(
      'entity:delete',
      withValidation(
        idSchema,
        async (
          event: Electron.IpcMainInvokeEvent,
          context: UserContext | undefined,
          id: string
        ) => {
          logger.warn('Deleting entity', {
            id,
            userId: context?.userId,
            username: context?.username,
          });

          // Log deletion for audit purposes
          logger.audit('Entity deletion requested', {
            entityId: id,
            deletedBy: context?.userId,
            deletedByUsername: context?.username,
            timestamp: new Date().toISOString(),
          });

          const result = await entityService.deleteEntity(id);

          if (result.success) {
            logger.warn('Entity deleted successfully', {
              entityId: id,
              userId: context?.userId,
            });
          }

          return result;
        }
      )
    )
  );

  /**
   * Query entities - with rate limiting and authorization
   */
  ipcMain.handle(
    'entity:query',
    secureHandler(
      'entity:query',
      withValidation(
        queryEntitySchema,
        async (
          event: Electron.IpcMainInvokeEvent,
          context: UserContext | undefined,
          options: QueryEntityOptions
        ) => {
          logger.info('Querying entities', {
            options: sanitizeForLogging(options),
            userId: context?.userId,
          });

          // Apply user-based filtering for non-admin users
          if (context?.role !== 'admin') {
            options = {
              ...options,
              // Add user filter to restrict to user's own data
              additionalFilters: {
                ...options.additionalFilters,
                created_by: context?.userId,
              },
            };
          }

          const result = await entityService.queryEntities(options);

          // Filter sensitive data based on user role
          if (result.success && result.data && context?.role === 'readonly') {
            result.data = result.data.map((entity: any) => {
              // Remove sensitive metadata for readonly users
              delete entity.metadata?.created_by;
              delete entity.metadata?.updated_by;
              return entity;
            });
          }

          return result;
        }
      )
    )
  );

  /**
   * Batch create entities - with strict rate limiting and admin authorization
   */
  ipcMain.handle(
    'entity:batch-create',
    secureHandler(
      'entity:batch-create',
      async (
        event: Electron.IpcMainInvokeEvent,
        context: UserContext | undefined,
        entities: CreateEntityOptions[]
      ) => {
        // Additional check for admin role for batch operations
        if (context?.role !== 'admin') {
          throw new Error('Batch operations require admin privileges');
        }

        logger.info('Batch creating entities', {
          count: entities.length,
          userId: context?.userId,
        });

        // Add user context to all entities
        const enrichedEntities = entities.map((entity) => ({
          ...entity,
          metadata: {
            ...entity.metadata,
            created_by: context?.userId,
            created_by_username: context?.username,
          },
        }));

        const result = await entityService.batchCreateEntities(enrichedEntities);

        if (result.success) {
          logger.info('Batch entities created successfully', {
            count: result.data?.length,
            userId: context?.userId,
          });
        }

        return result;
      }
    )
  );

  logger.info('Secure entity handlers registered successfully');
}

// Add audit logging extension to logger if not exists
if (!logger.audit) {
  logger.audit = (message: string, meta?: any) => {
    logger.info(`[AUDIT] ${message}`, meta);
  };
}