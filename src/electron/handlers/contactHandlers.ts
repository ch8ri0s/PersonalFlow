/**
 * Contact management IPC handlers - Factory Pattern Implementation
 * Handles all IPC requests related to contacts using the standardized HandlerFactory
 */
import { IpcMain } from 'electron';
import { logger } from '../../utils/logger';
import { Contact } from '../../types/database';
import { ContactService as ContactServiceInterface, ServiceResult, ContactFilter } from '../../types/services';
import { IpcEvents } from '../../types/ipc';
import { Services } from '../../types/serviceManager';
import { UnifiedHandlerFactory as HandlerFactory, UnifiedHandlerFactory, EntityConfig } from './UnifiedHandlerFactory';
import { ContactValidationService } from '../../services/contact/ContactValidationService';
import {
  withErrorHandling,
  withServiceCall,
  validateRequiredParams,
  validateParamTypes,
  createSuccessResult,
  createErrorResult,
  IpcErrorCode
} from '../../utils/ipcErrorHandler';
import {
  sanitizeContactForLog,
  sanitizeFormDataForLog
} from '../../utils/piiSanitizer';
import {
  validateContact,
  validateFileUpload,
  ValidationResult
} from '../../utils/validation';
import {
  rateLimiterManager,
  createRateLimitMiddleware,
  RATE_LIMIT_CONFIGS
} from '../../utils/rateLimiter';
import { logError } from '../../utils/logger';
import ContactService from '../../services/ContactService';
import {
  validateAndTransformContactData,
  transformContactData,
  validateContactCreate,
  validateContactUpdate,
  validateContactSearch
} from '../../utils/contactHandlerUtils';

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
interface ExtendedContactService extends ContactServiceInterface {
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
  // Add missing import method
  import: (filePath: string, fileType: string, options?: any) => Promise<ServiceResult<any>>;
  // Contact intelligence methods
  findDuplicates: (contactId?: string) => Promise<any[]>;
  getMergePreview: (contactIds: string[]) => Promise<any>;
  mergeDuplicateContacts: (primaryContactId: string, duplicateContactIds: string[]) => Promise<any>;
}

// Initialize rate limiters for contact operations
rateLimiterManager.initializePredefinedLimiters();

// Rate limiting middleware for different operations
const contactOperationsRateLimit = createRateLimitMiddleware('contact_operations');
const contactCreationRateLimit = createRateLimitMiddleware('contact_creation');
const searchOperationsRateLimit = createRateLimitMiddleware('search_operations');

// Helper functions moved to src/utils/contactHandlerUtils.ts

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
 * Register contact-related IPC handlers using factory pattern
 * All handlers now use UnifiedHandlerFactory for consistency and maintainability
 */
