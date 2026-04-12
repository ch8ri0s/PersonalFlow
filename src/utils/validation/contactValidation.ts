// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable sonarjs/cognitive-complexity -- validateContact checks many fields by design */
/**
 * Contact schema validation and CSV data validation
 */

import { logger } from '../logger';
import type { ValidationResult, ContactValidationSchema } from './types';
import { SECURITY_LIMITS } from './types';
import { validateEmail } from './emailValidation';
import { validateAndFormatPhone } from './phoneValidation';
import { validateURL } from './urlValidation';
import { validateTextField, validateCSVField } from './textValidation';

/**
 * Comprehensive contact validation schema
 */
export const CONTACT_VALIDATION_SCHEMA: ContactValidationSchema = {
  first_name: {
    required: true,
    minLength: 1,
    maxLength: SECURITY_LIMITS.MAX_NAME_LENGTH,
    pattern: /^[a-zA-Z\s\-\u00C0-\u024F\u1E00-\u1EFF]+$/,
    sanitize: true,
  },
  last_name: {
    required: true,
    minLength: 1,
    maxLength: SECURITY_LIMITS.MAX_NAME_LENGTH,
    pattern: /^[a-zA-Z\s\-\u00C0-\u024F\u1E00-\u1EFF]+$/,
    sanitize: true,
  },
  email: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_EMAIL_LENGTH,
    customValidator: (value: string): ValidationResult => {
      const isValid = validateEmail(value);
      return {
        isValid,
        errors: isValid ? [] : ['Invalid email format'],
        warnings: [],
        sanitizedValue: value,
      };
    },
  },
  phone: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_PHONE_LENGTH,
    customValidator: (value: string): ValidationResult => {
      const phoneResult = validateAndFormatPhone(value);
      return {
        isValid: phoneResult.isValid,
        errors: phoneResult.isValid ? [] : ['Invalid phone format'],
        warnings: [],
        sanitizedValue: phoneResult.sanitizedValue || value,
      };
    },
  },
  company: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_COMPANY_LENGTH,
    sanitize: true,
  },
  job_title: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_JOB_TITLE_LENGTH,
    sanitize: true,
  },
  notes: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_TEXT_LENGTH,
    allowHtml: false,
    sanitize: true,
  },
  linkedin: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_URL_LENGTH,
    customValidator: (value: string) => validateURL(value, 'LinkedIn URL'),
  },
  twitter: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_URL_LENGTH,
    customValidator: (value: string) => validateURL(value, 'Twitter URL'),
  },
  website: {
    required: false,
    maxLength: SECURITY_LIMITS.MAX_URL_LENGTH,
    customValidator: (value: string) => validateURL(value, 'Website URL'),
  },
};

/**
 * Validate a complete contact object
 */
export function validateContact(contactData: any): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sanitizedContact: any = {};

  if (!contactData || typeof contactData !== 'object') {
    return {
      isValid: false,
      errors: ['Contact data must be an object'],
      warnings: [],
    };
  }

  // Validate each field according to schema
  for (const [fieldName, config] of Object.entries(CONTACT_VALIDATION_SCHEMA)) {
    const value = contactData[fieldName];

    let fieldResult: ValidationResult;

    if (config && config.customValidator) {
      fieldResult = config.customValidator(value);
    } else if (config) {
      fieldResult = validateTextField(value, fieldName, config);
    } else {
      // Skip validation for undefined config
      continue;
    }

    errors.push(...fieldResult.errors);
    warnings.push(...fieldResult.warnings);

    if (fieldResult.sanitizedValue !== undefined) {
      sanitizedContact[fieldName] = fieldResult.sanitizedValue;
    }
  }

  // Additional contact-level validations
  if (!contactData.first_name && !contactData.last_name && !contactData.email) {
    errors.push('Contact must have at least first name, last name, or email');
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: sanitizedContact,
  };
}

/**
 * Validate CSV import data
 */
export function validateCSVData(csvData: any[]): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const sanitizedData: any[] = [];

  if (!Array.isArray(csvData)) {
    return {
      isValid: false,
      errors: ['CSV data must be an array'],
      warnings: [],
    };
  }

  if (csvData.length === 0) {
    return { isValid: false, errors: ['CSV data is empty'], warnings: [] };
  }

  // Security limit on number of records
  const MAX_CSV_RECORDS = 10000;
  if (csvData.length > MAX_CSV_RECORDS) {
    errors.push(
      `CSV contains too many records (${csvData.length}). Maximum allowed: ${MAX_CSV_RECORDS}`
    );
  }

  for (let i = 0; i < Math.min(csvData.length, MAX_CSV_RECORDS); i++) {
    const record = csvData[i];
    const recordErrors: string[] = [];
    const recordWarnings: string[] = [];
    const sanitizedRecord: any = {};

    if (!record || typeof record !== 'object') {
      recordErrors.push(`Row ${i + 1}: Invalid record format`);
      continue;
    }

    // Validate each field in the record
    for (const [key, value] of Object.entries(record)) {
      if (typeof value === 'string') {
        const csvFieldResult = validateCSVField(value, `Row ${i + 1}, ${key}`);
        recordErrors.push(...csvFieldResult.errors);
        recordWarnings.push(...csvFieldResult.warnings);
        sanitizedRecord[key] = csvFieldResult.sanitizedValue;
      } else {
        sanitizedRecord[key] = value;
      }
    }

    // Validate as contact if it has contact-like fields
    if (record.first_name || record.last_name || record.email || record.name) {
      const contactResult = validateContact(sanitizedRecord);
      recordErrors.push(
        ...contactResult.errors.map((e: string) => `Row ${i + 1}: ${e}`)
      );
      recordWarnings.push(
        ...contactResult.warnings.map((w: string) => `Row ${i + 1}: ${w}`)
      );
    }

    if (recordErrors.length === 0) {
      sanitizedData.push(sanitizedRecord);
    }

    errors.push(...recordErrors);
    warnings.push(...recordWarnings);
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    sanitizedValue: sanitizedData,
  };
}

/**
 * Utility function to log validation results
 */
export function logValidationResult(
  result: ValidationResult,
  context: string
): void {
  if (!result.isValid && result.errors.length > 0) {
    logger.warn(`Validation failed for ${context}:`, {
      errors: result.errors,
      warnings: result.warnings,
    });
  }

  if (result.warnings.length > 0) {
    logger.info(`Validation warnings for ${context}:`, {
      warnings: result.warnings,
    });
  }
}
