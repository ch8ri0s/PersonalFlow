// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity-specific validation functions
 * Contains validators for Contact, Company, Email, Phone, Meeting, Tag, Setting, User
 */

import type { ValidationError, ValidationWarning } from './ValidationTypes';
import type { RegionalFormat } from '../schemas/ContactValidationSchemas';
import { parsePhoneNumber, validatePhoneNumberLength } from 'libphonenumber-js';
import { logger } from '../../../utils/logger';
import { isValidUrl, extractDomain, isValidEmail } from './ValidationHelpers';

/**
 * Validate Company entity
 */
export function validateCompany(
  data: any,
  errors: ValidationError[],
  warnings: ValidationWarning[]
): void {
  // Company name required
  if (!data.name && !data.company_name) {
    errors.push({
      field: 'name',
      message: 'Company name is required',
      code: 'MISSING_NAME',
    });
  }

  // Validate website URL if provided
  if (data.website && !isValidUrl(data.website)) {
    warnings.push({
      field: 'website',
      message: 'Website URL may be invalid',
      code: 'INVALID_URL',
    });
  }

  // Validate email domain matches website domain
  if (data.email && data.website) {
    const emailDomain = data.email.split('@')[1];
    const websiteDomain = extractDomain(data.website);

    if (emailDomain && websiteDomain && emailDomain !== websiteDomain) {
      warnings.push({
        field: 'email',
        message: 'Email domain does not match website domain',
        code: 'DOMAIN_MISMATCH',
      });
    }
  }
}

/**
 * Validate Email entity
 */
export function validateEmail(
  data: any,
  errors: ValidationError[],
  _warnings: ValidationWarning[]
): void {
  // Email address required and must be valid
  if (!data.address) {
    errors.push({
      field: 'address',
      message: 'Email address is required',
      code: 'MISSING_ADDRESS',
    });
  } else if (!isValidEmail(data.address)) {
    errors.push({
      field: 'address',
      message: 'Invalid email format',
      code: 'INVALID_EMAIL',
    });
  }
}

/**
 * Validate Phone entity
 */
 
export function validatePhone(
  data: any,
  errors: ValidationError[],
  warnings: ValidationWarning[],
  getRegion: () => RegionalFormat
): void {
  // Phone number required
  if (!data.number) {
    errors.push({
      field: 'number',
      message: 'Phone number is required',
      code: 'MISSING_NUMBER',
    });
    return;
  }

  // Get region (defaults to EU)
  const region = getRegion();
  const countryCode = data.country_code || (region === 'US' ? 'US' : undefined);

  try {
    // Parse with libphonenumber-js
    const phoneNumber = parsePhoneNumber(data.number, countryCode);

    if (!phoneNumber) {
      errors.push({
        field: 'number',
        message: `Could not parse phone number for ${region} region`,
        code: 'PARSE_FAILED',
      });
      return;
    }

    // Validate phone number
    if (!phoneNumber.isValid()) {
      // Provide helpful error with possible countries
      const possibleCountries = phoneNumber.getPossibleCountries();
      const message =
        possibleCountries.length > 0
          ? `Invalid phone number. Expected format for ${possibleCountries.join(', ')}`
          : 'Invalid phone number format';

      errors.push({
        field: 'number',
        message,
        code: 'INVALID_NUMBER',
      });
      return;
    }

    // Check length using E.164 format
    const e164 = phoneNumber.number;
    if (e164.length < 7) {
      warnings.push({
        field: 'number',
        message: 'Phone number may be too short',
        code: 'TOO_SHORT',
      });
    }
  } catch (error) {
    // Only catch libphonenumber-js specific errors
    const errorMessage = (error as Error).message;

    if (errorMessage.includes('Invalid country')) {
      errors.push({
        field: 'country_code',
        message: `Invalid country code: ${countryCode}`,
        code: 'INVALID_COUNTRY',
      });
      return;
    }

    // Fallback validation for length
    const lengthResult = validatePhoneNumberLength(data.number, countryCode);
    if (lengthResult) {
      errors.push({
        field: 'number',
        message: `Phone validation failed: ${lengthResult}`,
        code: lengthResult,
      });
    } else {
      // Unexpected error - log and re-throw
      logger.error('Phone validation unexpected error:', error as Error);
      errors.push({
        field: 'number',
        message: 'Unable to validate phone number',
        code: 'VALIDATION_ERROR',
      });
    }
  }
}

