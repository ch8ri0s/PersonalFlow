/**
 * Contact management IPC handlers - Factory Pattern Implementation
 * Handles all IPC requests related to contacts using the standardized HandlerFactory
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ContactService, ServiceResult, ContactFilter } from '../../types/services';
import { IpcEvents } from '../../types/ipc';
import { Services } from '../../types/serviceManager';
import { HandlerFactory, ContactHandlerFactory, EntityConfig } from './HandlerFactory';
import {
  withErrorHandling,
  withServiceCall,
  validateRequiredParams,
  validateParamTypes,
  createSuccessResult,
  createErrorResult,
  createEmptyArrayResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';

interface ContactUpdateData {
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string;
  company?: string;
  job_title?: string;
  notes?: string[];
  linkedin?: string;
  twitter?: string;
  website?: string;
  description?: string;
  tags?: string[];
  updated_at?: string | number;
  [key: string]: any;
}

// Extended ContactService interface to include missing methods
interface ExtendedContactService extends ContactService {
  addTag: (id: string, tag: string) => Promise<any>;
  removeTag: (id: string, tag: string) => Promise<any>;
  getContactTags: (id: string) => Promise<string[]>;
  updateLastContacted: (id: string, date?: string) => Promise<any>;
  update: (id: string, data: Partial<Contact>) => Promise<ServiceResult<Contact>>;
  addContactAddress: (contactId: string, addressData: any) => Promise<any>;
  updateContactAddress: (addressId: string, updates: any) => Promise<any>;
  removeContactAddress: (addressId: string) => Promise<any>;
  getContactAddresses: (contactId: string) => Promise<any>;
  addContactMethod: (contactId: string, method: any) => Promise<ServiceResult<string>>;
  getContactMethods: (contactId: string, methodType?: string) => Promise<ServiceResult<any[]>>;
  updateContactMethod: (methodId: string, updates: any) => Promise<ServiceResult<boolean>>;
  removeContactMethod: (methodId: string) => Promise<ServiceResult<boolean>>;
}

// Validate and transform contact data
function validateAndTransformContactData(data: unknown): Partial<Contact> | null {
  // First, just log the raw input
  logger.debug('Raw input to validateAndTransformContactData:', {
    data: JSON.stringify(data),
    type: typeof data,
    isNull: data === null,
    isArray: Array.isArray(data)
  });

  // Handle basic validation
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    logger.debug('Data is not a valid object');
    return null;
  }

  // Try to safely access properties
  try {
    const record = data as Record<string, any>;
    const keys = Object.keys(record);
    logger.debug('Data keys:', keys);

    // Accept any data as long as it has at least one field and is an object
    // Don't filter by allowed fields - this may be causing issues
    if (keys.length === 0) {
      logger.debug('Data has no keys');
      return null;
    }

    // Convert to a simple record with only primitive values
    const result: Partial<Contact> = {};
    
    // Whitelist of valid fields
    const validFields = [
      'first_name', 'last_name', 'email', 'phone', 'company', 
      'job_title', 'notes', 'description', 'linkedin', 
      'twitter', 'website', 'updated_at'
    ];
    
    for (const key of validFields) {
      if (key in record && (
        typeof record[key] === 'string' || 
        typeof record[key] === 'number' || 
        record[key] === null ||
        record[key] === undefined
      )) {
        result[key as keyof Contact] = record[key];
      }
    }
    
    logger.debug('Filtered data:', {
      keysFound: Object.keys(result),
      result: JSON.stringify(result)
    });
    
    return Object.keys(result).length > 0 ? result : null;
  } catch (err) {
    const error = err as Error;
    logger.error('Error in validateAndTransformContactData:', { message: error.message, stack: error.stack });
    return null;
  }
}

/**
 * Transform frontend contact data to backend format
 */
const transformContactData = (data: any): any => {
  const transformed = { ...data };
  
  // Handle emails array - first email becomes primary
  if (data.emails && Array.isArray(data.emails) && data.emails.length > 0) {
    transformed.email = data.emails[0];
  }
  
  // Handle phones array - first phone becomes primary
  if (data.phones && Array.isArray(data.phones) && data.phones.length > 0) {
    transformed.phone = data.phones[0];
  }
  
  // Handle description/notes field mapping
  if (data.description !== undefined) {
    transformed.notes = data.description;
    delete transformed.description;
  }
  
  // Handle LinkedIn field mapping
  if (data.linkedin_link !== undefined) {
    transformed.linkedin = data.linkedin_link;
    delete transformed.linkedin_link;
  }
  
  return transformed;
};

