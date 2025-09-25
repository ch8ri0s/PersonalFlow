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

/**
 * Register all entity-related IPC handlers
 * Unified handler for all entity operations in the Knowledge Graph
 */
export function registerEntityHandlers(entityService: EntityService) {
  logger.info('Registering entity IPC handlers...');

  /**
   * Create a new entity
   */
  ipcMain.handle(
    'entity:create',
    withValidation(createEntitySchema, async (options: CreateEntityOptions) => {
      logger.debug(
        'IPC entity:create called',
        sanitizeForLogging({
          type: options.type,
          hasData: !!options.data,
        })
      );

      const result = await entityService.createEntity(options);

      if (result.success) {
        logger.debug('Entity created successfully', {
          id: result.data?.id,
          type: options.type,
        });
      } else {
        logger.error('Failed to create entity', {
          error: result.error,
          type: options.type,
        });
      }

      return result;
    })
  );

  /**
   * Get an entity by ID
   */
  ipcMain.handle(
    'entity:get',
    withValidation(idSchema, async (id: string) => {
      logger.debug('IPC entity:get called', { id });

      const result = await entityService.getEntity(id);

      if (result.success) {
        logger.debug('Entity retrieved successfully', {
          id,
          found: !!result.data,
        });
      } else {
        logger.error('Failed to get entity', { error: result.error, id });
      }

      return result;
    })
  );

  /**
   * Update an existing entity
   */
  ipcMain.handle(
    'entity:update',
    withValidation(updateEntitySchema, async (options: UpdateEntityOptions) => {
      logger.debug(
        'IPC entity:update called',
        sanitizeForLogging({
          id: options.id,
          hasData: !!options.data,
        })
      );

      const result = await entityService.updateEntity(options);

      if (result.success) {
        logger.debug('Entity updated successfully', { id: options.id });
      } else {
        logger.error('Failed to update entity', {
          error: result.error,
          id: options.id,
        });
      }

      return result;
    })
  );

  /**
   * Delete an entity (soft delete)
   */
  ipcMain.handle(
    'entity:delete',
    async (event, id: string, userId?: string) => {
      try {
        logger.debug('IPC entity:delete called', { id, userId });

        const result = await entityService.deleteEntity(id, userId);

        if (result.success) {
          logger.debug('Entity deleted successfully', { id });
        } else {
          logger.error('Failed to delete entity', { error: result.error, id });
        }

        return result;
      } catch (error) {
        logger.error('Error in entity:delete handler', {
          error: (error as Error).message,
          id,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Query entities with filters
   */
  ipcMain.handle('entity:query', async (event, options: QueryEntityOptions) => {
    try {
      logger.debug('IPC entity:query called', {
        type: options.type,
        limit: options.limit,
      });

      const result = await entityService.queryEntities(options);

      if (result.success) {
        logger.debug('Entities queried successfully', {
          type: options.type,
          count: result.data?.length || 0,
        });
      } else {
        logger.error('Failed to query entities', {
          error: result.error,
          type: options.type,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in entity:query handler', {
        error: (error as Error).message,
        type: options.type,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  /**
   * Get entities by type
   */
  ipcMain.handle(
    'entity:getByType',
    async (event, type: string, limit?: number) => {
      try {
        logger.debug('IPC entity:getByType called', { type, limit });

        const result = await entityService.getEntitiesByType(
          type as any,
          limit
        );

        if (result.success) {
          logger.debug('Entities retrieved by type', {
            type,
            count: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to get entities by type', {
            error: result.error,
            type,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in entity:getByType handler', {
          error: (error as Error).message,
          type,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Search entities by name
   */
  ipcMain.handle(
    'entity:searchByName',
    async (event, name: string, type?: string) => {
      try {
        logger.debug('IPC entity:searchByName called', { name, type });

        const result = await entityService.searchByName(name, type as any);

        if (result.success) {
          logger.debug('Entity search completed', {
            name,
            type,
            count: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to search entities by name', {
            error: result.error,
            name,
            type,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in entity:searchByName handler', {
          error: (error as Error).message,
          name,
          type,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Check if entity exists
   */
  ipcMain.handle('entity:exists', async (event, id: string) => {
    try {
      logger.debug('IPC entity:exists called', { id });

      const result = await entityService.exists(id);

      logger.debug('Entity existence check completed', {
        id,
        exists: result.data,
      });

      return result;
    } catch (error) {
      logger.error('Error in entity:exists handler', {
        error: (error as Error).message,
        id,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: false,
      };
    }
  });

  /**
   * Batch create entities
   */
  ipcMain.handle(
    'entity:batchCreate',
    async (event, entities: CreateEntityOptions[]) => {
      try {
        logger.debug('IPC entity:batchCreate called', {
          count: entities.length,
        });

        const result = await entityService.batchCreate(entities);

        if (result.success) {
          logger.debug('Batch entity creation completed', {
            requested: entities.length,
            created: result.data?.length || 0,
          });
        } else {
          logger.error('Failed to batch create entities', {
            error: result.error,
            count: entities.length,
          });
        }

        return result;
      } catch (error) {
        logger.error('Error in entity:batchCreate handler', {
          error: (error as Error).message,
          count: entities.length,
        });
        return {
          success: false,
          error: (error as Error).message,
          data: null,
        };
      }
    }
  );

  /**
   * Get entity history (temporal versions)
   */
  ipcMain.handle('entity:getHistory', async (event, id: string) => {
    try {
      logger.debug('IPC entity:getHistory called', { id });

      const result = await entityService.getEntityHistory(id);

      if (result.success) {
        logger.debug('Entity history retrieved', {
          id,
          versions: result.data?.length || 0,
        });
      } else {
        logger.error('Failed to get entity history', {
          error: result.error,
          id,
        });
      }

      return result;
    } catch (error) {
      logger.error('Error in entity:getHistory handler', {
        error: (error as Error).message,
        id,
      });
      return {
        success: false,
        error: (error as Error).message,
        data: null,
      };
    }
  });

  logger.info('Entity IPC handlers registered successfully');
}
