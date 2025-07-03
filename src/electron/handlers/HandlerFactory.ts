/**
 * Handler Factory Pattern Implementation
 * 
 * Eliminates duplication in IPC handler creation by providing standardized
 * factory methods for common CRUD operations and custom handlers.
 */

import { IpcMain, IpcMainInvokeEvent } from 'electron';
import { logger } from '../../utils/logger';
import { ServiceResult } from '../../types/services';
import {
  withErrorHandling,
  withServiceCall,
  validateRequiredParams,
  validateParamTypes,
  createSuccessResult,
  createErrorResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';

/**
 * Standard CRUD operations interface
 */
export interface CrudService<T> {
  create(data: Partial<T>): Promise<ServiceResult<T>>;
  update(id: string, data: Partial<T>): Promise<ServiceResult<T>>;
  delete(id: string): Promise<ServiceResult<boolean>>;
  getById(id: string): Promise<T | null>;
  getAll(filters?: any): Promise<T[]>;
}

/**
 * Configuration for entity handlers
 */
export interface EntityConfig {
  entityName: string;
  eventPrefix: string;
  requiredCreateFields?: string[];
  requiredUpdateFields?: string[];
  validateCreate?: (data: any) => boolean;
  validateUpdate?: (data: any) => boolean;
}

/**
 * Handler factory for creating standardized IPC handlers
 */
export class HandlerFactory {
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
      GET_BY_ID: `${config.eventPrefix}:getById`
    };

    const registeredEvents: string[] = [];

    // CREATE handler
    ipcMain.handle(events.CREATE, withErrorHandling(async (event: IpcMainInvokeEvent, data: Partial<T>) => {
      // Validate required parameters
      const validation = validateRequiredParams({ data }, ['data']);
      if (validation) return validation;

      // Validate required fields if specified
      if (config.requiredCreateFields) {
        const fieldValidation = validateRequiredParams(
          data as any, 
          config.requiredCreateFields
        );
        if (fieldValidation) return fieldValidation;
      }

      // Custom validation if provided
      if (config.validateCreate && !config.validateCreate(data)) {
        return createErrorResult(
          `Invalid ${config.entityName} data`,
          IpcErrorCode.VALIDATION_ERROR,
          `${config.entityName} Creation`
        );
      }

      logger.info(`Creating new ${config.entityName}:`, data);
      
      return await withServiceCall(
        `${config.entityName}Service`,
        service,
        () => service.create(data),
        { operation: `create ${config.entityName}` }
      );
    }, { 
      context: `${config.entityName} Handler`, 
      operation: `Create ${config.entityName}` 
    }));
    registeredEvents.push(events.CREATE);

    // UPDATE handler
    ipcMain.handle(events.UPDATE, withErrorHandling(async (event: IpcMainInvokeEvent, id: string, data: Partial<T>) => {
      // Validate required parameters
      const validation = validateRequiredParams({ id, data }, ['id', 'data']);
      if (validation) return validation;

      // Validate parameter types
      const typeValidation = validateParamTypes({ id }, { id: 'string' });
      if (typeValidation) return typeValidation;

      // Validate required fields if specified
      if (config.requiredUpdateFields) {
        const fieldValidation = validateRequiredParams(
          data as any,
          config.requiredUpdateFields
        );
        if (fieldValidation) return fieldValidation;
      }

      // Custom validation if provided
      if (config.validateUpdate && !config.validateUpdate(data)) {
        return createErrorResult(
          `Invalid ${config.entityName} update data`,
          IpcErrorCode.VALIDATION_ERROR,
          `${config.entityName} Update`
        );
      }

      logger.info(`Updating ${config.entityName}:`, { id, data });

      return await withServiceCall(
        `${config.entityName}Service`,
        service,
        () => service.update(id, data),
        { operation: `update ${config.entityName}` }
      );
    }, { 
      context: `${config.entityName} Handler`, 
      operation: `Update ${config.entityName}` 
    }));
    registeredEvents.push(events.UPDATE);

    // DELETE handler
    ipcMain.handle(events.DELETE, withErrorHandling(async (event: IpcMainInvokeEvent, id: string) => {
      // Validate required parameters
      const validation = validateRequiredParams({ id }, ['id']);
      if (validation) return validation;

      // Validate parameter types
      const typeValidation = validateParamTypes({ id }, { id: 'string' });
      if (typeValidation) return typeValidation;

      logger.info(`Deleting ${config.entityName}:`, { id });

      return await withServiceCall(
        `${config.entityName}Service`,
        service,
        () => service.delete(id),
        { operation: `delete ${config.entityName}` }
      );
    }, { 
      context: `${config.entityName} Handler`, 
      operation: `Delete ${config.entityName}` 
    }));
    registeredEvents.push(events.DELETE);

    // GET_BY_ID handler
    ipcMain.handle(events.GET_BY_ID, withErrorHandling(async (event: IpcMainInvokeEvent, id: string) => {
      // Validate required parameters
      const validation = validateRequiredParams({ id }, ['id']);
      if (validation) return validation;

      // Validate parameter types
      const typeValidation = validateParamTypes({ id }, { id: 'string' });
      if (typeValidation) return typeValidation;

      logger.debug(`Getting ${config.entityName} by ID:`, { id });

      const result = await withServiceCall(
        `${config.entityName}Service`,
        service,
        () => service.getById(id),
        { operation: `get ${config.entityName} by ID` }
      );

      // Convert direct result to ServiceResult format
      if (result && typeof result === 'object' && 'success' in result) {
        return result;
      }

      // Wrap raw data in ServiceResult
      if (result) {
        return createSuccessResult(result);
      } else {
        return createErrorResult(
          `${config.entityName} not found`,
          IpcErrorCode.NOT_FOUND,
          `Get ${config.entityName}`
        );
      }
    }, { 
      context: `${config.entityName} Handler`, 
      operation: `Get ${config.entityName} by ID` 
    }));
    registeredEvents.push(events.GET_BY_ID);

    // GET_ALL handler
    ipcMain.handle(events.GET_ALL, withErrorHandling(async (event: IpcMainInvokeEvent, filters?: any) => {
      logger.debug(`Getting all ${config.entityName}s:`, { filters });

      const result = await withServiceCall(
        `${config.entityName}Service`,
        service,
        () => service.getAll(filters),
        { operation: `get all ${config.entityName}s` }
      );

      // Convert direct result to ServiceResult format
      if (result && typeof result === 'object' && 'success' in result) {
        return result;
      }

      // Wrap raw array data in ServiceResult
      if (Array.isArray(result)) {
        return createSuccessResult(result);
      } else {
        return createSuccessResult([]);
      }
    }, { 
      context: `${config.entityName} Handler`, 
      operation: `Get All ${config.entityName}s` 
    }));
    registeredEvents.push(events.GET_ALL);

    logger.info(`Registered ${config.entityName} CRUD handlers:`, registeredEvents);
    return registeredEvents;
  }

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
    }
  ): string {
    ipcMain.handle(eventName, withErrorHandling(async (event: IpcMainInvokeEvent, ...args: TParams) => {
      // Validate required parameters if specified
      if (options.requiredParams && args.length > 0) {
        let paramObj: Record<string, any>;
        
        // Handle different parameter patterns
        if (args.length === 1 && typeof args[0] === 'object' && !Array.isArray(args[0])) {
          // Single object parameter
          paramObj = args[0] as any;
        } else {
          // Multiple separate parameters - map them to expected names
          paramObj = {};
          options.requiredParams.forEach((paramName, index) => {
            if (index < args.length) {
              paramObj[paramName] = args[index];
            }
          });
        }
        
        const validation = validateRequiredParams(paramObj, options.requiredParams);
        if (validation) return validation;
      }

      // Custom parameter validation if provided
      if (options.validateParams && !options.validateParams(args)) {
        return createErrorResult(
          'Invalid parameters',
          IpcErrorCode.VALIDATION_ERROR,
          options.context
        );
      }

      logger.debug(`Executing custom handler: ${eventName}`, { args });

      // Execute handler
      const result = await handler(...args);

      // Return result as-is if it's already a ServiceResult
      if (result && typeof result === 'object' && result !== null && 'success' in result && typeof (result as any).success === 'boolean') {
        return result as ServiceResult<any>;
      }

      // Wrap raw result in ServiceResult
      return createSuccessResult(result);
    }, {
      context: options.context,
      operation: options.operation
    }));

    logger.info(`Registered custom handler: ${eventName}`);
    return eventName;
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
      UPDATE_TAGS: `${config.eventPrefix}:updateTags`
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
          requiredParams: ['id', 'tag']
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
          requiredParams: ['id', 'tag']
        }
      );
      registeredEvents.push(removeTagEvent);
    }

    // GET_TAGS handler
    if (typeof service.getTags === 'function' || typeof service.getContactTags === 'function') {
      const getTagsMethod = service.getTags || service.getContactTags;
      const getTagsEvent = this.createCustomHandler(
        ipcMain,
        events.GET_TAGS,
        (id: string) => getTagsMethod.call(service, id),
        {
          context: `${config.entityName} Tag Handler`,
          operation: `Get ${config.entityName} Tags`,
          requiredParams: ['id']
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
          requiredParams: ['id', 'tags']
        }
      );
      registeredEvents.push(updateTagsEvent);
    }

    if (registeredEvents.length > 0) {
      logger.info(`Registered ${config.entityName} tag handlers:`, registeredEvents);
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
      SEARCH: `${config.eventPrefix}:search`
    };

    const registeredEvents: string[] = [];

    if (typeof service.search === 'function') {
      const searchEvent = this.createCustomHandler(
        ipcMain,
        events.SEARCH,
        (query: string, filters?: any) => service.search(query, filters),
        {
          context: `${config.entityName} Search Handler`,
          operation: `Search ${config.entityName}s`,
          requiredParams: ['query']
        }
      );
      registeredEvents.push(searchEvent);
    }

    if (registeredEvents.length > 0) {
      logger.info(`Registered ${config.entityName} search handlers:`, registeredEvents);
    }

    return registeredEvents;
  }
}

