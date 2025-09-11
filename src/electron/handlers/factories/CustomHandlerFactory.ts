/**
 * Custom Handler Factory
 * 
 * Simplified factory for creating custom handlers with middleware support
 * and extracted complexity for improved testability.
 */

import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../../utils/logger';
import { ServiceResult } from '../../../types/services';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode,
} from '../../../utils/ipcErrorHandler';

// Import utility modules
import {
  validateCustomHandlerArgs,
  validateMultipleSchemas,
  ZodSchemaLike,
} from '../utils/ValidationUtils';
import {
  executeWithCaching,
  CacheConfig,
} from '../utils/CacheUtils';
import {
  executeWithMetrics,
  MetricsConfig,
} from '../utils/MetricsUtils';

// Import middleware types
import {
  HandlerMiddleware,
  MiddlewareContext,
} from '../middlewares/standardMiddlewares';

/**
 * Configuration for custom handlers
 */
export interface CustomHandlerConfig<TParams extends any[], TResult> {
  eventName: string;
  handler: (...args: TParams) => Promise<TResult>;
  context: string;
  operation: string;
  requiredParams?: string[];
  validateParams?: (args: TParams) => boolean;
  schema?: ZodSchemaLike | ZodSchemaLike[];
  middleware?: HandlerMiddleware[];
  cacheConfig?: CacheConfig;
  metricsConfig?: MetricsConfig;
}

/**
 * Factory for creating custom handlers with reduced complexity
 */
export class CustomHandlerFactory {
  /**
   * Create a single custom handler with standardized error handling and optional middleware
   */
  static createCustomHandler<TParams extends any[], TResult>(
    ipcMain: IpcMain,
    config: CustomHandlerConfig<TParams, TResult>
  ): string {
    ipcMain.handle(
      config.eventName,
      async (event: IpcMainInvokeEvent, ...args: TParams) => {
        const startTime = Date.now();
        const context: MiddlewareContext = {
          eventName: config.eventName,
          entityName: config.context,
          operation: config.operation,
          args,
          startTime,
        };

        return executeWithMetrics(
          context,
          config.metricsConfig || {},
          async () => {
            return executeWithCaching(
              {
                eventName: config.eventName,
                args,
                config: config.cacheConfig || {},
              },
              async () => {
                logger.debug(`Executing handler: ${config.eventName}`, {
                  context: config.context,
                  operation: config.operation,
                  argsCount: args.length,
                });

                // Validation phase
                const validationResult = this.validateHandlerInput(args, config);
                if (!validationResult.isValid) {
                  return validationResult.error!;
                }

                // Execute with middleware if provided
                if (config.middleware && config.middleware.length > 0) {
                  return this.executeWithMiddleware(
                    context,
                    config.middleware,
                    () => config.handler(...args)
                  );
                } else {
                  const result = await config.handler(...args);
                  return this.normalizeResult(result);
                }
              }
            );
          }
        );
      }
    );

    logger.info(`Registered custom handler: ${config.eventName}`);
    return config.eventName;
  }

  /**
   * Validate handler input parameters
   */
  private static validateHandlerInput<TParams extends any[]>(
    args: TParams,
    config: CustomHandlerConfig<TParams, any>
  ): { isValid: boolean; error?: ServiceResult<any> } {
    // Basic parameter validation
    const paramValidation = validateCustomHandlerArgs(
      args as any[],
      config.requiredParams,
      config.validateParams as ((args: any[]) => boolean) | undefined
    );
    
    if (!paramValidation.isValid) {
      return { isValid: false, error: paramValidation.error };
    }

    // Schema validation
    if (config.schema) {
      const schemas = Array.isArray(config.schema) 
        ? config.schema 
        : [config.schema];
      
      const schemaValidation = validateMultipleSchemas(
        args,
        schemas,
        config.context
      );
      
      if (!schemaValidation.isValid) {
        return { isValid: false, error: schemaValidation.error };
      }
    }

    return { isValid: true };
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
        const result = await handler();
        return this.normalizeResult(result);
      }

      const currentMiddleware = middleware[index++];
      return currentMiddleware(context, next);
    };

    return next();
  }

  /**
   * Normalize result to ServiceResult format
   */
  private static normalizeResult(result: any): ServiceResult<any> {
    // Return result as-is if it's already a ServiceResult
    if (
      result &&
      typeof result === 'object' &&
      result !== null &&
      'success' in result &&
      typeof result.success === 'boolean'
    ) {
      return result as ServiceResult<any>;
    }

    // Wrap raw result in ServiceResult
    return createSuccessResult(result);
  }

  /**
   * Create multiple custom handlers in batch
   */
  static createCustomHandlers<TParams extends any[], TResult>(
    ipcMain: IpcMain,
    configs: CustomHandlerConfig<TParams, TResult>[]
  ): string[] {
    const registeredEvents: string[] = [];

    for (const config of configs) {
      try {
        const eventName = this.createCustomHandler(ipcMain, config);
        registeredEvents.push(eventName);
      } catch (error) {
        logger.error(`Failed to register custom handler ${config.eventName}:`, {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    logger.info(`Registered ${registeredEvents.length} custom handlers`);
    return registeredEvents;
  }
}

/**
 * Helper function to create simple custom handler configuration
 */
export function createSimpleCustomHandler<TParams extends any[], TResult>(
  eventName: string,
  handler: (...args: TParams) => Promise<TResult>,
  options: {
    description?: string;
    requiredParams?: string[];
    context?: string;
    enableCaching?: boolean;
    enableMetrics?: boolean;
  } = {}
): CustomHandlerConfig<TParams, TResult> {
  return {
    eventName,
    handler,
    context: options.context || 'Custom Handler',
    operation: options.description || eventName,
    requiredParams: options.requiredParams,
    cacheConfig: options.enableCaching ? { enableCaching: true } : undefined,
    metricsConfig: options.enableMetrics ? { enableMetrics: true } : undefined,
  };
}