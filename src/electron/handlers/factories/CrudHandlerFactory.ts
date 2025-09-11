/**
 * CRUD Handler Factory
 * 
 * Simplified factory for creating standardized CRUD handlers
 * with extracted complexity and improved testability.
 */

import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../../utils/logger';
import { ServiceResult } from '../../../types/services';

// Import utility modules
import {
  validateCrudOperation,
  ValidationConfig,
  ZodSchemaLike,
} from '../utils/ValidationUtils';
import {
  executeCreateOperation,
  executeUpdateOperation,
  executeDeleteOperation,
  executeGetByIdOperation,
  executeGetAllOperation,
  CrudService,
} from '../utils/ServiceUtils';
import {
  executeWithCaching,
  CacheConfig,
  HandlerCacheManager,
} from '../utils/CacheUtils';
import {
  executeWithMetrics,
  MetricsConfig,
  HandlerMetricsManager,
} from '../utils/MetricsUtils';

/**
 * Configuration for CRUD handlers
 */
export interface CrudHandlerConfig {
  entityName: string;
  eventPrefix: string;
  requiredCreateFields?: string[];
  requiredUpdateFields?: string[];
  validateCreate?: (data: any) => boolean;
  validateUpdate?: (data: any) => boolean;
  schemas?: {
    create?: ZodSchemaLike;
    update?: ZodSchemaLike;
    delete?: ZodSchemaLike;
    getById?: ZodSchemaLike;
  };
  cacheConfig?: CacheConfig;
  metricsConfig?: MetricsConfig;
}

/**
 * CRUD events mapping
 */
interface CrudEvents {
  CREATE: string;
  UPDATE: string;
  DELETE: string;
  GET_ALL: string;
  GET_BY_ID: string;
}

/**
 * Factory for creating CRUD handlers with reduced complexity
 */
export class CrudHandlerFactory {
  /**
   * Create complete CRUD handler set for an entity
   */
  static createCrudHandlers<T>(
    ipcMain: IpcMain,
    service: CrudService<T>,
    config: CrudHandlerConfig
  ): string[] {
    const events = this.buildEventNames(config.eventPrefix);
    const registeredEvents: string[] = [];

    // Register each CRUD operation
    registeredEvents.push(this.createCreateHandler(ipcMain, service, config, events.CREATE));
    registeredEvents.push(this.createUpdateHandler(ipcMain, service, config, events.UPDATE));
    registeredEvents.push(this.createDeleteHandler(ipcMain, service, config, events.DELETE));
    registeredEvents.push(this.createGetByIdHandler(ipcMain, service, config, events.GET_BY_ID));
    registeredEvents.push(this.createGetAllHandler(ipcMain, service, config, events.GET_ALL));

    logger.info(
      `Registered ${config.entityName} CRUD handlers:`,
      registeredEvents
    );

    return registeredEvents;
  }

  /**
   * Build event names for CRUD operations
   */
  private static buildEventNames(eventPrefix: string): CrudEvents {
    return {
      CREATE: `${eventPrefix}:create`,
      UPDATE: `${eventPrefix}:update`,
      DELETE: `${eventPrefix}:delete`,
      GET_ALL: `${eventPrefix}:getAll`,
      GET_BY_ID: `${eventPrefix}:getById`,
    };
  }

  /**
   * Create CREATE handler
   */
  private static createCreateHandler<T>(
    ipcMain: IpcMain,
    service: CrudService<T>,
    config: CrudHandlerConfig,
    eventName: string
  ): string {
    ipcMain.handle(
      eventName,
      async (event: IpcMainInvokeEvent, data: Partial<T>) => {
        const startTime = Date.now();
        const context = {
          eventName,
          entityName: config.entityName,
          operation: 'Creation',
          args: [data],
          startTime,
        };

        return executeWithMetrics(
          context,
          config.metricsConfig || {},
          async () => {
            return executeWithCaching(
              {
                eventName,
                args: [data],
                config: config.cacheConfig || {},
              },
              async () => {
                // Validation
                const validation = validateCrudOperation(
                  { data },
                  {
                    requiredParams: ['data'],
                    schema: config.schemas?.create,
                  },
                  config.entityName,
                  'Creation'
                );

                if (!validation.isValid) {
                  return validation.error!;
                }

                // Field validation
                if (config.requiredCreateFields) {
                  const fieldValidation = validateCrudOperation(
                    data as any,
                    {
                      requiredParams: config.requiredCreateFields,
                      customValidator: config.validateCreate,
                    },
                    config.entityName,
                    'Creation'
                  );

                  if (!fieldValidation.isValid) {
                    return fieldValidation.error!;
                  }
                }

                // Execute service operation
                return executeCreateOperation(service, data, {
                  entityName: config.entityName,
                  operation: 'Creation',
                });
              }
            );
          }
        );
      }
    );

    return eventName;
  }