/**
 * Contact validation functions
 */
const validateContactCreate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // Require at least first_name and last_name
  if (!data.first_name || typeof data.first_name !== 'string') return false;
  if (!data.last_name || typeof data.last_name !== 'string') return false;
  
  return true;
};

const validateContactUpdate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // At least one field must be provided for update
  const updateableFields = [
    'first_name', 'last_name', 'email', 'phone', 'company',
    'job_title', 'notes', 'linkedin', 'twitter', 'website'
  ];
  
  return updateableFields.some(field => field in data);
};

export const CONTACT_EVENTS = {
  CREATE: 'contact:create',
  UPDATE: 'contact:update',
  DELETE: 'contact:delete',
  GET_ALL: 'contact:getAll',
  GET_RECENT: 'contact:getRecent',
  GET_BY_ID: 'contact:getById',
  GET_BY_USER: 'contact:getByUser',
  GET_BY_ORG: 'contact:getByOrg',
  SEARCH: 'contact:search',
  ADD_TAG: 'contact:addTag',
  REMOVE_TAG: 'contact:removeTag',
  GET_TAGS: 'contact:getTags',
  UPDATE_TAGS: 'contact:updateTags',
  UPDATE_LAST_CONTACTED: 'contact:updateLastContacted',
  IMPORT: 'contact:import',
  EXPORT: 'contact:export',
  // Contact method events
  ADD_CONTACT_METHOD: 'contact:addContactMethod',
  GET_CONTACT_METHODS: 'contact:getContactMethods',
  UPDATE_CONTACT_METHOD: 'contact:updateContactMethod',
  REMOVE_CONTACT_METHOD: 'contact:removeContactMethod',
  // Address events  
  ADD_CONTACT_ADDRESS: 'contact:addContactAddress',
  UPDATE_CONTACT_ADDRESS: 'contact:updateContactAddress',
  REMOVE_CONTACT_ADDRESS: 'contact:removeContactAddress',
  GET_CONTACT_ADDRESSES: 'contact:getContactAddresses'
};

/**
 * Register contact-related IPC handlers using HandlerFactory pattern
 */
