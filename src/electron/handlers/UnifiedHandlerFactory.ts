/**
 * Unified Handler Factory Pattern Implementation
 *
 * Merges HandlerFactory and EnhancedHandlerFactory into a single, comprehensive
 * factory system with both basic and advanced features:
 * - CRUD operations
 * - Custom handlers with middleware
 * - Caching and performance monitoring
 * - Bulk registration
 * - Rate limiting and validation
 */

import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode,
} from '../../utils/ipcErrorHandler';
import { withLimiter } from './middlewares/sharedMiddlewares';
import standardMiddlewares, {
  HandlerMiddleware,
  MiddlewareContext,
} from './middlewares/standardMiddlewares';
// Import utility modules for Phase 1 refactoring
import {
  validateCrudOperation,
  ValidationConfig,
  ZodSchemaLike,
} from './utils/ValidationUtils';
import {
  executeCreateOperation,
  executeUpdateOperation,
  executeDeleteOperation,
  executeGetByIdOperation,
  executeGetAllOperation,
  ServiceOperationContext,
} from './utils/ServiceUtils';
import { HandlerCacheManager, CacheConfig, executeWithCaching } from './utils/CacheUtils';
import { HandlerMetricsManager, MetricsConfig, executeWithMetrics } from './utils/MetricsUtils';

// Legacy mapping for validation errors expected by older tests
// (moved to ValidationUtils.ts)

// type _EntitySchemaRegistry = {
//   create?: ZodSchemaLike;
//   update?: ZodSchemaLike;
//   delete?: ZodSchemaLike;
//   getById?: ZodSchemaLike;
// };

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
 * Middleware function type
 */
export type { HandlerMiddleware };

/**
 * Context passed to middleware
 */
export type { MiddlewareContext };

/**
 * Configuration for custom handlers
 */
export interface CustomHandlerConfig {
  eventName: string;
  handler: (...args: any[]) => Promise<any>;
  requiredParams?: string[];
  validateParams?: (_args: any[]) => boolean;
  description?: string;
}

/**
 * Enhanced entity configuration with all features
 */
export interface EntityConfig {
  entityName: string;
  eventPrefix: string;
  requiredCreateFields?: string[];
  requiredUpdateFields?: string[];
  validateCreate?: (_data: any) => boolean;
  validateUpdate?: (_data: any) => boolean;
  // Enhanced features
  service?: CrudService<any>;
  customHandlers?: CustomHandlerConfig[];
  middleware?: HandlerMiddleware[];
  enableMetrics?: boolean;
  enableCaching?: boolean;
  cacheTTL?: number;
  // Optional zod (or zod-like) schemas for strict payload validation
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
 * Unified handler factory with all features from both original factories
 */
export class UnifiedHandlerFactory {
  // Static cache and metrics are now managed by utility classes
  // private static performanceMetrics = new Map<string, any>(); // Moved to MetricsUtils
  // private static handlerCache = new Map<string, any>(); // Moved to CacheUtils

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
      GET_ALL: `${config.eventPrefix}:getAll`,
      GET_BY_ID: `${config.eventPrefix}:getById`,
    };

    const registeredEvents: string[] = [];

    // CREATE handler - Use createCustomHandler for middleware and caching support
    const createEvent = this.createCustomHandler(
      ipcMain,
      events.CREATE,
      async (data: Partial<T>) => {
        // Validate input data
        const validationConfig: ValidationConfig = {
          requiredParams: config.requiredCreateFields,
          customValidator: config.validateCreate,
          schema: config.schemas?.create,
        };

        const validation = validateCrudOperation(
          { data },
          { requiredParams: ['data'] },
          config.entityName,
          'Creation'
        );
        if (!validation.isValid && validation.error) {
          return validation.error;
        }

        const dataValidation = validateCrudOperation(
          data,
          validationConfig,
          config.entityName,
          'Creation'
        );
        if (!dataValidation.isValid && dataValidation.error) {
          return dataValidation.error;
        }

        // Execute create operation using ServiceUtils
        const context: ServiceOperationContext = {
          entityName: config.entityName,
          operation: 'Creation',
          data,
        };

        return executeCreateOperation(service, data, context);
      },
      {
        context: `${config.entityName} CRUD Handler`,
        operation: 'Create',
        requiredParams: ['data'],
        middleware: config.middleware,
        enableCaching: false, // Create operations should not be cached
        enableMetrics: config.enableMetrics,
      }
    );
    registeredEvents.push(createEvent);

