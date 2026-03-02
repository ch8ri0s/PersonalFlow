// SPDX-License-Identifier: EUPL-1.2
/**
 * IPC Client Factory
 *
 * Creates type-safe IPC clients with compile-time checking for channel names
 * and parameters. This factory provides:
 *
 * 1. Type-safe channel name construction (namespace:operation)
 * 2. Consistent error handling with ServiceResult pattern
 * 3. Automatic logging of IPC calls for debugging
 * 4. Validation that window.kg is available
 *
 * Usage:
 *   import { createIPCClient } from '@/ipc/createIPCClient';
 *   import type { ContactOperations } from '@/ipc/operations/contactOperations';
 *
 *   const contactClient = createIPCClient<ContactOperations>('contact');
 *   const result = await contactClient.getById('123'); // Type-safe!
 *
 * The factory uses TypeScript's Proxy to intercept method calls and
 * automatically construct the correct IPC channel names.
 */

import { logger } from '../utils/logger';

/**
 * Standard service result wrapper matching backend ServiceResult pattern.
 * All IPC client methods return this type.
 */
export interface ServiceResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  code?: string;
}

/**
 * Configuration options for IPC client creation
 */
export interface IPCClientConfig {
  /**
   * Enable debug logging for all IPC calls
   * @default false
   */
  debug?: boolean;

  /**
   * Transform parameter keys from camelCase to snake_case before sending
   * @default false
   */
  transformToSnakeCase?: boolean;

  /**
   * Transform response keys from snake_case to camelCase
   * @default false
   */
  transformToCamelCase?: boolean;
}

/**
 * Error result returned when API is unavailable
 */
const createApiUnavailableResult = <T>(): ServiceResult<T> => ({
  success: false,
  error: 'Knowledge Graph API is not available',
  code: 'API_UNAVAILABLE',
});

/**
 * Check if window.kg is available
 */
const isKgApiAvailable = (): boolean => {
  return typeof window !== 'undefined' && window.kg !== undefined;
};

/**
 * Extract error message from various error types
 */
const extractErrorMessage = (error: unknown): string => {
  if (error instanceof Error) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message: unknown }).message);
  }
  return 'An unknown error occurred';
};

/**
 * Transform camelCase string to snake_case
 */
const camelToSnake = (str: string): string => {
  return str.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);
};

/**
 * Deep transform object keys from camelCase to snake_case
 */
const deepTransformKeysToSnake = <T>(input: T): T => {
  if (Array.isArray(input)) {
    return input.map(deepTransformKeysToSnake) as T;
  }

  if (input !== null && typeof input === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      input as Record<string, unknown>
    )) {
      result[camelToSnake(key)] = deepTransformKeysToSnake(value);
    }
    return result as T;
  }

  return input;
};

/**
 * Transform snake_case string to camelCase
 */
const snakeToCamel = (str: string): string => {
  return str.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
};

/**
 * Deep transform object keys from snake_case to camelCase
 */
const deepTransformKeysToCamel = <T>(input: T): T => {
  if (Array.isArray(input)) {
    return input.map(deepTransformKeysToCamel) as T;
  }

  if (input !== null && typeof input === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(
      input as Record<string, unknown>
    )) {
      result[snakeToCamel(key)] = deepTransformKeysToCamel(value);
    }
    return result as T;
  }

  return input;
};

/**
 * Base type for IPC operation functions.
 * Uses a more permissive constraint to allow varied parameter signatures.
 * Exported for use in custom client creation.
 */
export type IPCOperationFunction = (...args: unknown[]) => Promise<unknown>;

/**
 * Transform IPC response to ServiceResult format.
 * Handles both ServiceResult responses and raw data responses.
 */
const transformIPCResponse = (
  response: unknown,
  transformToCamelCase: boolean
): ServiceResult<unknown> => {
  if (!response || typeof response !== 'object') {
    return {
      success: false,
      error: 'Unexpected response format from IPC call',
      code: 'INVALID_RESPONSE',
    };
  }

  // If response is already a ServiceResult, use it
  if ('success' in response) {
    const result = response as ServiceResult<unknown>;
    if (transformToCamelCase && result.data) {
      return {
        ...result,
        data: deepTransformKeysToCamel(result.data),
      };
    }
    return result;
  }

  // If response is raw data, wrap it
  const data = transformToCamelCase
    ? deepTransformKeysToCamel(response)
    : response;
  return { success: true, data };
};

/**
 * Prepare arguments for IPC call.
 * Handles transformation and packaging of arguments.
 */
const prepareIPCArguments = (
  args: unknown[],
  transformToSnakeCase: boolean
): unknown => {
  const transformedArgs = transformToSnakeCase
    ? args.map((arg) => deepTransformKeysToSnake(arg))
    : args;

  return transformedArgs.length === 1 ? transformedArgs[0] : transformedArgs;
};

/**
 * Result of navigating to an API path
 */
type NavigateAPIResult =
  | { success: true; api: any }
  | { success: false; error: ServiceResult<unknown> };

/**
 * Navigate to a nested API in window.kg object
 */
const navigateToAPI = (apiPath: string): NavigateAPIResult => {
  let api: any = window.kg;

  for (const pathPart of apiPath.split('.')) {
    // eslint-disable-next-line security/detect-object-injection
    api = api?.[pathPart];
    if (!api) {
      return {
        success: false,
        error: {
          success: false,
          error: `API path not found: ${apiPath}`,
          code: 'API_NOT_FOUND',
        },
      };
    }
  }

  return { success: true, api };
};

