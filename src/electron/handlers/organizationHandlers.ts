/**
 * Organization management IPC handlers - Factory Pattern Implementation
 * Handles all IPC requests related to organizations using the standardized HandlerFactory
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Services } from '../../types/serviceManager';
import { Organization } from '../../types/database';
import { HandlerFactory, EntityConfig } from './HandlerFactory';
import { OrganizationService, ServiceResult } from '../../types/services';

interface ExtendedOrganizationService extends OrganizationService {
  search?: (query: string, filters?: any) => Promise<Organization[]>;
}

/**
 * Organization validation functions
 */
const validateOrganizationCreate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // Require at least name
  if (!data.name || typeof data.name !== 'string') return false;
  
  return true;
};

const validateOrganizationUpdate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // At least one field must be provided for update
  const updateableFields = [
    'name', 'industry', 'size', 'location', 'website', 
    'linkedin', 'description'
  ];
  
  return updateableFields.some(field => field in data);
};

export const ORG_EVENTS = {
  CREATE: 'organization:create',
  UPDATE: 'organization:update',
  DELETE: 'organization:delete',
  GET_ALL: 'organization:getAll',
  GET_BY_ID: 'organization:getById',
  GET_BY_USER: 'organization:getByUser',
  SEARCH: 'organization:search'
};

/**
 * Register organization-related IPC handlers using HandlerFactory pattern
 */
export function registerOrganizationHandlers(ipcMain: IpcMain, services: Services): string[] {
  if (!services.organizationService) {
    throw new Error('Organization service not initialized');
  }

  const organizationService = services.organizationService as ExtendedOrganizationService;
  const registeredEvents: string[] = [];

  try {
    // Configuration for organization entity
    const organizationConfig: EntityConfig = {
      entityName: 'Organization',
      eventPrefix: 'organization',
      requiredCreateFields: ['name'],
      validateCreate: validateOrganizationCreate,
      validateUpdate: validateOrganizationUpdate
    };

    // Create standard CRUD handlers
    const crudEvents = HandlerFactory.createCrudHandlers<Organization>(
      ipcMain,
      organizationService,
      organizationConfig
    );
    registeredEvents.push(...crudEvents);

    // Create search handlers if search method is available
    const searchEvents = HandlerFactory.createSearchHandler(
      ipcMain,
      organizationService,
      organizationConfig
    );
    registeredEvents.push(...searchEvents);

    // Create additional custom handlers for legacy compatibility

    // GET_BY_USER handler
    const getByUserEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      ORG_EVENTS.GET_BY_USER,
      (userId: string, filters?: any) => {
        const userFilters = { ...filters, user_id: userId };
        return organizationService.getAll(userFilters);
      },
      {
        context: 'Organization Handler',
        operation: 'Get Organizations By User',
        requiredParams: ['userId']
      }
    );
    registeredEvents.push(getByUserEvent);

    logger.info('Organization handlers registered successfully using factory pattern:', {
      totalEvents: registeredEvents.length,
      events: registeredEvents
    });

    return registeredEvents;

  } catch (error) {
    const err = error as Error;
    logger.error('Failed to register organization handlers:', { 
      error: err.message, 
      stack: err.stack 
    });
    throw error;
  }
}

export default registerOrganizationHandlers;