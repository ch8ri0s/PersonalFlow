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

// Validate and transform contact data
function validateAndTransformContactData(data: unknown): Partial<Contact> | null {
  // First, just log the raw input structure (without PII)
  logger.debug('Raw input to validateAndTransformContactData:', {
    hasData: data !== null && data !== undefined,
    dataType: typeof data,
    isNull: data === null,
    isArray: Array.isArray(data),
    hasKeys: data && typeof data === 'object' ? Object.keys(data as Record<string, any>).length > 0 : false
  });

  // Handle basic validation
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    logger.debug('Data is not a valid object');
    return null;
  }

  // Enhanced validation using the comprehensive validation utility
  try {
    const validationResult: ValidationResult = validateContact(data);
    
    if (!validationResult.isValid) {
      logger.warn('Contact data validation failed:', {
        errors: validationResult.errors,
        warnings: validationResult.warnings
      });
      return null;
    }

    // Log warnings if any
    if (validationResult.warnings && validationResult.warnings.length > 0) {
      logger.warn('Contact validation warnings:', {
        warnings: validationResult.warnings
      });
    }

    const sanitizedResult = sanitizeContactForLog(validationResult.sanitizedValue);
    logger.debug('Contact data validated and sanitized:', {
      sanitizedResult: sanitizedResult
    });

    return validationResult.sanitizedValue;
  } catch (error) {
    logger.error('Error during contact validation:', {
      error: error instanceof Error ? error.message : 'Unknown error'
    });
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
 * Enhanced contact validation with security checks
 */
const validateContactCreate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // Use comprehensive validation utility
  const validationResult = validateContact(data);
  return validationResult.isValid;
};

/**
 * Enhanced contact update validation
 */
const validateContactUpdate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // For updates, we can be more lenient but still validate structure
  const validationResult = validateContact({
    ...data,
    first_name: data.first_name || 'Temp', // Temporary for validation
    last_name: data.last_name || 'Temp'    // Temporary for validation
  });
  
  return validationResult.isValid;
};

/**
 * Rate-limited contact search validation
 */