    // UPDATE handler - Use createCustomHandler for middleware and caching support
    const updateEvent = this.createCustomHandler(
      ipcMain,
      events.UPDATE,
      async (id: string, data: Partial<T>) => {
        // Validate parameters
        const paramValidation = validateCrudOperation(
          { id, data },
          { 
            requiredParams: ['id', 'data'],
            paramTypes: { id: 'string' },
            schema: config.schemas?.update,
          },
          config.entityName,
          'Update'
        );
        if (!paramValidation.isValid && paramValidation.error) {
          return paramValidation.error;
        }

        // Validate update data
        const dataValidation = validateCrudOperation(
          data,
          {
            requiredParams: config.requiredUpdateFields,
            customValidator: config.validateUpdate,
          },
          config.entityName,
          'Update'
        );
        if (!dataValidation.isValid && dataValidation.error) {
          return dataValidation.error;
        }

        // Execute update operation using ServiceUtils
        const context: ServiceOperationContext = {
          entityName: config.entityName,
          operation: 'Update',
          id,
          data,
        };

        return executeUpdateOperation(service, id, data, context);
      },
      {
        context: `${config.entityName} CRUD Handler`,
        operation: 'Update',
        requiredParams: ['id', 'data'],
        middleware: config.middleware,
        enableCaching: false, // Update operations should invalidate cache, not use it
        enableMetrics: config.enableMetrics,
      }
    );
    registeredEvents.push(updateEvent);

    // DELETE handler - Use createCustomHandler for middleware and caching support
    const deleteEvent = this.createCustomHandler(
      ipcMain,
      events.DELETE,
      async (id: string) => {
        // Validate parameters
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
        if (!validation.isValid && validation.error) {
          return validation.error;
        }

        // Execute delete operation using ServiceUtils
        const context: ServiceOperationContext = {
          entityName: config.entityName,
          operation: 'Deletion',
          id,
        };

        return executeDeleteOperation(service, id, context);
      },
      {
        context: `${config.entityName} CRUD Handler`,
        operation: 'Delete',
        requiredParams: ['id'],
        middleware: config.middleware,
        enableCaching: false, // Delete operations should not be cached
        enableMetrics: config.enableMetrics,
      }
    );
    registeredEvents.push(deleteEvent);

    // GET_BY_ID handler - Use createCustomHandler for middleware and caching support
    const getByIdEvent = this.createCustomHandler(
      ipcMain,
      events.GET_BY_ID,
      async (id: string) => {
        // Validate parameters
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
        if (!validation.isValid && validation.error) {
          return validation.error;
        }

        // Execute getById operation using ServiceUtils
        const context: ServiceOperationContext = {
          entityName: config.entityName,
          operation: 'Get by ID',
          id,
        };

        return executeGetByIdOperation(service, id, context);
      },
      {
        context: `${config.entityName} CRUD Handler`,
        operation: 'GetById',
        requiredParams: ['id'],
        middleware: config.middleware,
        enableCaching: config.enableCaching, // Read operations can be cached
        cacheTTL: config.cacheTTL,
        enableMetrics: config.enableMetrics,
      }
    );
    registeredEvents.push(getByIdEvent);

    // GET_ALL handler - Use createCustomHandler for middleware and caching support
    const getAllEvent = this.createCustomHandler(
      ipcMain,
      events.GET_ALL,
      async (filters?: any) => {
        // Execute getAll operation using ServiceUtils
        const context: ServiceOperationContext = {
          entityName: config.entityName,
          operation: 'Get All',
          data: filters,
        };

        return executeGetAllOperation(service, filters, context);
      },
      {
        context: `${config.entityName} CRUD Handler`,
        operation: 'GetAll',
        requiredParams: [],
        middleware: config.middleware,
        enableCaching: config.enableCaching, // Read operations can be cached
        cacheTTL: config.cacheTTL,
        enableMetrics: config.enableMetrics,
      }
    );
    registeredEvents.push(getAllEvent);

