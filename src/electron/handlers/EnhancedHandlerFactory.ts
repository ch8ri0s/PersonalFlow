/**
 * Enhanced Handler Factory Pattern Implementation
 * 
 * Provides advanced features for handler registration:
 * - Dynamic handler discovery and registration
 * - Bulk registration with configuration
 * - Middleware support
 * - Performance monitoring
 * - Automatic validation
 */

import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { ServiceResult } from '../../types/services';
import { HandlerFactory, EntityConfig, CrudService } from './HandlerFactory';

/**
 * Enhanced entity configuration with additional options
 */
export interface EnhancedEntityConfig extends EntityConfig {
  service?: CrudService<any>;
  customHandlers?: CustomHandlerConfig[];
  middleware?: HandlerMiddleware[];
  enableMetrics?: boolean;
  enableCaching?: boolean;
  cacheTTL?: number;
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
 * Middleware function type
 */
export type HandlerMiddleware = (
  context: MiddlewareContext,
  next: () => Promise<any>
) => Promise<any>;

/**
 * Context passed to middleware
 */
export interface MiddlewareContext {
  eventName: string;
  entityName: string;
  operation: string;
  args: any[];
  startTime: number;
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
 * Enhanced handler factory with advanced features
 */
export class EnhancedHandlerFactory extends HandlerFactory {
  private static performanceMetrics = new Map<string, any>();
  private static handlerCache = new Map<string, any>();

  /**
   * Register multiple entity handlers in bulk
   */
  static registerBulkHandlers(
    ipcMain: IpcMain,
    services: Services,
    configs: Record<string, EnhancedEntityConfig>
  ): HandlerRegistrationResult[] {
    const results: HandlerRegistrationResult[] = [];
    const startTime = Date.now();

    for (const [entityName, config] of Object.entries(configs)) {
      try {
        const result = this.registerEntityHandlers(
          ipcMain,
          {
            ...config,
            entityName: config.entityName || entityName
          }
        );
        results.push(result);
      } catch (error) {
        logger.error(`Failed to register handlers for ${entityName}:`, { 
          error: error instanceof Error ? error.message : String(error) 
        });
      }
    }

    const totalTime = Date.now() - startTime;
    logger.info(`Bulk handler registration completed in ${totalTime}ms`, {
      totalEntities: results.length,
      totalHandlers: results.reduce((sum, r) => sum + r.registeredEvents.length, 0)
    });

    return results;
  }

  /**
   * Register all handlers for a single entity with enhanced features
   */
  static registerEntityHandlers(
    ipcMain: IpcMain,
    config: EnhancedEntityConfig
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
        const eventName = this.registerEnhancedCustomHandler(
          ipcMain,
          customConfig,
          config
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
      metrics: config.enableMetrics ? {
        registrationTime,
        totalHandlers: registeredEvents.length
      } : undefined
    };

    logger.info(`Enhanced handler registration completed for ${config.entityName}`, result);

    return result;
  }