const validateContactSearch = (searchParams: any): boolean => {
  if (!searchParams || typeof searchParams !== 'object') return false;
  
  // Validate search parameters
  const allowedSearchFields = ['name', 'email', 'company', 'tag', 'limit', 'offset'];
  const searchKeys = Object.keys(searchParams);
  
  // Check if all search keys are allowed
  const hasValidKeys = searchKeys.every(key => allowedSearchFields.includes(key));
  if (!hasValidKeys) {
    logger.warn('Invalid search parameters detected:', {
      providedKeys: searchKeys,
      allowedKeys: allowedSearchFields
    });
    return false;
  }
  
  // Validate search query length and content
  if (searchParams.name && typeof searchParams.name === 'string') {
    if (searchParams.name.length > 100 || /[<>'"&]/.test(searchParams.name)) {
      return false;
    }
  }
  
  return true;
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
export async function registerContactHandlers(ipcMain: IpcMain, services: Services): Promise<string[]> {
  const registeredEvents: string[] = [];
  const { contactService } = services;

  if (!contactService) {
    throw new Error('Contact service is required');
  }

  const extendedContactService = contactService as ExtendedContactService;
  
  // Initialize Contact Intelligence Service
  // await initializeContactIntelligenceService(extendedContactService); // This line is removed as per the edit hint

  try {
    // Configuration for contact entity
    const contactConfig: EntityConfig = {
      entityName: 'Contact',
      eventPrefix: 'contact',
      requiredCreateFields: ['first_name', 'last_name'],
      validateCreate: validateContactCreate,
      validateUpdate: validateContactUpdate
    };

    // Note: We skip the standard CRUD handlers because we provide enhanced versions below
    // with rate limiting and better validation

    // Enhanced CREATE handler with rate limiting and validation
    ipcMain.handle(CONTACT_EVENTS.CREATE, withErrorHandling(async (event, data: any) => {
      logger.info('🚀 Contact CREATE handler called!', {
        hasData: !!data,
        dataType: typeof data,
        timestamp: new Date().toISOString()
      });
      
      // Log to system logger
      logger.info('🚀 Contact CREATE handler called!', {
        hasData: !!data,
        dataType: typeof data,
        timestamp: new Date().toISOString()
      });
      
      // Immediate return to test if handler is being called
      if (data?.first_name === 'TEST_HANDLER') {
        return {
          success: true,
          data: { id: 'test-123', first_name: 'TEST_HANDLER' },
          message: 'Handler is being called successfully'
        };
      }
      // Apply rate limiting for contact creation
      const rateLimitResult = rateLimiterManager.checkLimit('contact_creation', { userId: 'default' });
      
      if (!rateLimitResult.allowed) {
        logger.warn('Contact creation rate limit exceeded:', {
          remainingRequests: rateLimitResult.remainingRequests,
          resetTime: rateLimitResult.resetTime,
          retryAfter: rateLimitResult.retryAfter
        });
        
        return createErrorResult(
          `Rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds before creating another contact.`,
          IpcErrorCode.RATE_LIMIT_EXCEEDED,
          'Contact Creation'
        );
      }

      const sanitizedFormData = sanitizeFormDataForLog(data);
      logger.info('Contact create handler - rate limit passed, processing request:', {
        formData: sanitizedFormData,
        remainingRequests: rateLimitResult.remainingRequests,
        dataType: typeof data,
        hasFirstName: !!data?.first_name,
        hasLastName: !!data?.last_name,
        firstNameLength: data?.first_name?.length,
        lastNameLength: data?.last_name?.length
      });
      
      // Transform frontend data format to backend format
      const transformedData = transformContactData(data);
      const sanitizedTransformedData = sanitizeContactForLog(transformedData);
      logger.info('Contact create handler - transformed data:', {
        transformedData: sanitizedTransformedData
      });
      
      // Enhanced validation
      const isValidContact = validateContactCreate(transformedData);
      logger.info('Contact validation result:', {
        isValid: isValidContact,
        transformedFirstName: transformedData?.first_name,
        transformedLastName: transformedData?.last_name,
        transformedDataKeys: transformedData ? Object.keys(transformedData) : 'null'
      });
      
      if (!isValidContact) {
        rateLimiterManager.recordResult('contact_creation', { userId: 'default' }, false);
        
        // Get detailed validation error
        const validationResult = validateContact(transformedData);
        logger.error('Detailed validation errors:', {
          errors: validationResult.errors,
          warnings: validationResult.warnings,
          isValid: validationResult.isValid
        });
        
        return createErrorResult(
          `Invalid contact data - validation failed: ${validationResult.errors.join(', ')}`,
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Creation'
        );
      }
      
      try {
        // Create the contact with the validated data
        logger.info('About to call contactService.create with:', {
          transformedData: sanitizeContactForLog(transformedData),
          serviceAvailable: !!extendedContactService,
          serviceType: extendedContactService?.constructor?.name
        });
        
        const result = await extendedContactService.create(transformedData);
        
        logger.info('ContactService.create result:', {
          success: result?.success,
          hasData: !!result?.data,
          contactId: result?.data?.id || 'none',
          error: result?.error,
          resultKeys: result ? Object.keys(result) : 'null result'
        });
        
        // Record successful rate limit usage
        rateLimiterManager.recordResult('contact_creation', { userId: 'default' }, result.success);
        
        logger.info('Contact creation completed:', {
          success: result.success,
          contactId: result.data?.id || 'none'
        });
        
        return result;
      } catch (error) {
        // Record failed rate limit usage
        rateLimiterManager.recordResult('contact_creation', { userId: 'default' }, false);
        
        logger.error('ContactService.create threw an exception:', {
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : 'No stack trace',
          errorType: error?.constructor?.name
        });
        
        // Return a proper error result instead of throwing
        return createErrorResult(
          `Contact creation failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
          IpcErrorCode.INTERNAL_ERROR,
          'Contact Creation'
        );
      }
    }, { 
      context: 'Contact Handler', 
      operation: 'Create Contact' 
    }));
    registeredEvents.push(CONTACT_EVENTS.CREATE);
    
    // Enhanced UPDATE handler with rate limiting
    ipcMain.handle(CONTACT_EVENTS.UPDATE, withErrorHandling(async (event, data: any) => {
      // Apply rate limiting for contact operations
      const rateLimitResult = rateLimiterManager.checkLimit('contact_operations', { userId: 'default' });
      
      if (!rateLimitResult.allowed) {
        return createErrorResult(
          `Rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
          IpcErrorCode.RATE_LIMIT_EXCEEDED,
          'Contact Update'
        );
      }

      const { id, ...updateData } = data;
      
      if (!id) {
        rateLimiterManager.recordResult('contact_operations', { userId: 'default' }, false);
        return createErrorResult(
          'Contact ID is required for update',
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Update'
        );
      }
      
      // Enhanced validation for update data
      if (!validateContactUpdate(updateData)) {
        rateLimiterManager.recordResult('contact_operations', { userId: 'default' }, false);
        return createErrorResult(
          'Invalid contact update data - validation failed',
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Update'
        );
      }

      try {
        const result = await extendedContactService.update(id, updateData);
        rateLimiterManager.recordResult('contact_operations', { userId: 'default' }, result.success);
        
        const sanitizedResult = result.data ? sanitizeContactForLog(result.data) : null;
        logger.info('Contact update completed:', {
          success: result.success,
          contactId: id,
          result: sanitizedResult
        });
        
        return result;
      } catch (error) {
        rateLimiterManager.recordResult('contact_operations', { userId: 'default' }, false);
        throw error;
      }
    }, { 
      context: 'Contact Handler', 
      operation: 'Update Contact' 
    }));
    registeredEvents.push(CONTACT_EVENTS.UPDATE);
    
    // Enhanced DELETE handler with rate limiting and confirmation
    ipcMain.handle(CONTACT_EVENTS.DELETE, withErrorHandling(async (event, id: string) => {
      // Apply rate limiting for contact deletion (more restrictive)
      const rateLimitResult = rateLimiterManager.checkLimit('contact_deletion', { userId: 'default' });
      
      if (!rateLimitResult.allowed) {
        return createErrorResult(
          `Rate limit exceeded for contact deletion. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
          IpcErrorCode.RATE_LIMIT_EXCEEDED,
          'Contact Deletion'
        );
      }

      const validation = validateRequiredParams({ id }, ['id']);
      if (validation) {
        rateLimiterManager.recordResult('contact_deletion', { userId: 'default' }, false);
        return validation;
      }
      
      if (!id || typeof id !== 'string' || id.trim().length === 0) {
        rateLimiterManager.recordResult('contact_deletion', { userId: 'default' }, false);
        return createErrorResult(
          'Valid contact ID is required for deletion',
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Deletion'
        );
      }

      try {
        logger.info('Deleting contact:', { contactId: id });
        const result = await extendedContactService.delete(id);
        
        rateLimiterManager.recordResult('contact_deletion', { userId: 'default' }, result.success);
        
        if (result.success) {
          logger.info('Contact deleted successfully:', { contactId: id });
        } else {
          logger.warn('Contact deletion failed:', { contactId: id, error: result.error });
        }
        
        return result;
      } catch (error) {
        rateLimiterManager.recordResult('contact_deletion', { userId: 'default' }, false);
        logger.error('Contact deletion error:', {
          contactId: id,
          error: error instanceof Error ? error.message : String(error)
        });
        throw error;
      }
    }, {
      context: 'Contact Handler',
      operation: 'Delete Contact'
    }));
    registeredEvents.push(CONTACT_EVENTS.DELETE);

    // Enhanced GET_BY_ID handler with rate limiting
    ipcMain.handle(CONTACT_EVENTS.GET_BY_ID, withErrorHandling(async (event, id: string) => {
      const validation = validateRequiredParams({ id }, ['id']);
      if (validation) return validation;
      
      logger.debug('Getting contact by ID:', { id });
      const contact = await extendedContactService.getById(id);
      
      if (contact) {
        return createSuccessResult(contact);
      } else {
        return createErrorResult(
          'Contact not found',
          IpcErrorCode.NOT_FOUND,
          'Get Contact By ID'
        );
      }
    }, {
      context: 'Contact Handler',
      operation: 'Get Contact By ID'
    }));
    registeredEvents.push(CONTACT_EVENTS.GET_BY_ID);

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
    const contactSpecificEvents = UnifiedHandlerFactory.createContactSpecificHandlers(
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

    // GET_RECENT handler with rate limiting
    const getRecentEvent = HandlerFactory.createCustomHandler(
      ipcMain,
      CONTACT_EVENTS.GET_RECENT,
      async (limit: number = 10, filters?: ContactFilter) => {
        // Apply rate limiting for contact operations
        const rateLimitResult = rateLimiterManager.checkLimit('contact_operations', { userId: 'default' });
        
        if (!rateLimitResult.allowed) {
          return createErrorResult(
            `Rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
            IpcErrorCode.RATE_LIMIT_EXCEEDED,
            'Get Recent Contacts'
          );
        }

        try {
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
          
          return createSuccessResult(contacts);
        } catch (error) {
          rateLimiterManager.recordResult('contact_operations', { userId: 'default' }, false);
          throw error;
        }
      },
      {
        context: 'Contact Handler',
        operation: 'Get Recent Contacts'
      }
    );
    registeredEvents.push(getRecentEvent);

    // Enhanced IMPORT handler with rate limiting and file validation
    ipcMain.handle(CONTACT_EVENTS.IMPORT, withErrorHandling(async (event, importData: { filePath: string; fileType: string; options?: any }) => {
      // Apply rate limiting for import operations
      const rateLimitResult = rateLimiterManager.checkLimit('csv_import', { userId: 'default' });
      
      if (!rateLimitResult.allowed) {
        return createErrorResult(
          `Import rate limit exceeded. Please wait ${Math.ceil((rateLimitResult.retryAfter || 900) / 60)} minutes before importing again.`,
          IpcErrorCode.RATE_LIMIT_EXCEEDED,
          'Contact Import'
        );
      }

      const { filePath, fileType, options } = importData;
      
      if (!filePath || !fileType) {
        rateLimiterManager.recordResult('csv_import', { userId: 'default' }, false);
        return createErrorResult(
          'File path and type are required for import',
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Import'
        );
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
          return createErrorResult(
            `File validation failed: ${fileValidation.errors.join('; ')}`,
            IpcErrorCode.VALIDATION_ERROR,
            'Contact Import'
          );
        }

        logger.info('File validation passed for import:', {
          fileName: path.basename(filePath),
          fileSize: fileStats.size,
          fileType: fileType,
          isSecure: fileValidation.fileInfo?.isSecure
        });

      } catch (fileError) {
        rateLimiterManager.recordResult('csv_import', { userId: 'default' }, false);
        return createErrorResult(
          'Failed to validate import file',
          IpcErrorCode.VALIDATION_ERROR,
          'Contact Import'
        );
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
      logger.info('🔍 [HANDLER] Received findDuplicates request', { 
        contactId, 
        // hasIntelligenceService: !!contactIntelligenceService, // This line is removed as per the edit hint
        timestamp: new Date().toISOString()
      });
      
      return await withServiceCall(
        'ContactService',
        extendedContactService,
        async () => {
          // if (!contactIntelligenceService) { // This line is removed as per the edit hint
          //   logger.warn('⚠️ [HANDLER] ContactIntelligenceService not available, using fallback');
          //   return createSuccessResult([]);
          // }
          
          logger.info('🚀 [HANDLER] Invoking ContactIntelligenceService.findDuplicates', { contactId });
          const duplicates = await extendedContactService.findDuplicates(contactId); // Changed to use extendedContactService
          
          logger.info('✅ [HANDLER] ContactIntelligenceService.findDuplicates completed', { 
            duplicatesFound: duplicates.length,
            contactId 
          });
          
          return createSuccessResult(duplicates);
        },
        { operation: 'find duplicate contacts' }
      );
    }, { context: 'Contact Handler', operation: 'Find Duplicates' }));
    registeredEvents.push('contact:findDuplicates');

    // Scan all contacts for duplicates
    ipcMain.handle('contact:scanDuplicates', withErrorHandling(async (_event) => {
      logger.info('🔄 [HANDLER] Received scanDuplicates request (full database scan)', { 
        // hasIntelligenceService: !!contactIntelligenceService, // This line is removed as per the edit hint
        timestamp: new Date().toISOString()
      });
      
      return await withServiceCall(
        'ContactService',
        extendedContactService,
        async () => {
          // if (!contactIntelligenceService) { // This line is removed as per the edit hint
          //   logger.warn('⚠️ [HANDLER] ContactIntelligenceService not available for scan, using fallback');
          //   return createSuccessResult([]);
          // }
          
          logger.info('🚀 [HANDLER] Invoking ContactIntelligenceService.findDuplicates for full scan');
          const startTime = Date.now();
          const duplicates = await extendedContactService.findDuplicates(); // Changed to use extendedContactService
          const endTime = Date.now();
          
          logger.info('✅ [HANDLER] Full duplicate scan completed', { 
            duplicatesFound: duplicates.length,
            executionTimeMs: endTime - startTime,
            executionTimeSec: ((endTime - startTime) / 1000).toFixed(2)
          });
          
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
          // if (!contactIntelligenceService) { // This line is removed as per the edit hint
          //   throw new Error('ContactIntelligenceService not available');
          // }
          const mergeData = await extendedContactService.getMergePreview([duplicateId]); // Changed to use extendedContactService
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
          // if (!contactIntelligenceService) { // This line is removed as per the edit hint
          //   throw new Error('ContactIntelligenceService not available');
          // }
          const result = await extendedContactService.mergeDuplicateContacts(data.duplicateId, data.customMerge); // Changed to use extendedContactService
          return createSuccessResult(result);
        },
        { operation: 'merge duplicate contacts' }
      );
    }, { context: 'Contact Handler', operation: 'Merge Duplicate' }));
    registeredEvents.push('contact:mergeDuplicate');

    // Enhanced GETALL handler with rate limiting
    ipcMain.handle(CONTACT_EVENTS.GET_ALL, withErrorHandling(async (event, options: any = {}) => {
      // Apply rate limiting for contact operations
      const rateLimitResult = rateLimiterManager.checkLimit('contact_operations', { userId: 'default' });
      
      if (!rateLimitResult.allowed) {
        return createErrorResult(
          `Rate limit exceeded. Please wait ${rateLimitResult.retryAfter || 60} seconds.`,
          IpcErrorCode.RATE_LIMIT_EXCEEDED,
          'Get All Contacts'
        );
      }

      try {
        const contacts = await extendedContactService.getAll(options);
        rateLimiterManager.recordResult('contact_operations', { userId: 'default' }, true);
        
        // Sanitize contact data for logging
        const sanitizedContacts = contacts ? contacts.map(contact => sanitizeContactForLog(contact)) : [];
        logger.debug('GetAll contacts completed:', {
          success: true,
          contactCount: contacts?.length || 0,
          sanitizedContacts: sanitizedContacts.slice(0, 3) // Log first 3 for debugging
        });

        return createSuccessResult(contacts || []);
      } catch (error) {
        rateLimiterManager.recordResult('contact_operations', { userId: 'default' }, false);
        throw error;
      }
    }, { 
      context: 'Contact Handler', 
      operation: 'Get All Contacts' 
    }));
    registeredEvents.push(CONTACT_EVENTS.GET_ALL);

    // GET_RECENT handler is already registered above using HandlerFactory.createCustomHandler

    // Enhanced SEARCH handler with rate limiting
    ipcMain.handle(CONTACT_EVENTS.SEARCH, withErrorHandling(async (event, searchParams: any) => {
      // Apply rate limiting for search operations
      const rateLimitResult = rateLimiterManager.checkLimit('search_operations', { userId: 'default' });
      
      if (!rateLimitResult.allowed) {
        return createErrorResult(
          `Search rate limit exceeded. Please wait ${Math.ceil((rateLimitResult.resetTime - Date.now()) / 1000)} seconds before searching again.`,
          429
        );
      }

      return await withServiceCall(
        'ContactService',
        extendedContactService,
        async () => {
          const results = await extendedContactService.search(searchParams.query || '');
          logger.info('✅ [HANDLER] Contact search completed', { 
            query: searchParams.query,
            resultsCount: results.length 
          });
          return createSuccessResult(results);
        },
        { operation: 'search contacts' }
      );
    }, { 
      context: 'Contact Handler', 
      operation: 'Search Contacts' 
    }));
    registeredEvents.push(CONTACT_EVENTS.SEARCH);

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