export function registerContactHandlers(ipcMain: IpcMain, services: Services): string[] {
  const registeredEvents: string[] = [];
  const { contactService } = services;

  if (!contactService) {
    throw new Error('Contact service is required');
  }

  const extendedContactService = contactService as ExtendedContactService;

  try {
    // Configuration for contact entity
    const contactConfig: EntityConfig = {
      entityName: 'Contact',
      eventPrefix: 'contact',
      requiredCreateFields: ['first_name', 'last_name'],
      validateCreate: validateContactCreate,
      validateUpdate: validateContactUpdate
    };

    // Override the default create handler to handle data transformation
    ipcMain.handle(CONTACT_EVENTS.CREATE, withErrorHandling(async (event, data: any) => {
      logger.info('Contact create handler - raw data:', data);
      
      // Transform frontend data format to backend format
      const transformedData = transformContactData(data);
      logger.info('Contact create handler - transformed data:', transformedData);
      
      // Validate the transformed data
      if (!validateContactCreate(transformedData)) {
        return createErrorResult(
          'Invalid contact data - first_name and last_name are required',
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Creation'
        );
      }
      
      // Create the contact with the primary email/phone
      const result = await extendedContactService.create(transformedData);
      
      if (result.success && result.data) {
        // Handle additional emails and phones after contact creation
        try {
          const contactId = result.data.id;
          
          // Add additional emails (skip first one as it's already primary)
          if (data.emails && Array.isArray(data.emails)) {
            for (let i = 1; i < data.emails.length; i++) {
              await extendedContactService.addContactMethod(contactId, {
                method_type: 'email',
                subtype: 'work',
                value: data.emails[i],
                is_primary: false
              });
            }
          }
          
          // Add additional phones (skip first one as it's already primary)
          if (data.phones && Array.isArray(data.phones)) {
            for (let i = 1; i < data.phones.length; i++) {
              await extendedContactService.addContactMethod(contactId, {
                method_type: 'phone',
                subtype: 'work',
                value: data.phones[i],
                is_primary: false
              });
            }
          }
          
          // Add meeting IDs if provided
          if (data.meeting_ids && Array.isArray(data.meeting_ids)) {
            for (let i = 0; i < data.meeting_ids.length; i++) {
              const meeting = data.meeting_ids[i];
              await extendedContactService.addContactMethod(contactId, {
                method_type: 'meeting',
                subtype: meeting.platform || 'zoom',
                value: meeting.meeting_id,
                is_primary: i === 0
              });
            }
          }
        } catch (methodError) {
          logger.error('Error adding contact methods after creation:', methodError);
          // Don't fail the whole operation if contact methods fail
        }
      }
      
      return result;
    }, {
      context: 'Contact Handler',
      operation: 'Create Contact'
    }));
    registeredEvents.push(CONTACT_EVENTS.CREATE);
    
    // Manually register the remaining CRUD handlers (excluding create which we've overridden)
    // GET_ALL handler
    ipcMain.handle(CONTACT_EVENTS.GET_ALL, withErrorHandling(async (event, filters?: ContactFilter) => {
      logger.debug('Getting all contacts with filters:', filters);
      const contacts = await extendedContactService.getAll(filters);
      return createSuccessResult(contacts);
    }, {
      context: 'Contact Handler',
      operation: 'Get All Contacts'
    }));
    registeredEvents.push(CONTACT_EVENTS.GET_ALL);
    
    // GET_BY_ID handler
    ipcMain.handle(CONTACT_EVENTS.GET_BY_ID, withErrorHandling(async (event, id: string) => {
      const validation = validateRequiredParams({ id }, ['id']);
      if (validation) return validation;
      
      logger.debug('Getting contact by ID:', id);
      const contact = await extendedContactService.getById(id);
      
      if (contact) {
        return createSuccessResult(contact);
      } else {
        return createErrorResult('Contact not found', IpcErrorCode.NOT_FOUND, 'Get Contact By ID');
      }
    }, {
      context: 'Contact Handler',
      operation: 'Get Contact By ID'
    }));
    registeredEvents.push(CONTACT_EVENTS.GET_BY_ID);
    
    // UPDATE handler
    ipcMain.handle(CONTACT_EVENTS.UPDATE, withErrorHandling(async (event, id: string, data: Partial<Contact>) => {
      const validation = validateRequiredParams({ id, data }, ['id', 'data']);
      if (validation) return validation;
      
      logger.info('Updating contact:', { id, data });
      return await extendedContactService.update(id, data);
    }, {
      context: 'Contact Handler',
      operation: 'Update Contact'
    }));
    registeredEvents.push(CONTACT_EVENTS.UPDATE);
    
    // DELETE handler
    ipcMain.handle(CONTACT_EVENTS.DELETE, withErrorHandling(async (event, id: string) => {
      const validation = validateRequiredParams({ id }, ['id']);
      if (validation) return validation;
      
      logger.info('Deleting contact:', id);
      return await extendedContactService.delete(id);
    }, {
      context: 'Contact Handler',
      operation: 'Delete Contact'
    }));
    registeredEvents.push(CONTACT_EVENTS.DELETE);

    // Create tag management handlers
    const tagEvents = HandlerFactory.createTagHandlers(
      ipcMain,
      extendedContactService,
      contactConfig
    );
    registeredEvents.push(...tagEvents);

    // Create search handlers
    const searchEvents = HandlerFactory.createSearchHandler(
      ipcMain,
      extendedContactService,
      contactConfig
    );
    registeredEvents.push(...searchEvents);

    // Create contact-specific handlers
    const contactSpecificEvents = ContactHandlerFactory.createContactSpecificHandlers(
      ipcMain,
      extendedContactService,
      'contact'
    );
    registeredEvents.push(...contactSpecificEvents);

    // Create additional custom handlers for legacy compatibility
    
    // GET_BY_USER handler
    const getByUserEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      CONTACT_EVENTS.GET_BY_USER,
      (userId: string, filters?: ContactFilter) => {
        const userFilters = { ...filters, user_id: userId };
        return extendedContactService.getAll(userFilters);
      },
      {
        context: 'Contact Handler',
        operation: 'Get Contacts By User',
        requiredParams: ['userId']
      }
    );
    registeredEvents.push(getByUserEvent);

    // GET_BY_ORG handler  
    const getByOrgEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      CONTACT_EVENTS.GET_BY_ORG,
      (orgId: string, filters?: ContactFilter) => {
        const orgFilters = { ...filters, org_id: orgId };
        return extendedContactService.getAll(orgFilters);
      },
      {
        context: 'Contact Handler',
        operation: 'Get Contacts By Organization',
        requiredParams: ['orgId']
      }
    );
    registeredEvents.push(getByOrgEvent);

    // GET_RECENT handler
    const getRecentEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      CONTACT_EVENTS.GET_RECENT,
      (limit: number = 10, filters?: ContactFilter) => {
        const recentFilters: ContactFilter = { 
          ...filters, 
          sort: 'updated_at', 
          order: 'DESC' as const, 
          limit 
        };
        return extendedContactService.getAll(recentFilters);
      },
      {
        context: 'Contact Handler',
        operation: 'Get Recent Contacts'
      }
    );
    registeredEvents.push(getRecentEvent);

    // IMPORT handler - Custom implementation for bulk operations
    ipcMain.handle(CONTACT_EVENTS.IMPORT, withErrorHandling(async (event, contactsData: Partial<Contact>[]) => {
      const validation = validateRequiredParams({ contactsData }, ['contactsData']);
      if (validation) return validation;

      if (!Array.isArray(contactsData)) {
        return createErrorResult(
          'contactsData must be an array',
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Import'
        );
      }

      logger.info(`Importing ${contactsData.length} contacts`);

      const results: any[] = [];
      const errors: string[] = [];

      for (let i = 0; i < contactsData.length; i++) {
        try {
          const contactData = validateAndTransformContactData(contactsData[i]);
          if (!contactData) {
            errors.push(`Invalid contact data at index ${i}`);
            continue;
          }

          if (!validateContactCreate(contactData)) {
            errors.push(`Contact at index ${i} missing required fields (first_name, last_name)`);
            continue;
          }

          const result = await extendedContactService.create(contactData);
          if (result.success) {
            results.push(result.data);
          } else {
            errors.push(`Failed to create contact at index ${i}: ${result.error}`);
          }
        } catch (error) {
          const err = error as Error;
          errors.push(`Error importing contact at index ${i}: ${err.message}`);
        }
      }

      return createSuccessResult({
        imported: results,
        errors: errors,
        total: contactsData.length,
        successful: results.length,
        failed: errors.length
      });
    }, { 
      context: 'Contact Handler', 
      operation: 'Import Contacts' 
    }));
    registeredEvents.push(CONTACT_EVENTS.IMPORT);

    // EXPORT handler
    const exportEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      CONTACT_EVENTS.EXPORT,
      (filters?: ContactFilter, format: string = 'json') => {
        logger.info('Exporting contacts', { filters, format });
        return extendedContactService.getAll(filters);
      },
      {
        context: 'Contact Handler',
        operation: 'Export Contacts'
      }
    );
    registeredEvents.push(exportEvent);

    // DUPLICATE DETECTION handlers
    // Find duplicates for a specific contact or all contacts
    ipcMain.handle('contact:findDuplicates', withErrorHandling(async (event, contactId?: string) => {
      return await withServiceCall(
        'ContactService',
        extendedContactService,
        async () => {
          // Mock implementation - in real app this would use AI/fuzzy matching
          const duplicates = await findDuplicateContacts(extendedContactService, contactId);
          return createSuccessResult(duplicates);
        },
        { operation: 'find duplicate contacts' }
      );
    }, { context: 'Contact Handler', operation: 'Find Duplicates' }));
    registeredEvents.push('contact:findDuplicates');

    // Scan all contacts for duplicates
    ipcMain.handle('contact:scanDuplicates', withErrorHandling(async (_event) => {
      return await withServiceCall(
        'ContactService',
        extendedContactService,
        async () => {
          const duplicates = await scanAllDuplicates(extendedContactService);
          return createSuccessResult(duplicates);
        },
        { operation: 'scan all duplicates' }
      );
    }, { context: 'Contact Handler', operation: 'Scan Duplicates' }));
    registeredEvents.push('contact:scanDuplicates');

    // Get merge preview for duplicate contacts
    ipcMain.handle('contact:getMergePreview', withErrorHandling(async (event, duplicateId: string) => {
      const validation = validateRequiredParams({ duplicateId }, ['duplicateId']);
      if (validation) return validation;

      return await withServiceCall(
        'ContactService',
        extendedContactService,
        async () => {
          const mergeData = await getMergePreview(extendedContactService, duplicateId);
          return createSuccessResult(mergeData);
        },
        { operation: 'get merge preview' }
      );
    }, { context: 'Contact Handler', operation: 'Get Merge Preview' }));
    registeredEvents.push('contact:getMergePreview');

    // Merge duplicate contacts
    ipcMain.handle('contact:mergeDuplicate', withErrorHandling(async (event, data: { duplicateId: string, customMerge?: any }) => {
      const validation = validateRequiredParams(data, ['duplicateId']);
      if (validation) return validation;

      return await withServiceCall(
        'ContactService',
        extendedContactService,
        async () => {
          const result = await mergeDuplicateContacts(extendedContactService, data.duplicateId, data.customMerge);
          return createSuccessResult(result);
        },
        { operation: 'merge duplicate contacts' }
      );
    }, { context: 'Contact Handler', operation: 'Merge Duplicate' }));
    registeredEvents.push('contact:mergeDuplicate');

    logger.info('Contact handlers registered successfully using factory pattern:', {
      totalEvents: registeredEvents.length,
      events: registeredEvents
    });

    return registeredEvents;

  } catch (error) {
    const err = error as Error;
    logger.error('Failed to register contact handlers:', { 
      error: err.message, 
      stack: err.stack 
    });
    throw error;
  }
}

