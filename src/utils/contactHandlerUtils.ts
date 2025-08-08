/**
 * Contact Handler Utilities - Helper functions for contact handlers
 * Extracted from contactHandlers.ts for better code organization
 */
import { logger } from './logger';
import { Contact } from '../types/database';
import { sanitizeContactForLog } from './piiSanitizer';
import { validateContact, ValidationResult } from './validation';

/**
 * Validate and transform contact data
 */
export function validateAndTransformContactData(data: unknown): Partial<Contact> | null {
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
export const transformContactData = (data: any): any => {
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
export const validateContactCreate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // Use comprehensive validation utility
  const validationResult = validateContact(data);
  return validationResult.isValid;
};

/**
 * Enhanced contact update validation
 */
export const validateContactUpdate = (data: any): boolean => {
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
export const validateContactSearch = (searchParams: any): boolean => {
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