  /**
   * Register a custom handler with middleware and monitoring support
   */
  private static registerEnhancedCustomHandler(
    ipcMain: IpcMain,
    customConfig: CustomHandlerConfig,
    entityConfig: EnhancedEntityConfig
  ): string {
    const enhancedHandler = async (...args: any[]) => {
      const context: MiddlewareContext = {
        eventName: customConfig.eventName,
        entityName: entityConfig.entityName,
        operation: customConfig.description || customConfig.eventName,
        args,
        startTime: Date.now()
      };

      // Check cache if enabled
      if (entityConfig.enableCaching) {
        const cacheKey = this.getCacheKey(customConfig.eventName, args);
        const cached = this.handlerCache.get(cacheKey);
        
        if (cached && cached.expiry > Date.now()) {
          logger.debug(`Cache hit for ${customConfig.eventName}`);
          return cached.data;
        }
      }

      // Execute with middleware
      let result: any;
      if (entityConfig.middleware && entityConfig.middleware.length > 0) {
        result = await this.executeWithMiddleware(
          context,
          entityConfig.middleware,
          () => customConfig.handler(...args)
        );
      } else {
        result = await customConfig.handler(...args);
      }

      // Cache result if enabled
      if (entityConfig.enableCaching) {
        const cacheKey = this.getCacheKey(customConfig.eventName, args);
        this.handlerCache.set(cacheKey, {
          data: result,
          expiry: Date.now() + (entityConfig.cacheTTL || 300000) // 5 min default
        });
      }

      // Record metrics if enabled
      if (entityConfig.enableMetrics) {
        this.recordMetrics(context, result);
      }

      return result;
    };

    return this.createCustomHandler(
      ipcMain,
      customConfig.eventName,
      enhancedHandler,
      {
        context: `${entityConfig.entityName} Handler`,
        operation: customConfig.description || customConfig.eventName,
        requiredParams: customConfig.requiredParams,
        validateParams: customConfig.validateParams
      }
    );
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
   * Generate cache key for handler results
   */
  private static getCacheKey(eventName: string, args: any[]): string {
    return `${eventName}:${JSON.stringify(args)}`;
  }

  /**
   * Record performance metrics
   */
  private static recordMetrics(context: MiddlewareContext, result: any): void {
    const duration = Date.now() - context.startTime;
    const metricsKey = `${context.entityName}:${context.operation}`;

    if (!this.performanceMetrics.has(metricsKey)) {
      this.performanceMetrics.set(metricsKey, {
        count: 0,
        totalTime: 0,
        avgTime: 0,
        minTime: Infinity,
        maxTime: 0,
        errors: 0
      });
    }

    const metrics = this.performanceMetrics.get(metricsKey);
    metrics.count++;
    metrics.totalTime += duration;
    metrics.avgTime = metrics.totalTime / metrics.count;
    metrics.minTime = Math.min(metrics.minTime, duration);
    metrics.maxTime = Math.max(metrics.maxTime, duration);

    if (result && result.success === false) {
      metrics.errors++;
    }

    // Log slow operations
    if (duration > 1000) {
      logger.warn(`Slow handler operation detected`, {
        ...context,
        duration,
        threshold: 1000
      });
    }
  }

  /**
   * Get performance metrics for all handlers
   */
  static getPerformanceMetrics(): Record<string, any> {
    const metrics: Record<string, any> = {};
    
    for (const [key, value] of this.performanceMetrics.entries()) {
      metrics[key] = { ...value };
    }

    return metrics;
  }

  /**
   * Clear handler cache
   */
  static clearCache(pattern?: string): void {
    if (pattern) {
      for (const key of this.handlerCache.keys()) {
        if (key.includes(pattern)) {
          this.handlerCache.delete(key);
        }
      }
    } else {
      this.handlerCache.clear();
    }

    logger.info('Handler cache cleared', { pattern });
  }

  /**
   * Create standard middleware functions
   */
  static middleware = {
    /**
     * Logging middleware
     */
    logging: async (context: MiddlewareContext, next: () => Promise<any>) => {
      logger.debug(`Handler started: ${context.eventName}`, {
        entity: context.entityName,
        operation: context.operation,
        args: context.args
      });

      try {
        const result = await next();
        logger.debug(`Handler completed: ${context.eventName}`, {
          entity: context.entityName,
          operation: context.operation,
          duration: Date.now() - context.startTime
        });
        return result;
      } catch (error) {
        logger.error(`Handler failed: ${context.eventName}`, {
          entity: context.entityName,
          operation: context.operation,
          error: error instanceof Error ? error.message : error,
          duration: Date.now() - context.startTime
        });
        throw error;
      }
    },

    /**
     * Validation middleware
     */
    validation: (requiredFields: string[]) => async (
      context: MiddlewareContext,
      next: () => Promise<any>
    ) => {
      // Validate required fields in first argument if it's an object
      if (requiredFields.length > 0 && context.args.length > 0) {
        const data = context.args[0];
        if (typeof data === 'object' && data !== null) {
          for (const field of requiredFields) {
            if (!(field in data)) {
              throw new Error(`Required field '${field}' is missing`);
            }
          }
        }
      }

      return next();
    },

    /**
     * Rate limiting middleware
     */
    rateLimit: (maxRequests: number, windowMs: number) => {
      const requests = new Map<string, number[]>();

      return async (context: MiddlewareContext, next: () => Promise<any>) => {
        const key = context.eventName;
        const now = Date.now();
        const windowStart = now - windowMs;

        // Get or create request timestamps for this event
        if (!requests.has(key)) {
          requests.set(key, []);
        }

        const timestamps = requests.get(key)!;
        
        // Remove old timestamps outside the window
        const validTimestamps = timestamps.filter(t => t > windowStart);
        
        // Check rate limit
        if (validTimestamps.length >= maxRequests) {
          throw new Error(`Rate limit exceeded for ${context.eventName}`);
        }

        // Add current timestamp
        validTimestamps.push(now);
        requests.set(key, validTimestamps);

        return next();
      };
    }
  };
}

export default EnhancedHandlerFactory;