/**
 * Specific factory for Contact handlers with extended functionality
 */
export class ContactHandlerFactory extends HandlerFactory {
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
        (contactId: string, method: any) => service.addContactMethod(contactId, method),
        {
          context: 'Contact Method Handler',
          operation: 'Add Contact Method',
          requiredParams: ['contactId', 'method']
        }
      );
      registeredEvents.push(addMethodEvent);
    }

    if (typeof service.getContactMethods === 'function') {
      const getMethodsEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:getContactMethods`,
        (contactId: string, methodType?: string) => service.getContactMethods(contactId, methodType),
        {
          context: 'Contact Method Handler',
          operation: 'Get Contact Methods',
          requiredParams: ['contactId']
        }
      );
      registeredEvents.push(getMethodsEvent);
    }

    if (typeof service.updateContactMethod === 'function') {
      const updateMethodEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:updateContactMethod`,
        (methodId: string, updates: any) => service.updateContactMethod(methodId, updates),
        {
          context: 'Contact Method Handler',
          operation: 'Update Contact Method',
          requiredParams: ['methodId', 'updates']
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
          requiredParams: ['methodId']
        }
      );
      registeredEvents.push(removeMethodEvent);
    }

    // Address handlers
    if (typeof service.addContactAddress === 'function') {
      const addAddressEvent = this.createCustomHandler(
        ipcMain,
        `${eventPrefix}:addContactAddress`,
        (contactId: string, addressData: any) => service.addContactAddress(contactId, addressData),
        {
          context: 'Contact Address Handler',
          operation: 'Add Contact Address',
          requiredParams: ['contactId', 'addressData']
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
          requiredParams: ['id']
        }
      );
      registeredEvents.push(updateLastContactedEvent);
    }

    if (registeredEvents.length > 0) {
      logger.info('Registered contact-specific handlers:', registeredEvents);
    }

    return registeredEvents;
  }
}

export default HandlerFactory;