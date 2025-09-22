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

    const sanitizedResult = sanitizeContactForLog(validationResult.sanitizedValue as Contact | null);
    logger.debug('Contact data validated and sanitized:', {
      sanitizedResult: sanitizedResult
    });

    return validationResult.sanitizedValue as Partial<Contact> | null;
  } catch (error) {
    logger.error('Error during contact validation:', {
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return null;
  }
}

// Legacy transformContactData function removed - modern schema used natively

/**
 * Enhanced contact validation with security checks
 */
export const validateContactCreate = (data: any): boolean => {
  if (!data || typeof data !== 'object') return false;
  
  // Use comprehensive validation utility
  const validationResult = validateContact(data);
  return validationResult.isValid;
};

// Legacy validateContactUpdate function removed - validation handled by service layer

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