/**
 * Service utilities for handler operations
 * 
 * Extracts service-related logic to reduce handler complexity
 * and provide reusable service validation and error handling.
 */

import { logger } from '../../../utils/logger';
import { ErrorMigrationHelpers } from '../../../utils/modernErrorHandling';
import {
  createSuccessResult,
  createErrorResult,
  IpcErrorCode,
} from '../../../utils/ipcErrorHandler';
import { ServiceResult } from '../../../types/services';

/**
 * Standard CRUD operations interface
 */
export interface CrudService<T> {
  create(_data: Partial<T>): Promise<ServiceResult<T>>;
  update(_id: string, _data: Partial<T>): Promise<ServiceResult<T>>;
  delete(_id: string): Promise<ServiceResult<boolean>>;
  getById(_id: string): Promise<ServiceResult<T | null>>;
  getAll(_filters?: any): Promise<ServiceResult<T[]>>;
}

/**
 * Service operation context
 */
export interface ServiceOperationContext {
  entityName: string;
  operation: string;
  data?: any;
  id?: string;
}

/**
 * Service validation options
 */
export interface ServiceValidationOptions {
  service: any;
  serviceName: string;
  operation: string;
  requiredMethod: string;
}

/**
 * Validate that a service exists and has the required method
 */
export function validateService(options: ServiceValidationOptions): ServiceResult<any> | null {
  const serviceCheck = ErrorMigrationHelpers.requireService(
    options.service && typeof options.service[options.requiredMethod] === 'function' 
      ? options.service 
      : null,
    options.serviceName,
    { service: 'UnifiedHandlerFactory', operation: options.operation }
  );

  if (typeof serviceCheck === 'object' && 'error' in serviceCheck) {
    return createErrorResult(
      serviceCheck.error!,
      IpcErrorCode.SERVICE_UNAVAILABLE,
      options.operation
    );
  }

  return null;
}

/**
 * Execute a service operation with standardized error handling
 */
export async function executeServiceOperation<T>(
  serviceOperation: () => Promise<ServiceResult<T>>,
  context: ServiceOperationContext
): Promise<ServiceResult<T>> {
  try {
    logger.debug(`Executing ${context.operation} for ${context.entityName}`, {
      ...(context.data !== undefined && { data: context.data }),
      ...(context.id && { id: context.id }),
    });

    const result = await serviceOperation();
    
    // Service already returns ServiceResult, so return it directly
    return result;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error(`${context.entityName} ${context.operation} failed:`, {
      error: errorMessage,
      ...(context.data !== undefined && { data: context.data }),
      ...(context.id && { id: context.id }),
    });

    return createErrorResult(
      errorMessage,
      IpcErrorCode.INTERNAL_ERROR,
      `${context.entityName} ${context.operation}`
    );
  }
}

/**
 * Execute a create operation with validation and error handling
 */
export async function executeCreateOperation<T>(
  service: CrudService<T>,
  data: Partial<T>,
  context: ServiceOperationContext
): Promise<ServiceResult<T>> {
  // Validate service
  const serviceValidation = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'create',
  });
  
  if (serviceValidation) {
    return serviceValidation;
  }

  // Execute operation
  return executeServiceOperation(
    () => service.create(data),
    { ...context, data }
  );
}

/**
 * Execute an update operation with validation and error handling
 */
export async function executeUpdateOperation<T>(
  service: CrudService<T>,
  id: string,
  data: Partial<T>,
  context: ServiceOperationContext
): Promise<ServiceResult<T>> {
  // Validate service
  const serviceValidation = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'update',
  });
  
  if (serviceValidation) {
    return serviceValidation;
  }

  // Execute operation
  return executeServiceOperation(
    () => service.update(id, data),
    { ...context, data, id }
  );
}

/**
 * Execute a delete operation with validation and error handling
 */
export async function executeDeleteOperation<T>(
  service: CrudService<T>,
  id: string,
  context: ServiceOperationContext
): Promise<ServiceResult<boolean>> {
  // Validate service
  const serviceValidation = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'delete',
  });
  
  if (serviceValidation) {
    return serviceValidation;
  }

  // Execute operation
  return executeServiceOperation(
    () => service.delete(id),
    { ...context, id }
  );
}

/**
 * Execute a getById operation with validation and error handling
 */
export async function executeGetByIdOperation<T>(
  service: CrudService<T>,
  id: string,
  context: ServiceOperationContext
): Promise<ServiceResult<T | null>> {
  // Validate service
  const serviceValidation = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'getById',
  });
  
  if (serviceValidation) {
    return serviceValidation;
  }

  try {
    logger.debug(`Getting ${context.entityName} by ID:`, { id });
    
    const result = await service.getById(id);
    
    // Service already returns ServiceResult, so handle it appropriately
    if (result && typeof result === 'object' && 'success' in result) {
      return result as ServiceResult<T | null>;
    }
    
    // If service returns raw data, wrap it
    if (result) {
      return createSuccessResult(result as T);
    } else {
      return createErrorResult(
        `${context.entityName} not found`,
        IpcErrorCode.NOT_FOUND,
        `Get ${context.entityName}`
      );
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error(`${context.entityName} get by ID failed:`, {
      error: errorMessage,
      id,
    });
    
    return createErrorResult(
      errorMessage,
      IpcErrorCode.INTERNAL_ERROR,
      `Get ${context.entityName} by ID`
    );
  }
}

/**
 * Execute a getAll operation with validation and error handling
 */
export async function executeGetAllOperation<T>(
  service: CrudService<T>,
  filters: any,
  context: ServiceOperationContext
): Promise<ServiceResult<T[]>> {
  // Validate service
  const serviceValidation = validateService({
    service,
    serviceName: `${context.entityName}Service`,
    operation: context.operation,
    requiredMethod: 'getAll',
  });
  
  if (serviceValidation) {
    return serviceValidation;
  }

  try {
    logger.debug(`Getting all ${context.entityName}s:`, { filters });
    
    const result = await service.getAll(filters);
    
    // Service already returns ServiceResult, so handle it appropriately  
    if (result && typeof result === 'object' && 'success' in result) {
      return result as ServiceResult<T[]>;
    }
    
    // If service returns raw data, wrap it
    if (Array.isArray(result)) {
      return createSuccessResult(result as T[]);
    } else {
      return createSuccessResult([] as T[]);
    }
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    logger.error(`${context.entityName} get all failed:`, {
      error: errorMessage,
      filters,
    });
    
    return createErrorResult(
      errorMessage,
      IpcErrorCode.INTERNAL_ERROR,
      `Get All ${context.entityName}s`
    );
  }
}