export async function registerContactHandlers(ipcMain: IpcMain, services: Services): Promise<string[]> {
  const registeredEvents: string[] = [];
  const { contactService } = services;

  if (!contactService) {
    throw new Error('Contact service is required');
  }

  const extendedContactService = contactService as ExtendedContactService;

  try {
    // Enhanced Configuration for contact entity with middleware support
    const contactCrudConfig: EntityConfig = {
      entityName: 'Contact',
      eventPrefix: 'contact',
      requiredCreateFields: ['first_name', 'last_name'],
      validateCreate: (data) => validateContact(transformContactData(data)).isValid,
      validateUpdate: (data) => validateContactUpdate(data),
      service: extendedContactService,
      enableMetrics: true,
      middleware: [
        // Rate limiting middleware for create operations
        async (context, next) => {
          if (context.operation === 'create') {
            const rateLimitResult = rateLimiterManager.checkLimit('contact_creation', { userId: 'default' });
            if (!rateLimitResult.allowed) {
              throw new Error(`Rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds before creating another contact.`);
            }
            const result = await next();
            rateLimiterManager.recordResult('contact_creation', { userId: 'default' }, result.success !== false);
            return result;
          } else {
            const rateLimitResult = rateLimiterManager.checkLimit('contact_operations', { userId: 'default' });
            if (!rateLimitResult.allowed) {
              throw new Error(`Rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`);
            }
            const result = await next();
            rateLimiterManager.recordResult('contact_operations', { userId: 'default' }, result.success !== false);
            return result;
          }
        },
        // Data transformation middleware
        async (context, next) => {
          if (context.operation === 'create' || context.operation === 'update') {
            const [data] = context.args;
            if (data) {
              context.args[0] = transformContactData(data);
            }
          }
          return await next();
        },
        // Logging middleware
        async (context, next) => {
          const startTime = Date.now();
          logger.info(`Contact ${context.operation} started`, { entityName: context.entityName });
          try {
            const result = await next();
            const duration = Date.now() - startTime;
            logger.info(`Contact ${context.operation} completed successfully`, { 
              entityName: context.entityName, 
              duration: `${duration}ms` 
            });
            return result;
          } catch (error) {
            const duration = Date.now() - startTime;
            logger.error(`Contact ${context.operation} failed`, { 
              entityName: context.entityName, 
              duration: `${duration}ms`,
              error: error instanceof Error ? error.message : 'Unknown error'
            });
            throw error;
          }
        }
      ]
    };

    // ==========================================
    // 1. CORE CRUD OPERATIONS (Factory Pattern)
    // ==========================================
    const crudEvents = UnifiedHandlerFactory.createCrudHandlers(
      ipcMain,
      extendedContactService,
      contactCrudConfig
    );
    registeredEvents.push(...crudEvents);

    // ==========================================
    // 2. SEARCH AND FILTERING (Factory Pattern)
    // ==========================================
    const searchEvents = HandlerFactory.createSearchHandler(
      ipcMain,
      extendedContactService,
      contactCrudConfig
    );
    registeredEvents.push(...searchEvents);

    // ==========================================
    // 3. TAG MANAGEMENT (Factory Pattern)
    // ==========================================
    const tagEvents = HandlerFactory.createTagHandlers(
      ipcMain,
      extendedContactService,
      contactCrudConfig
    );
    registeredEvents.push(...tagEvents);

    // ==========================================
    // 4. CONTACT-SPECIFIC HANDLERS (Factory Pattern)
    // ==========================================
    const contactSpecificEvents = UnifiedHandlerFactory.createContactSpecificHandlers(
      ipcMain,
      extendedContactService,
      'contact'
    );
    registeredEvents.push(...contactSpecificEvents);

    // ==========================================
    // 5. ADDITIONAL CUSTOM HANDLERS (Factory Pattern)
    // ==========================================
    
    // GET_BY_USER and GET_BY_ORG handlers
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

    // GET_RECENT handler (Custom logic needed)
    const getRecentEvent = UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      CONTACT_EVENTS.GET_RECENT,
      async (limit: number = 10, filters?: ContactFilter) => {
        // Apply rate limiting for contact operations
        const rateLimitResult = rateLimiterManager.checkLimit('contact_operations', { userId: 'default' });
        
        if (!rateLimitResult.allowed) {
          throw new Error(`Rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`);
        }

        // Get recent contacts ordered by updated_at DESC, limited by count
        const recentFilters: ContactFilter = { 
          ...filters, 
          sort: 'updated_at', 
          order: 'DESC' as const, 
          limit: Math.max(1, Math.min(limit, 50)) // Limit between 1-50
        };
        const contacts = await extendedContactService.getAll(recentFilters);
        
        rateLimiterManager.recordResult('contact_operations', { userId: 'default' }, true);
        
        logger.info('Recent contacts retrieved:', {
          requestedLimit: limit,
          actualReturned: contacts.length
        });
        
        return contacts;
      },
      {
        context: 'Contact Handler',
        operation: 'Get Recent Contacts'
      }
    );
    registeredEvents.push(getRecentEvent);

    // ==========================================
    // 6. IMPORT/EXPORT OPERATIONS (Factory Pattern)
    // ==========================================
    const importEvent = UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      CONTACT_EVENTS.IMPORT,
      async (importData: { filePath: string; fileType: string; options?: any }) => {
        // Apply rate limiting for import operations
        const rateLimitResult = rateLimiterManager.checkLimit('csv_import', { userId: 'default' });
        
        if (!rateLimitResult.allowed) {
          throw new Error(`Import rate limit exceeded. Please wait ${Math.ceil((rateLimitResult.retryAfter || 900) / 60)} minutes before importing again.`);
        }

        const { filePath, fileType, options } = importData;
        
        if (!filePath || !fileType) {
          rateLimiterManager.recordResult('csv_import', { userId: 'default' }, false);
          throw new Error('File path and type are required for import');
        }

        // Enhanced file validation
        try {
          const fs = require('fs');
          const path = require('path');
          
          const fileStats = await fs.promises.stat(filePath);
          const fileValidation = validateFileUpload({
            name: path.basename(filePath),
            size: fileStats.size,
            type: fileType
          });

          if (!fileValidation.isValid) {
            rateLimiterManager.recordResult('csv_import', { userId: 'default' }, false);
            throw new Error(`File validation failed: ${fileValidation.errors.join('; ')}`);
          }

          logger.info('File validation passed for import:', {
            fileName: path.basename(filePath),
            fileSize: fileStats.size,
            fileType: fileType,
            isSecure: fileValidation.fileInfo?.isSecure
          });

        } catch (fileError) {
          rateLimiterManager.recordResult('csv_import', { userId: 'default' }, false);
          throw new Error('Failed to validate import file');
        }

        try {
          // Process the import with rate limiting
          const result = await extendedContactService.import(filePath, fileType, options);
          rateLimiterManager.recordResult('csv_import', { userId: 'default' }, result.success);
          
          logger.info('Contact import completed:', {
            success: result.success,
            filePath: filePath,
            recordsImported: result.data?.importedCount || 0
          });
          
          return result;
        } catch (error) {
          rateLimiterManager.recordResult('csv_import', { userId: 'default' }, false);
          throw error;
        }
      },
      {
        context: 'Contact Handler',
        operation: 'Import Contacts',
        requiredParams: ['importData']
      }
    );
    registeredEvents.push(importEvent);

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

    // ==========================================
    // 7. INTELLIGENCE OPERATIONS (Factory Pattern)
    // ==========================================
    const findDuplicatesEvent = UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'contact:findDuplicates',
      async (contactId?: string) => {
        logger.info('🔍 [HANDLER] Received findDuplicates request', { 
          contactId, 
          timestamp: new Date().toISOString()
        });
        
        logger.info('🚀 [HANDLER] Invoking ContactIntelligenceService.findDuplicates', { contactId });
        const duplicates = await extendedContactService.findDuplicates(contactId);
        
        logger.info('✅ [HANDLER] ContactIntelligenceService.findDuplicates completed', { 
          duplicatesFound: duplicates.length,
          contactId 
        });
        
        return duplicates;
      },
      {
        context: 'Contact Handler',
        operation: 'Find Duplicates'
      }
    );
    registeredEvents.push(findDuplicatesEvent);

    const scanDuplicatesEvent = UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'contact:scanDuplicates',
      async () => {
        logger.info('🔄 [HANDLER] Received scanDuplicates request (full database scan)', { 
          timestamp: new Date().toISOString()
        });
        
        logger.info('🚀 [HANDLER] Invoking ContactIntelligenceService.findDuplicates for full scan');
        const startTime = Date.now();
        const duplicates = await extendedContactService.findDuplicates();
        const endTime = Date.now();
        
        logger.info('✅ [HANDLER] Full duplicate scan completed', { 
          duplicatesFound: duplicates.length,
          executionTimeMs: endTime - startTime,
          executionTimeSec: ((endTime - startTime) / 1000).toFixed(2)
        });
        
        return duplicates;
      },
      {
        context: 'Contact Handler',
        operation: 'Scan Duplicates'
      }
    );
    registeredEvents.push(scanDuplicatesEvent);

    const getMergePreviewEvent = UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'contact:getMergePreview',
      async (duplicateId: string) => {
        const mergeData = await extendedContactService.getMergePreview([duplicateId]);
        return mergeData;
      },
      {
        context: 'Contact Handler',
        operation: 'Get Merge Preview',
        requiredParams: ['duplicateId']
      }
    );
    registeredEvents.push(getMergePreviewEvent);

    const mergeDuplicateEvent = UnifiedHandlerFactory.createCustomHandler(
      ipcMain,
      'contact:mergeDuplicate',
      async (data: { duplicateId: string, customMerge?: any }) => {
        const result = await extendedContactService.mergeDuplicateContacts(data.duplicateId, data.customMerge);
        return result;
      },
      {
        context: 'Contact Handler',
        operation: 'Merge Duplicate',
        requiredParams: ['data']
      }
    );
    registeredEvents.push(mergeDuplicateEvent);


    // GET_RECENT handler is already registered above using HandlerFactory.createCustomHandler

    // Note: Search handler is already created via HandlerFactory.createSearchHandler above

    logger.info('✅ Contact handlers registered successfully', { 
      totalHandlers: registeredEvents.length,
      events: registeredEvents 
    });
    
    return registeredEvents;
  } catch (error) {
    logger.error('❌ Failed to register contact handlers', error as Error);
    throw error;
  }
}

export default registerContactHandlers;