    logger.info(
      `Registered ${config.entityName} CRUD handlers:`,
      registeredEvents
    );
    return registeredEvents;
  }

  /**
   * Create a single custom handler with standardized error handling and optional middleware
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
      // Optional zod-like schema for this custom handler
      schema?: ZodSchemaLike | ZodSchemaLike[];
    }
  ): string {
    ipcMain.handle(
      eventName,
      async (event: IpcMainInvokeEvent, ...args: TParams) => {
        const startTime = Date.now();

        // Setup cache and metrics configurations
        const cacheConfig: CacheConfig = {
          enableCaching: options.enableCaching,
          cacheTTL: options.cacheTTL,
        };

        const metricsConfig: MetricsConfig = {
          enableMetrics: options.enableMetrics,
        };

        // Setup contexts
        const cacheContext = { eventName, args, config: cacheConfig };
        const metricsContext = {
          eventName,
          entityName: options.context,
          operation: options.operation,
          args,
          startTime,
        };

        try {
          logger.debug(`Executing handler: ${eventName}`, {
            context: options.context,
            operation: options.operation,
            argsCount: args.length,
          });

          // Execute with caching support
          return await executeWithCaching(cacheContext, async () => {
            // Validate handler arguments using ValidationUtils
            const validation = this.validateCustomHandlerArguments(args, options);
            if (validation) return validation;

            // Execute handler with middleware and metrics
            return await executeWithMetrics(
              metricsContext,
              metricsConfig,
              async () => {
                const result = await this.executeHandlerWithMiddleware(
                  args,
                  handler,
                  options,
                  metricsContext
                );

                return this.formatHandlerResult(result);
              }
            );
          });
        } catch (error) {
          return this.handleCustomHandlerError(error, options, metricsContext, metricsConfig);
        }
      }
    );

    logger.info(`Registered custom handler: ${eventName}`);
    return eventName;
  }

  /**
   * Validate custom handler arguments using ValidationUtils
   */
  private static validateCustomHandlerArguments<TParams extends any[]>(
    args: TParams,
    options: {
      requiredParams?: string[];
      validateParams?: (args: TParams) => boolean;
      schema?: ZodSchemaLike | ZodSchemaLike[];
      context: string;
    }
  ): ServiceResult<any> | null {
    // Import validation utilities at runtime to avoid circular dependencies
    try {
      const ValidationUtils = require('./utils/ValidationUtils');
      
      // Validate required parameters
      if (options.requiredParams || options.validateParams) {
        const paramValidation = ValidationUtils.validateCustomHandlerArgs(
          args as any[],
          options.requiredParams,
          options.validateParams as ((args: any[]) => boolean) | undefined
        );
        if (!paramValidation.isValid && paramValidation.error) {
          return paramValidation.error;
        }
      }

      // Schema validation
      if (options.schema) {
        const schemas = Array.isArray(options.schema) ? options.schema : [options.schema];
        const schemaValidation = ValidationUtils.validateMultipleSchemas(args as any[], schemas, options.context);
        if (!schemaValidation.isValid && schemaValidation.error) {
          return schemaValidation.error;
        }
      }

      return null;
    } catch (error) {
      logger.warn('Failed to load ValidationUtils, skipping advanced validation:', { 
        error: error instanceof Error ? error.message : String(error) 
      });
      return null;
    }
  }

  /**
   * Execute handler with middleware support
   */
  private static async executeHandlerWithMiddleware<TParams extends any[], TResult>(
    args: TParams,
    handler: (...args: TParams) => Promise<TResult>,
    options: { middleware?: HandlerMiddleware[] },
    metricsContext: { eventName: string; entityName: string; operation: string; args: any[]; startTime: number }
  ): Promise<TResult> {
    if (options.middleware && options.middleware.length > 0) {
      const middlewareContext: MiddlewareContext = {
        eventName: metricsContext.eventName,
        entityName: metricsContext.entityName,
        operation: metricsContext.operation,
        args: metricsContext.args,
        startTime: metricsContext.startTime,
      };

      return await this.executeWithMiddleware(
        middlewareContext,
        options.middleware,
        () => handler(...args)
      );
    }

    return await handler(...args);
  }

  /**
   * Format handler result as ServiceResult
   */
  private static formatHandlerResult(result: any): ServiceResult<any> {
    // Return result as-is if it's already a ServiceResult
    if (
      result &&
      typeof result === 'object' &&
      result !== null &&
      'success' in result &&
      typeof (result as any).success === 'boolean'
    ) {
      return result as ServiceResult<any>;
    }

    // Wrap raw result in ServiceResult
    return createSuccessResult(result);
  }

  /**
   * Handle custom handler errors
   */
  private static handleCustomHandlerError(
    error: unknown,
    options: { context: string; operation: string },
    metricsContext: { eventName: string; entityName: string; operation: string; args: any[]; startTime: number },
    metricsConfig: MetricsConfig
  ): ServiceResult<any> {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    logger.error(`Handler error in ${metricsContext.eventName}:`, {
      context: options.context,
      operation: options.operation,
      error: errorMessage,
      stack: error instanceof Error ? error.stack : undefined,
    });

    // Record error metrics if enabled
    HandlerMetricsManager.recordMetrics(
      metricsContext,
      { success: false, error: errorMessage },
      metricsConfig
    );

    return createErrorResult(
      errorMessage,
      IpcErrorCode.INTERNAL_ERROR,
      options.context
    );
  }

  /**
   * Register multiple entity handlers in bulk with enhanced features
   */
  static registerBulkHandlers(
    ipcMain: IpcMain,
    services: Services,
    configs: Record<string, EntityConfig>
  ): HandlerRegistrationResult[] {
    const results: HandlerRegistrationResult[] = [];
    const startTime = Date.now();

    for (const [entityName, config] of Object.entries(configs)) {
      try {
        const result = this.registerEntityHandlers(ipcMain, {
          ...config,
          entityName: config.entityName || entityName,
        });
        results.push(result);
      } catch (error) {
        logger.error(`Failed to register handlers for ${entityName}:`, {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const totalTime = Date.now() - startTime;
    logger.info(`Bulk handler registration completed in ${totalTime}ms`, {
      totalEntities: results.length,
      totalHandlers: results.reduce(
        (sum, r) => sum + r.registeredEvents.length,
        0
      ),
    });

    return results;
  }

  /**
   * Register all handlers for a single entity with enhanced features
   */
  static registerEntityHandlers(
    ipcMain: IpcMain,
    config: EntityConfig
  ): HandlerRegistrationResult {
    const startTime = Date.now();
    const registeredEvents: string[] = [];
    const crudEvents: string[] = [];
    const customEvents: string[] = [];

    // Register CRUD handlers if service is provided
    if (config.service) {
      const crud = this.createCrudHandlers(ipcMain, config.service, config);
      crudEvents.push(...crud);
      registeredEvents.push(...crud);
    }

    // Register custom handlers
    if (config.customHandlers) {
      for (const customConfig of config.customHandlers) {
        const eventName = this.createCustomHandler(
          ipcMain,
          customConfig.eventName,
          customConfig.handler,
          {
            context: `${config.entityName} Handler`,
            operation: customConfig.description || customConfig.eventName,
            requiredParams: customConfig.requiredParams,
            validateParams: customConfig.validateParams,
            middleware: config.middleware,
            enableCaching: config.enableCaching,
            cacheTTL: config.cacheTTL,
            enableMetrics: config.enableMetrics,
          }
        );
        customEvents.push(eventName);
        registeredEvents.push(eventName);
      }
    }

    const registrationTime = Date.now() - startTime;

    const result: HandlerRegistrationResult = {
      entityName: config.entityName,
      registeredEvents,
      crudEvents,
      customEvents,
      metrics: config.enableMetrics
        ? {
            registrationTime,
            totalHandlers: registeredEvents.length,
          }
        : undefined,
    };

    logger.info(
      `Handler registration completed for ${config.entityName}`,
      result
    );
    return result;
  }

  /**
   * Create a set of tag management handlers for an entity
   */
  static createTagHandlers(
    ipcMain: IpcMain,
    service: any,
    config: EntityConfig
  ): string[] {
    const events = {
      ADD_TAG: `${config.eventPrefix}:addTag`,
      REMOVE_TAG: `${config.eventPrefix}:removeTag`,
      GET_TAGS: `${config.eventPrefix}:getTags`,
      UPDATE_TAGS: `${config.eventPrefix}:updateTags`,
    };

    const registeredEvents: string[] = [];

    // ADD_TAG handler
    if (typeof service.addTag === 'function') {
      const addTagEvent = this.createCustomHandler(
        ipcMain,
        events.ADD_TAG,
        (id: string, tag: string) => service.addTag(id, tag),
        {
          context: `${config.entityName} Tag Handler`,
          operation: `Add Tag to ${config.entityName}`,
          requiredParams: ['id', 'tag'],
          middleware: config.middleware,
        }
      );
      registeredEvents.push(addTagEvent);
    }

    // REMOVE_TAG handler
    if (typeof service.removeTag === 'function') {
      const removeTagEvent = this.createCustomHandler(
        ipcMain,
        events.REMOVE_TAG,
        (id: string, tag: string) => service.removeTag(id, tag),
        {
          context: `${config.entityName} Tag Handler`,
          operation: `Remove Tag from ${config.entityName}`,
          requiredParams: ['id', 'tag'],
          middleware: config.middleware,
        }
      );
      registeredEvents.push(removeTagEvent);
    }

    // GET_TAGS handler
    if (
      typeof service.getTags === 'function' ||
      typeof service.getContactTags === 'function'
    ) {
      const getTagsMethod = service.getTags || service.getContactTags;
      const getTagsEvent = this.createCustomHandler(
        ipcMain,
        events.GET_TAGS,
        (id: string) => getTagsMethod.call(service, id),
        {
          context: `${config.entityName} Tag Handler`,
          operation: `Get ${config.entityName} Tags`,
          requiredParams: ['id'],
          middleware: config.middleware,
        }
      );
      registeredEvents.push(getTagsEvent);
    }

    // UPDATE_TAGS handler
    if (typeof service.updateTags === 'function') {
      const updateTagsEvent = this.createCustomHandler(
        ipcMain,
        events.UPDATE_TAGS,
        (id: string, tags: string[]) => service.updateTags(id, tags),
        {
          context: `${config.entityName} Tag Handler`,
          operation: `Update ${config.entityName} Tags`,
          requiredParams: ['id', 'tags'],
          middleware: config.middleware,
        }
      );
      registeredEvents.push(updateTagsEvent);
    }

    if (registeredEvents.length > 0) {
      logger.info(
        `Registered ${config.entityName} tag handlers:`,
        registeredEvents
      );
    }

    return registeredEvents;
  }

  /**
   * Create search handlers for an entity
   */
  static createSearchHandler(
    ipcMain: IpcMain,
    service: any,
    config: EntityConfig
  ): string[] {
    const events = {
      SEARCH: `${config.eventPrefix}:search`,
    };

    const registeredEvents: string[] = [];

    if (typeof service.search === 'function') {
      const searchEvent = this.createCustomHandler(
        ipcMain,
        events.SEARCH,
        (query: string, filters?: any) =>
          withLimiter('search_operations', (q: string, f?: any) =>
            service.search(q, f)
          )(query, filters),
        {
          context: `${config.entityName} Search Handler`,
          operation: `Search ${config.entityName}s`,
          requiredParams: ['query'],
          middleware: config.middleware,
        }
      );
      registeredEvents.push(searchEvent);
    }

    if (registeredEvents.length > 0) {
      logger.info(
        `Registered ${config.entityName} search handlers:`,
        registeredEvents
      );
    }

    return registeredEvents;
  }

  /**
   * Execute handler with middleware chain
   */
  private static async executeWithMiddleware(
    context: MiddlewareContext,
    middleware: HandlerMiddleware[],
    handler: () => Promise<any>
  ): Promise<any> {
    let index = 0;

    const next = async (): Promise<any> => {
      if (index >= middleware.length) {
        return handler();
      }

      const currentMiddleware = middleware[index++];
      return currentMiddleware(context, next);
    };

    return next();
  }

  /**
   * Generate cache key for handler results (delegated to CacheUtils)
   */
  private static getCacheKey(eventName: string, args: any[]): string {
    return HandlerCacheManager.getCacheKey(eventName, args);
  }

  /**
   * Record performance metrics (delegated to MetricsUtils)
   */
  private static recordMetrics(context: MiddlewareContext, result: any): void {
    HandlerMetricsManager.recordMetrics(context, result, { enableMetrics: true });
  }

  /**
   * Get performance metrics for all handlers (delegated to MetricsUtils)
   */
  static getPerformanceMetrics(): Record<string, any> {
    return HandlerMetricsManager.getPerformanceMetrics();
  }

  /**
   * Clear handler cache (delegated to CacheUtils)
   */
  static clearCache(pattern?: string): void {
    HandlerCacheManager.clearCache(pattern);
  }

  /**
   * Create contact-specific handlers (compatibility method)
   */
  static createContactSpecificHandlers(
    ipcMain: IpcMain,
    service: any,
    eventPrefix: string
  ): string[] {
    const registeredEvents: string[] = [];

    // Contact method handlers
    if (typeof service.addContactMethod === 'function') {
      const addMethodEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:addContactMethod`,
        (contactId: string, method: any) =>
          service.addContactMethod(contactId, method),
        {
          context: 'Contact Method Handler',
          operation: 'Add Contact Method',
          requiredParams: ['contactId', 'method'],
        }
      );
      registeredEvents.push(addMethodEvent);
    }

    if (typeof service.getContactMethods === 'function') {
      const getMethodsEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:getContactMethods`,
        (contactId: string, methodType?: string) =>
          service.getContactMethods(contactId, methodType),
        {
          context: 'Contact Method Handler',
          operation: 'Get Contact Methods',
          requiredParams: ['contactId'],
        }
      );
      registeredEvents.push(getMethodsEvent);
    }

    if (typeof service.updateContactMethod === 'function') {
      const updateMethodEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:updateContactMethod`,
        (methodId: string, updates: any) =>
          service.updateContactMethod(methodId, updates),
        {
          context: 'Contact Method Handler',
          operation: 'Update Contact Method',
          requiredParams: ['methodId', 'updates'],
        }
      );
      registeredEvents.push(updateMethodEvent);
    }

    if (typeof service.removeContactMethod === 'function') {
      const removeMethodEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:removeContactMethod`,
        (methodId: string) => service.removeContactMethod(methodId),
        {
          context: 'Contact Method Handler',
          operation: 'Remove Contact Method',
          requiredParams: ['methodId'],
        }
      );
      registeredEvents.push(removeMethodEvent);
    }

    // Address handlers
    if (typeof service.addContactAddress === 'function') {
      const addAddressEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:addContactAddress`,
        (contactId: string, addressData: any) =>
          service.addContactAddress(contactId, addressData),
        {
          context: 'Contact Address Handler',
          operation: 'Add Contact Address',
          requiredParams: ['contactId', 'addressData'],
        }
      );
      registeredEvents.push(addAddressEvent);
    }

    // Last contacted handler
    if (typeof service.updateLastContacted === 'function') {
      const updateLastContactedEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:updateLastContacted`,
        (id: string, date?: string) => service.updateLastContacted(id, date),
        {
          context: 'Contact Handler',
          operation: 'Update Last Contacted',
          requiredParams: ['id'],
        }
      );
      registeredEvents.push(updateLastContactedEvent);
    }

    if (registeredEvents.length > 0) {
      logger.info('Registered contact-specific handlers:', registeredEvents);
    }

    return registeredEvents;
  }

  /**
   * Standard middleware functions
   */
  static middleware = standardMiddlewares;
}

/**
 * Contact-specific handler factory
 */
// Export with backward compatibility aliases
export const HandlerFactory = UnifiedHandlerFactory;
export const EnhancedHandlerFactory = UnifiedHandlerFactory;

export default UnifiedHandlerFactory;