  /**
   * Create UPDATE handler
   */
  private static createUpdateHandler<T>(
    ipcMain: IpcMain,
    service: CrudService<T>,
    config: CrudHandlerConfig,
    eventName: string
  ): string {
    ipcMain.handle(
      eventName,
      async (event: IpcMainInvokeEvent, id: string, data: Partial<T>) => {
        const startTime = Date.now();
        const context = {
          eventName,
          entityName: config.entityName,
          operation: 'Update',
          args: [id, data],
          startTime,
        };

        return executeWithMetrics(
          context,
          config.metricsConfig || {},
          async () => {
            // Validation
            const validation = validateCrudOperation(
              { id, data },
              {
                requiredParams: ['id', 'data'],
                paramTypes: { id: 'string' },
                schema: config.schemas?.update,
              },
              config.entityName,
              'Update'
            );

            if (!validation.isValid) {
              return validation.error!;
            }

            // Field validation
            if (config.requiredUpdateFields) {
              const fieldValidation = validateCrudOperation(
                data as any,
                {
                  requiredParams: config.requiredUpdateFields,
                  customValidator: config.validateUpdate,
                },
                config.entityName,
                'Update'
              );

              if (!fieldValidation.isValid) {
                return fieldValidation.error!;
              }
            }

            // Execute service operation
            return executeUpdateOperation(service, id, data, {
              entityName: config.entityName,
              operation: 'Update',
            });
          }
        );
      }
    );

    return eventName;
  }

  /**
   * Create DELETE handler
   */
  private static createDeleteHandler<T>(
    ipcMain: IpcMain,
    service: CrudService<T>,
    config: CrudHandlerConfig,
    eventName: string
  ): string {
    ipcMain.handle(
      eventName,
      async (event: IpcMainInvokeEvent, id: string) => {
        const startTime = Date.now();
        const context = {
          eventName,
          entityName: config.entityName,
          operation: 'Deletion',
          args: [id],
          startTime,
        };

        return executeWithMetrics(
          context,
          config.metricsConfig || {},
          async () => {
            // Validation
            const validation = validateCrudOperation(
              { id },
              {
                requiredParams: ['id'],
                paramTypes: { id: 'string' },
                schema: config.schemas?.delete,
              },
              config.entityName,
              'Deletion'
            );

            if (!validation.isValid) {
              return validation.error!;
            }

            // Execute service operation
            return executeDeleteOperation(service, id, {
              entityName: config.entityName,
              operation: 'Deletion',
            });
          }
        );
      }
    );

    return eventName;
  }

  /**
   * Create GET_BY_ID handler
   */
  private static createGetByIdHandler<T>(
    ipcMain: IpcMain,
    service: CrudService<T>,
    config: CrudHandlerConfig,
    eventName: string
  ): string {
    ipcMain.handle(
      eventName,
      async (event: IpcMainInvokeEvent, id: string) => {
        const startTime = Date.now();
        const context = {
          eventName,
          entityName: config.entityName,
          operation: 'Get by ID',
          args: [id],
          startTime,
        };

        return executeWithMetrics(
          context,
          config.metricsConfig || {},
          async () => {
            return executeWithCaching(
              {
                eventName,
                args: [id],
                config: config.cacheConfig || {},
              },
              async () => {
                // Validation
                const validation = validateCrudOperation(
                  { id },
                  {
                    requiredParams: ['id'],
                    paramTypes: { id: 'string' },
                    schema: config.schemas?.getById,
                  },
                  config.entityName,
                  'Get by ID'
                );

                if (!validation.isValid) {
                  return validation.error!;
                }

                // Execute service operation
                return executeGetByIdOperation(service, id, {
                  entityName: config.entityName,
                  operation: 'Get by ID',
                });
              }
            );
          }
        );
      }
    );

    return eventName;
  }

  /**
   * Create GET_ALL handler
   */
  private static createGetAllHandler<T>(
    ipcMain: IpcMain,
    service: CrudService<T>,
    config: CrudHandlerConfig,
    eventName: string
  ): string {
    ipcMain.handle(
      eventName,
      async (event: IpcMainInvokeEvent, filters?: any) => {
        const startTime = Date.now();
        const context = {
          eventName,
          entityName: config.entityName,
          operation: 'Get All',
          args: [filters],
          startTime,
        };

        return executeWithMetrics(
          context,
          config.metricsConfig || {},
          async () => {
            return executeWithCaching(
              {
                eventName,
                args: [filters],
                config: config.cacheConfig || {},
              },
              async () => {
                // Execute service operation
                return executeGetAllOperation(service, filters, {
                  entityName: config.entityName,
                  operation: 'Get All',
                });
              }
            );
          }
        );
      }
    );

    return eventName;
  }
}