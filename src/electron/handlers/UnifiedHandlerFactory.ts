/**
 * Unified Handler Factory Pattern Implementation (Refactored)
 *
 * Core factory for IPC handler registration with extracted utilities
 * to meet ESLint max-lines requirement
 */

import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import { createErrorResult, IpcErrorCode } from '../../utils/ipcErrorHandler';
import standardMiddlewares, {
  HandlerMiddleware,
  MiddlewareContext,
} from './middlewares/standardMiddlewares';

// Import extracted utility modules
import { ZodSchemaLike } from './utils/ValidationUtils';
import { HandlerCacheManager, CacheConfig } from './utils/CacheUtils';
import { HandlerMetricsManager, MetricsConfig } from './utils/MetricsUtils';

// Import extracted handler utilities
import {
  validateCustomHandlerArguments,
  executeHandlerWithMiddleware,
  formatHandlerResult,
  handleCustomHandlerError,
  executeWithMiddleware,
  getCacheKey,
  recordMetrics,
} from './UnifiedHandlerFactory.utils';

// Import entity-specific handlers
import {
  createTagHandlers,
  createSearchHandler,
  createContactSpecificHandlers,
} from './UnifiedHandlerFactory.entities';

// Import CRUD handler registrations
import {
  registerCreate,
  registerUpdate,
  registerDelete,
  registerGetById,
  registerGetAll,
} from './UnifiedHandlerFactory.crud';

// Import Cache and Metrics utilities
import { CacheUtils } from '../../utils/CacheUtils';
import { MetricsUtils } from '../../utils/MetricsUtils';

type CustomSchemaRegistry = Record<string, ZodSchemaLike | ZodSchemaLike[]>;

/**
 * Standard CRUD operations interface
 */
export interface CrudService<T> {
  create(data: Partial<T>): Promise<ServiceResult<T>>;
  update(id: string, data: Partial<T>): Promise<ServiceResult<T>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  getById(id: string): Promise<ServiceResult<T | null>>;
  getAll(filters?: any): Promise<ServiceResult<T[]>>;
}

/**
 * Configuration for custom handlers
 */
export interface CustomHandlerConfig {
  eventName: string;
  handler: (...args: any[]) => Promise<any>;
  requiredParams?: string[];
  validateParams?: (args: any[]) => boolean;
  description?: string;
}

/**
 * Enhanced entity configuration
 */
export interface EntityConfig {
  entityName: string;
  eventPrefix: string;
  requiredCreateFields?: string[];
  requiredUpdateFields?: string[];
  validateCreate?: (data: any) => boolean;
  validateUpdate?: (data: any) => boolean;
  service?: CrudService<any>;
  customHandlers?: CustomHandlerConfig[];
  middleware?: HandlerMiddleware[];
  enableMetrics?: boolean;
  enableCaching?: boolean;
  cacheTTL?: number;
  schemas?: {
    create?: ZodSchemaLike;
    update?: ZodSchemaLike;
    delete?: ZodSchemaLike;
    getById?: ZodSchemaLike;
    custom?: CustomSchemaRegistry;
  };
}

/**
 * Handler registration result
 */
export interface HandlerRegistrationResult {
  entityName: string;
  registeredEvents: string[];
  crudEvents: string[];
  customEvents: string[];
  metrics?: {
    registrationTime: number;
    totalHandlers: number;
  };
}

/**
 * Unified handler factory with reduced complexity
 */
export class UnifiedHandlerFactory {
  /**
   * Create complete CRUD handler set for an entity
   */
  static createCrudHandlers<T>(
    ipcMain: IpcMain,
    service: CrudService<T>,
    config: EntityConfig
  ): string[] {
    const events = {
      CREATE: `${config.eventPrefix}:create`,
      UPDATE: `${config.eventPrefix}:update`,
      DELETE: `${config.eventPrefix}:delete`,
      GET_BY_ID: `${config.eventPrefix}:getById`,
      GET_ALL: `${config.eventPrefix}:getAll`,
    };

    const registeredEvents: string[] = [];

    // CREATE handler
    const createEvent = this.registerCreateHandler(ipcMain, service, config, events.CREATE);
    registeredEvents.push(createEvent);

    // UPDATE handler
    const updateEvent = this.registerUpdateHandler(ipcMain, service, config, events.UPDATE);
    registeredEvents.push(updateEvent);

    // DELETE handler
    const deleteEvent = this.registerDeleteHandler(ipcMain, service, config, events.DELETE);
    registeredEvents.push(deleteEvent);

    // GET_BY_ID handler
    const getByIdEvent = this.registerGetByIdHandler(ipcMain, service, config, events.GET_BY_ID);
    registeredEvents.push(getByIdEvent);

    // GET_ALL handler
    const getAllEvent = this.registerGetAllHandler(ipcMain, service, config, events.GET_ALL);
    registeredEvents.push(getAllEvent);

    logger.info(`Registered CRUD handlers for ${config.entityName}`, { registeredEvents });
    return registeredEvents;
  }

  /**
   * Register CRUD handlers - delegated to reduce file size
   */
  private static registerCreateHandler = registerCreate;
  private static registerUpdateHandler = registerUpdate;
  private static registerDeleteHandler = registerDelete;
  private static registerGetByIdHandler = registerGetById;
  private static registerGetAllHandler = registerGetAll;