// Helper functions for duplicate detection
async function findDuplicateContacts(contactService: ExtendedContactService, contactId?: string) {
  try {
    // Mock implementation - generates sample duplicate data
    const duplicates = [
      {
        id: 'dup-1',
        name: 'John Doe',
        email: 'john.doe@example.com',
        company: 'Example Corp',
        confidence: 95,
        conflictFields: ['phone', 'company'],
        mergePreview: {
          primaryContact: {
            id: 'contact-1',
            name: 'John Doe',
            email: 'john.doe@example.com',
            phone: '+1-555-0123',
            company: 'Example Corp',
            created_at: '2023-01-01T00:00:00Z',
            updated_at: '2023-06-01T00:00:00Z'
          },
          duplicateContact: {
            id: 'contact-2',
            name: 'John Doe',
            email: 'john.doe@example.com',
            phone: '+1-555-0124',
            company: 'Example Corporation',
            created_at: '2023-03-01T00:00:00Z',
            updated_at: '2023-07-01T00:00:00Z'
          },
          suggestedMerge: {
            name: 'John Doe',
            email: 'john.doe@example.com',
            phone: '+1-555-0123',
            company: 'Example Corporation',
            keepHistory: true
          }
        }
      }
    ];

    // Filter by contactId if provided
    if (contactId) {
      return duplicates.filter(dup => 
        dup.mergePreview.primaryContact.id === contactId || 
        dup.mergePreview.duplicateContact.id === contactId
      );
    }

    return duplicates;
  } catch (error) {
    logger.error('Error finding duplicate contacts:', error);
    return [];
  }
}