/**
 * Creates a type-safe IPC client for a given namespace.
 *
 * The client uses a Proxy to intercept method calls and automatically:
 * 1. Construct the IPC channel name as `${namespace}:${methodName}`
 * 2. Validate that window.kg is available
 * 3. Handle errors consistently
 * 4. Log calls in debug mode
 *
 * @template TOperations - Interface defining the available operations and their types
 * @param namespace - The IPC channel namespace (e.g., 'contact', 'company', 'tag')
 * @param config - Optional configuration for the client
 * @returns A typed client object with methods matching TOperations
 *
 * @example
 * ```typescript
 * interface ContactOperations {
 *   getById: (id: string) => Promise<ServiceResult<Contact>>;
 *   create: (data: CreateContactData) => Promise<ServiceResult<Contact>>;
 * }
 *
 * const contactClient = createIPCClient<ContactOperations>('contact');
 *
 * // Type-safe call - TypeScript knows the return type
 * const result = await contactClient.getById('uuid-123');
 * if (result.success) {
 *   console.log(result.data.firstName); // TypeScript knows this is Contact
 * }
 * ```
 */
export function createIPCClient<TOperations extends object>(
  namespace: string,
  config: IPCClientConfig = {}
): TOperations {
  const {
    debug = false,
    transformToSnakeCase = false,
    transformToCamelCase = false,
  } = config;

  // Create a handler for the Proxy
  // eslint-disable-next-line no-undef
  const handler: ProxyHandler<object> = {
    get(_target, prop: string | symbol) {
      // Only handle string property names (method names)
      if (typeof prop !== 'string') {
        return undefined;
      }

      // Return a function that makes the IPC call
      return async (...args: unknown[]): Promise<ServiceResult<unknown>> => {
        // Check if API is available
        if (!isKgApiAvailable()) {
          logger.error(`IPC call failed: window.kg not available`, {
            namespace,
            method: prop,
          });
          return createApiUnavailableResult();
        }

        // Construct the channel name
        const channel = `${namespace}:${prop}`;
        const params = prepareIPCArguments(args, transformToSnakeCase);

        // Log in debug mode
        if (debug) {
          logger.debug(`IPC call: ${channel}`, { args: params });
        }

        try {
          const response = await window.kg.invoke(channel, params);

          // Log response in debug mode
          if (debug) {
            logger.debug(`IPC response: ${channel}`, {
              success: response?.success,
            });
          }

          return transformIPCResponse(response, transformToCamelCase);
        } catch (error) {
          const message = extractErrorMessage(error);
          logger.error(`IPC call failed: ${channel}`, { error: message });
          return {
            success: false,
            error: message,
            code: 'IPC_ERROR',
          };
        }
      };
    },
  };

  // Create and return the proxied client
  return new Proxy({}, handler) as TOperations;
}

/**
 * Creates a type-safe IPC client that uses specific window.kg APIs
 * instead of the generic invoke method.
 *
 * This is useful for operations that have dedicated APIs in the preload script.
 *
 * @template TOperations - Interface defining the available operations
 * @param apiPath - Dot-separated path to the API (e.g., 'entity', 'relation', 'search')
 * @param config - Optional configuration
 * @returns A typed client object
 *
 * @example
 * ```typescript
 * interface EntityOperations {
 *   get: (params: { id: string }) => Promise<ServiceResult<Entity>>;
 *   create: (params: { type: string; data: any }) => Promise<ServiceResult<Entity>>;
 * }
 *
 * const entityClient = createDirectIPCClient<EntityOperations>('entity');
 * const result = await entityClient.get({ id: 'uuid-123' });
 * ```
 */
export function createDirectIPCClient<TOperations extends object>(
  apiPath: string,
  config: IPCClientConfig = {}
): TOperations {
  const {
    debug = false,
    transformToSnakeCase = false,
    transformToCamelCase = false,
  } = config;

  // eslint-disable-next-line no-undef
  const handler: ProxyHandler<object> = {
    get(_target, prop: string | symbol) {
      if (typeof prop !== 'string') {
        return undefined;
      }

      return async (...args: unknown[]): Promise<ServiceResult<unknown>> => {
        if (!isKgApiAvailable()) {
          logger.error(`Direct IPC call failed: window.kg not available`, {
            apiPath,
            method: prop,
          });
          return createApiUnavailableResult();
        }

        // Navigate to the API
        const apiResult = navigateToAPI(apiPath);
        if (!apiResult.success) {
          return apiResult.error;
        }

        const { api } = apiResult;

        // Get the method
        // eslint-disable-next-line security/detect-object-injection
        const method = api[prop];
        if (typeof method !== 'function') {
          return {
            success: false,
            error: `Method not found: ${apiPath}.${prop}`,
            code: 'METHOD_NOT_FOUND',
          };
        }

        // Transform parameters if configured
        const transformedArgs = transformToSnakeCase
          ? args.map((arg) => deepTransformKeysToSnake(arg))
          : args;

        if (debug) {
          logger.debug(`Direct IPC call: ${apiPath}.${prop}`, {
            args: transformedArgs,
          });
        }

        try {
          const response = await method.apply(api, transformedArgs);

          if (debug) {
            logger.debug(`Direct IPC response: ${apiPath}.${prop}`, {
              success: response?.success,
            });
          }

          return transformIPCResponse(response, transformToCamelCase);
        } catch (error) {
          const message = extractErrorMessage(error);
          logger.error(`Direct IPC call failed: ${apiPath}.${prop}`, {
            error: message,
          });
          return {
            success: false,
            error: message,
            code: 'IPC_ERROR',
          };
        }
      };
    },
  };

  return new Proxy({}, handler) as TOperations;
}

export default createIPCClient;