  /**
   * Create a single custom handler with standardized error handling
   */
  static createCustomHandler<TParams extends any[], TResult>(
    ipcMain: IpcMain,
    eventName: string,
    handler: (...args: TParams) => Promise<TResult>,
    options: {
      context: string;
      operation: string;
      validateParams?: (args: TParams) => boolean;
      requiredParams?: string[];
      middleware?: HandlerMiddleware[];
      enableCaching?: boolean;
      cacheTTL?: number;
      enableMetrics?: boolean;
      schema?: ZodSchemaLike | ZodSchemaLike[];
    }
  ): string {
    ipcMain.handle(
      eventName,
      async (_event: IpcMainInvokeEvent, ...args: TParams) => {
        const startTime = Date.now();

        const cacheConfig: CacheConfig = {
          enableCaching: options.enableCaching,
          cacheTTL: options.cacheTTL,
        };

        const metricsConfig: MetricsConfig = {
          enableMetrics: options.enableMetrics,
        };

        // Check cache if enabled
        if (cacheConfig.enableCaching) {
          const cacheContext = {
            eventName,
            args,
            config: cacheConfig
          };
          const cachedResult = HandlerCacheManager.getCachedResult(cacheContext);
          if (cachedResult) {
            return cachedResult;
          }
        }

        try {
          // Validate arguments
          const validationError = await validateCustomHandlerArguments(args, options);
          if (validationError) {
            return validationError;
          }

          // Setup middleware context
          const middlewareContext: MiddlewareContext = {
            eventName,
            entityName: options.context,
            operation: options.operation,
            args,
            startTime,
            ...cacheConfig,
            ...metricsConfig,
          };

          // Execute with middleware
          const result = await executeHandlerWithMiddleware(
            handler,
            args,
            middlewareContext,
            options.middleware
          );

          // Format and cache result
          const formattedResult = formatHandlerResult(result);

          if (cacheConfig.enableCaching && formattedResult.success) {
            const cacheContext = {
              eventName,
              args,
              config: cacheConfig
            };
            HandlerCacheManager.setCachedResult(cacheContext, formattedResult);
          }

          if (metricsConfig.enableMetrics) {
            recordMetrics(middlewareContext, formattedResult);
          }

          return formattedResult;
        } catch (error) {
          return handleCustomHandlerError(
            error,
            options.context,
            options.operation,
            options.enableMetrics
          );
        }
      }
    );

    return eventName;
  }

  /**
   * Register entity handlers with full configuration
   */
  static registerEntityHandlers(
    ipcMain: IpcMain,
    config: EntityConfig
  ): HandlerRegistrationResult {
    const startTime = Date.now();
    const crudEvents: string[] = [];
    const customEvents: string[] = [];

    // Register CRUD handlers if service is provided
    if (config.service) {
      const crud = this.createCrudHandlers(ipcMain, config.service, config);
      crudEvents.push(...crud);
    }

    // Register custom handlers
    if (config.customHandlers && config.customHandlers.length > 0) {
      for (const customHandler of config.customHandlers) {
        const eventName = this.createCustomHandler(
          ipcMain,
          customHandler.eventName,
          customHandler.handler,
          {
            context: config.entityName,
            operation: customHandler.description || 'Custom Operation',
            validateParams: customHandler.validateParams,
            requiredParams: customHandler.requiredParams,
            middleware: config.middleware,
            enableCaching: config.enableCaching,
            cacheTTL: config.cacheTTL,
            enableMetrics: config.enableMetrics,
          }
        );
        customEvents.push(eventName);
      }
    }

    const registrationTime = Date.now() - startTime;

    return {
      entityName: config.entityName,
      registeredEvents: [...crudEvents, ...customEvents],
      crudEvents,
      customEvents,
      metrics: {
        registrationTime,
        totalHandlers: crudEvents.length + customEvents.length,
      },
    };
  }

  // Export entity-specific handler creators with backward compatibility
  static createTagHandlers = (
    ipcMain: IpcMain,
    service: any,
    configOrEntityName: EntityConfig | string,
    eventPrefix?: string
  ): string[] => {
    if (typeof configOrEntityName === 'string') {
      // Old API: (ipcMain, service, entityName, eventPrefix)
      return createTagHandlers(ipcMain, service, configOrEntityName, eventPrefix!);
    } else {
      // New API: (ipcMain, service, config)
      const config = configOrEntityName as EntityConfig;
      return createTagHandlers(ipcMain, service, config.entityName, config.eventPrefix);
    }
  };

  static createSearchHandler = (
    ipcMain: IpcMain,
    service: any,
    configOrEntityName: EntityConfig | string,
    eventPrefix?: string
  ): string[] => {
    let eventName: string;
    if (typeof configOrEntityName === 'string') {
      // Old API: (ipcMain, service, entityName, eventPrefix)
      eventName = createSearchHandler(ipcMain, service, configOrEntityName, eventPrefix!);
    } else {
      // New API: (ipcMain, service, config)
      const config = configOrEntityName as EntityConfig;
      eventName = createSearchHandler(ipcMain, service, config.entityName, config.eventPrefix);
    }

    // Return array to match test expectations
    return eventName ? [eventName] : [];
  };

  static createContactSpecificHandlers = (
    ipcMain: IpcMain,
    service: any,
    eventPrefixOrConfig?: string | EntityConfig
  ): string[] => {
    // This function only needs ipcMain and service, eventPrefix is optional
    return createContactSpecificHandlers(ipcMain, service);
  };

  // Export utility functions
  static getPerformanceMetrics = HandlerMetricsManager.getPerformanceMetrics;
  static clearCache = HandlerCacheManager.clearCache;

  // Export middleware
  static middleware = standardMiddlewares;
}

// Default export
export default UnifiedHandlerFactory;