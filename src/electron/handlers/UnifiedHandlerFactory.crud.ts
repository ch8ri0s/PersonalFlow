/**
 * CRUD handler registration functions for UnifiedHandlerFactory
 * Extracted to reduce main file complexity
 */

import { IpcMain } from 'electron';
import {
  createErrorResult,
  IpcErrorCode,
} from '../../utils/ipcErrorHandler';
import {
  validateCrudOperation,
  ValidationConfig,
} from './utils/ValidationUtils';
import {
  executeCreateOperation,
  executeUpdateOperation,
  executeDeleteOperation,
  executeGetByIdOperation,
  executeGetAllOperation,
  ServiceOperationContext,
} from './utils/ServiceUtils';

// Import the factory type for createCustomHandler
import type { UnifiedHandlerFactory, CrudService, EntityConfig } from './UnifiedHandlerFactory';

/**
 * Register CREATE handler
 */
export function registerCreate<T>(
  this: typeof UnifiedHandlerFactory,
  ipcMain: IpcMain,
  service: CrudService<T>,
  config: EntityConfig,
  eventName: string
): string {
  this.createCustomHandler(
    ipcMain,
    eventName,
    async (data: Partial<T>) => {
      const validationConfig: ValidationConfig = {
        requiredParams: config.requiredCreateFields,
        customValidator: config.validateCreate,
        schema: config.schemas?.create,
      };

      const dataValidation = validateCrudOperation(
        data,
        validationConfig,
        config.entityName,
        'Creation'
      );
      if (!dataValidation.isValid && dataValidation.error) {
        return dataValidation.error;
      }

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
      middleware: config.middleware,
      enableCaching: false,
      enableMetrics: config.enableMetrics,
    }
  );
  return eventName;
}

/**
 * Register UPDATE handler
 */
export function registerUpdate<T>(
  this: typeof UnifiedHandlerFactory,
  ipcMain: IpcMain,
  service: CrudService<T>,
  config: EntityConfig,
  eventName: string
): string {
  this.createCustomHandler(
    ipcMain,
    eventName,
    async (id: string, data: Partial<T>) => {
      if (!id || typeof id !== 'string') {
        return createErrorResult(
          'Valid ID parameter is required for update',
          IpcErrorCode.VALIDATION_ERROR,
          `${config.entityName} Update`
        );
      }

      if (data === undefined || data === null) {
        return createErrorResult(
          'Data parameter is required for update',
          IpcErrorCode.VALIDATION_ERROR,
          `${config.entityName} Update`
        );
      }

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
      middleware: config.middleware,
      enableCaching: false,
      enableMetrics: config.enableMetrics,
    }
  );
  return eventName;
}

/**
 * Register DELETE handler
 */
export function registerDelete<T>(
  this: typeof UnifiedHandlerFactory,
  ipcMain: IpcMain,
  service: CrudService<T>,
  config: EntityConfig,
  eventName: string
): string {
  this.createCustomHandler(
    ipcMain,
    eventName,
    async (id: string) => {
      if (!id || typeof id !== 'string') {
        return createErrorResult(
          'Valid ID parameter is required for deletion',
          IpcErrorCode.VALIDATION_ERROR,
          `${config.entityName} Deletion`
        );
      }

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
      middleware: config.middleware,
      enableCaching: false,
      enableMetrics: config.enableMetrics,
    }
  );
  return eventName;
}

/**
 * Register GET_BY_ID handler
 */
export function registerGetById<T>(
  this: typeof UnifiedHandlerFactory,
  ipcMain: IpcMain,
  service: CrudService<T>,
  config: EntityConfig,
  eventName: string
): string {
  this.createCustomHandler(
    ipcMain,
    eventName,
    async (id: string) => {
      if (!id || typeof id !== 'string') {
        return createErrorResult(
          'Valid ID parameter is required',
          IpcErrorCode.VALIDATION_ERROR,
          `${config.entityName} GetById`
        );
      }

      const context: ServiceOperationContext = {
        entityName: config.entityName,
        operation: 'GetById',
        id,
      };

      return executeGetByIdOperation(service, id, context);
    },
    {
      context: `${config.entityName} CRUD Handler`,
      operation: 'GetById',
      middleware: config.middleware,
      enableCaching: config.enableCaching,
      cacheTTL: config.cacheTTL,
      enableMetrics: config.enableMetrics,
    }
  );
  return eventName;
}

/**
 * Register GET_ALL handler
 */
export function registerGetAll<T>(
  this: typeof UnifiedHandlerFactory,
  ipcMain: IpcMain,
  service: CrudService<T>,
  config: EntityConfig,
  eventName: string
): string {
  this.createCustomHandler(
    ipcMain,
    eventName,
    async (filters?: any) => {
      const context: ServiceOperationContext = {
        entityName: config.entityName,
        operation: 'GetAll',
        // filters are handled separately in the operation
      };

      return executeGetAllOperation(service, filters, context);
    },
    {
      context: `${config.entityName} CRUD Handler`,
      operation: 'GetAll',
      middleware: config.middleware,
      enableCaching: config.enableCaching,
      cacheTTL: config.cacheTTL,
      enableMetrics: config.enableMetrics,
    }
  );
  return eventName;
}