/**
 * Validate Meeting entity
 */
export function validateMeeting(
  data: any,
  errors: ValidationError[],
  _warnings: ValidationWarning[]
): void {
  // Meeting title required
  if (!data.title) {
    errors.push({
      field: 'title',
      message: 'Meeting title is required',
      code: 'MISSING_TITLE',
    });
  }

  // Validate date/time if provided
  if (data.start_time) {
    const startDate = new Date(data.start_time);
    if (isNaN(startDate.getTime())) {
      errors.push({
        field: 'start_time',
        message: 'Invalid start time',
        code: 'INVALID_DATE',
      });
    }

    if (data.end_time) {
      const endDate = new Date(data.end_time);
      if (isNaN(endDate.getTime())) {
        errors.push({
          field: 'end_time',
          message: 'Invalid end time',
          code: 'INVALID_DATE',
        });
      } else if (endDate <= startDate) {
        errors.push({
          field: 'end_time',
          message: 'End time must be after start time',
          code: 'INVALID_TIME_RANGE',
        });
      }
    }
  }
}

/**
 * Validate Tag entity
 */
export function validateTag(
  _data: any,
  _errors: ValidationError[],
  _warnings: ValidationWarning[]
): void {
  // Tag name is optional in data - can be provided via options.name
  // extractEntityName will handle extracting name from data.name or data.label as fallback
  // No validation needed for Tag data - very flexible entity type
}

/**
 * Validate Setting entity
 */
export function validateSetting(
  data: any,
  errors: ValidationError[],
  _warnings: ValidationWarning[]
): void {
  // Setting key required
  if (!data.key) {
    errors.push({
      field: 'key',
      message: 'Setting key is required',
      code: 'MISSING_KEY',
    });
  } else {
    // Validate key format (alphanumeric, dots, underscores)
    const keyRegex = /^[a-zA-Z0-9._-]+$/;
    if (!keyRegex.test(data.key)) {
      errors.push({
        field: 'key',
        message:
          'Setting key must contain only letters, numbers, dots, dashes, and underscores',
        code: 'INVALID_KEY',
      });
    }
  }

  // Setting value required
  if (data.value === undefined || data.value === null) {
    errors.push({
      field: 'value',
      message: 'Setting value is required',
      code: 'MISSING_VALUE',
    });
  }
}

/**
 * Validate User entity
 */
export function validateUser(
  data: any,
  errors: ValidationError[],
  _warnings: ValidationWarning[]
): void {
  // Username required
  if (!data.username) {
    errors.push({
      field: 'username',
      message: 'username is required',
      code: 'MISSING_USERNAME',
    });
  } else {
    // Validate username format (alphanumeric, dash, underscore)
    const usernameRegex = /^[a-zA-Z0-9_-]+$/;
    if (!usernameRegex.test(data.username)) {
      errors.push({
        field: 'username',
        message:
          'Username must contain only letters, numbers, dashes, and underscores',
        code: 'INVALID_USERNAME',
      });
    }

    // Validate username length
    if (data.username.length < 3) {
      errors.push({
        field: 'username',
        message: 'Username must be at least 3 characters',
        code: 'USERNAME_TOO_SHORT',
      });
    }

    if (data.username.length > 50) {
      errors.push({
        field: 'username',
        message: 'Username must be no more than 50 characters',
        code: 'USERNAME_TOO_LONG',
      });
    }
  }

  // Email required
  if (!data.email) {
    errors.push({
      field: 'email',
      message: 'email is required',
      code: 'MISSING_EMAIL',
    });
  } else if (!isValidEmail(data.email)) {
    errors.push({
      field: 'email',
      message: 'Invalid email format',
      code: 'INVALID_EMAIL',
    });
  }
}

/**
 * Validate generic entity
 */
export function validateGeneric(
  data: any,
  _errors: ValidationError[],
  warnings: ValidationWarning[]
): void {
  // Generic entities should have at least a name
  if (!data.name && !data.title && !data.label) {
    warnings.push({
      field: 'name',
      message: 'Entity should have a name, title, or label',
      code: 'NO_IDENTIFIER',
    });
  }
}
