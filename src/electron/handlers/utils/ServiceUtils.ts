// SPDX-License-Identifier: EUPL-1.2
/**
 * Service utilities for IPC handlers
 * Provides service validation and CRUD operation execution helpers
 */

import { logger } from '../../../utils/logger';
import { ErrorMigrationHelpers } from '../../../utils/modernErrorHandling';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode,
} from '../../../utils/ipcErrorHandler';
import { ServiceResult } from '../../../types/services';

// Type definitions
export interface CrudService<T> {
  create?: (data: any) => Promise<ServiceResult<T>>;
  update?: (id: string, data: any) => Promise<ServiceResult<T>>;
  delete?: (id: string) => Promise<ServiceResult<boolean>>;
  getById?: (id: string) => Promise<ServiceResult<T> | T | null>;
  getAll?: (filters?: any) => Promise<ServiceResult<T[]> | T[]>;
}

export interface ServiceValidationOptions {
  service: any;
  serviceName: string;
  operation: string;
  requiredMethod?: string;
}

export interface ServiceOperationContext {
  entityName: string;
  operation: string;
  data?: any;
  id?: string;
  filters?: any;
}

/**
 * Validates that a service exists and has the required method
 * @param options - Service validation options
 * @returns Error result if invalid, null if valid
 */
export function validateService(options: ServiceValidationOptions): any {
  const { service, serviceName, operation } = options;

  // Use ErrorMigrationHelpers to validate service
  const validationResult = ErrorMigrationHelpers.requireService(
    service,
    serviceName,
    {
      service: 'UnifiedHandlerFactory',
      operation,
    }
  );

  // If validation returns an object with error property, service is invalid
  if (
    validationResult &&
    typeof validationResult === 'object' &&
    'error' in validationResult
  ) {
    return createErrorResult(
      validationResult.error as string,
      IpcErrorCode.SERVICE_UNAVAILABLE,
      operation
    );
  }

  return null;
}

/**
 * Executes a service operation with error handling and logging
 * @param operation - Async operation to execute
 * @param context - Operation context for logging
 * @returns ServiceResult with success or error
 */
export async function executeServiceOperation<T>(
  operation: () => Promise<ServiceResult<T>>,
  context: ServiceOperationContext
): Promise<ServiceResult<T>> {
  const { entityName, operation: opName, data, id } = context;

  // Build log context
  const logContext: any = {};
  if (data !== undefined) logContext.data = data;
  if (id !== undefined) logContext.id = id;

  logger.debug(`Executing ${opName} for ${entityName}`, logContext);

  try {
    return await operation();
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';
    const errorContext: any = {};
    if (data !== undefined) errorContext.data = data;
    if (id !== undefined) errorContext.id = id;

    logger.error(`${entityName} ${opName} failed:`, {
      error: errorMessage,
      ...errorContext,
    });

    return createErrorResult(
      errorMessage,
      IpcErrorCode.INTERNAL_ERROR,
      `${entityName} ${opName}`
    );
  }
}

/**
 * Executes a create operation on a service
 * @param service - CRUD service instance
 * @param data - Data to create
 * @param context - Operation context
 * @returns ServiceResult
 */
export async function executeCreateOperation<T>(
  service: CrudService<T>,
  data: any,
  context: ServiceOperationContext
): Promise<ServiceResult<T>> {
  // Validate service has create method
  const validationError = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'create',
  });

  if (validationError) {
    return validationError;
  }

  // Execute create operation
  return executeServiceOperation(() => service.create!(data), {
    ...context,
    data,
  });
}

/**
 * Executes an update operation on a service
 * @param service - CRUD service instance
 * @param id - Entity ID to update
 * @param data - Update data
 * @param context - Operation context
 * @returns ServiceResult
 */
export async function executeUpdateOperation<T>(
  service: CrudService<T>,
  id: string,
  data: any,
  context: ServiceOperationContext
): Promise<ServiceResult<T>> {
  // Validate service has update method
  const validationError = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'update',
  });

  if (validationError) {
    return validationError;
  }

  // Execute update operation
  return executeServiceOperation(() => service.update!(id, data), {
    ...context,
    id,
    data,
  });
}

/**
 * Executes a delete operation on a service
 * @param service - CRUD service instance
 * @param id - Entity ID to delete
 * @param context - Operation context
 * @returns ServiceResult
 */
export async function executeDeleteOperation<T>(
  service: CrudService<T>,
  id: string,
  context: ServiceOperationContext
): Promise<ServiceResult<boolean>> {
  // Validate service has delete method
  const validationError = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'delete',
  });

  if (validationError) {
    return validationError;
  }

  // Execute delete operation
  return executeServiceOperation(() => service.delete!(id), { ...context, id });
}

/**
 * Executes a getById operation on a service
 * Handles both ServiceResult and raw data returns
 * @param service - CRUD service instance
 * @param id - Entity ID to get
 * @param context - Operation context
 * @returns ServiceResult
 */
export async function executeGetByIdOperation<T>(
  service: CrudService<T>,
  id: string,
  context: ServiceOperationContext
): Promise<ServiceResult<T>> {
  // Validate service has getById method
  const validationError = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'getById',
  });

  if (validationError) {
    return validationError;
  }

  logger.debug(`Getting ${context.entityName} by ID:`, { id });

  try {
    const result = await service.getById!(id);

    // Handle null result (not found)
    if (result === null || result === undefined) {
      return createErrorResult(
        `${context.entityName} not found`,
        IpcErrorCode.NOT_FOUND,
        `Get ${context.entityName}`
      );
    }

    // Check if result is already a ServiceResult
    if (typeof result === 'object' && 'success' in result) {
      return result as ServiceResult<T>;
    }

    // Wrap raw data in ServiceResult
    return createSuccessResult(result);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';
    logger.error(`${context.entityName} get by ID failed:`, {
      error: errorMessage,
      id,
    });

    return createErrorResult(
      errorMessage,
      IpcErrorCode.INTERNAL_ERROR,
      `${context.entityName} get by ID`
    );
  }
}

/**
 * Executes a getAll operation on a service
 * Handles both ServiceResult and raw array returns
 * @param service - CRUD service instance
 * @param filters - Optional filters
 * @param context - Operation context
 * @returns ServiceResult
 */
export async function executeGetAllOperation<T>(
  service: CrudService<T>,
  filters: any,
  context: ServiceOperationContext
): Promise<ServiceResult<T[]>> {
  // Validate service has getAll method
  const validationError = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'getAll',
  });

  if (validationError) {
    return validationError;
  }

  logger.debug(`Getting all ${context.entityName}s:`, { filters });

  try {
    const result = await service.getAll!(filters);

    // Check if result is already a ServiceResult
    if (
      typeof result === 'object' &&
      !Array.isArray(result) &&
      'success' in result
    ) {
      return result as ServiceResult<T[]>;
    }

    // Normalize non-array results to empty array
    const dataArray = Array.isArray(result) ? result : [];

    // Wrap array in ServiceResult
    return createSuccessResult(dataArray);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : 'Unknown error';
    logger.error(`${context.entityName} get all failed:`, {
      error: errorMessage,
      filters,
    });

    return createErrorResult(
      errorMessage,
      IpcErrorCode.INTERNAL_ERROR,
      `${context.entityName} get all`
    );
  }
}