async function scanAllDuplicates(contactService: ExtendedContactService) {
  try {
    // This would implement a full duplicate scan algorithm
    // For now, return the same mock data
    return await findDuplicateContacts(contactService);
  } catch (error) {
    logger.error('Error scanning for duplicates:', error);
    return [];
  }
}

async function getMergePreview(contactService: ExtendedContactService, duplicateId: string) {
  try {
    // Find the duplicate by ID
    const duplicates = await findDuplicateContacts(contactService);
    const duplicate = duplicates.find(dup => dup.id === duplicateId);
    
    if (!duplicate) {
      throw new Error(`Duplicate with ID ${duplicateId} not found`);
    }

    return {
      id: duplicate.id,
      primaryContact: duplicate.mergePreview.primaryContact,
      duplicateContact: duplicate.mergePreview.duplicateContact,
      suggestedMerge: duplicate.mergePreview.suggestedMerge,
      conflictFields: duplicate.conflictFields,
      confidence: duplicate.confidence
    };
  } catch (error) {
    logger.error('Error getting merge preview:', error);
    throw error;
  }
}

async function mergeDuplicateContacts(contactService: ExtendedContactService, duplicateId: string, customMerge?: any) {
  try {
    // Get the merge preview
    const mergeData = await getMergePreview(contactService, duplicateId);
    
    // Use custom merge data if provided, otherwise use suggested merge
    const finalMergeData = customMerge || mergeData.suggestedMerge;
    
    // Update the primary contact with merged data
    const updateResult = await contactService.update(mergeData.primaryContact.id, finalMergeData);
    
    if (!updateResult.success) {
      throw new Error(`Failed to update primary contact: ${updateResult.error}`);
    }

    // Delete the duplicate contact
    const deleteResult = await contactService.delete(mergeData.duplicateContact.id);
    
    if (!deleteResult.success) {
      throw new Error(`Failed to delete duplicate contact: ${deleteResult.error}`);
    }

    logger.info(`Successfully merged contacts ${mergeData.primaryContact.id} and ${mergeData.duplicateContact.id}`);
    
    return {
      success: true,
      primaryContactId: mergeData.primaryContact.id,
      deletedContactId: mergeData.duplicateContact.id,
      mergedData: finalMergeData
    };
  } catch (error) {
    logger.error('Error merging duplicate contacts:', error);
    throw error;
  }
}

export default registerContactHandlers;