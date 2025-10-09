/**
 * Validation Service for Knowledge Graph entities
 * Validates entity data based on type-specific rules with Zod schemas
 */
import type { EntityType } from './EntityService';
import {
  createPhoneEntitySchema,
  EmailEntitySchema,
  MeetingEntitySchema,
  CompanyEntitySchema,
  ContactEntitySchema,
  VideoConferencePlatformEntitySchema,
  validateContactFormData,
  formatZodErrors,
  isValidEmail,
  type ValidationContext,
  type RegionalFormat,
} from './schemas/ContactValidationSchemas';
import { z } from 'zod';
import { parsePhoneNumber, validatePhoneNumberLength } from 'libphonenumber-js';
import { logger } from '../../utils/logger';

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings?: ValidationWarning[];
}

export interface ValidationError {
  field: string;
  message: string;
  code: string;
}

export interface ValidationWarning {
  field: string;
  message: string;
  code: string;
}

export class ValidationService {
  private region: RegionalFormat = 'EU'; // Default to EU

  /**
   * Set regional format for phone number validation
   */
  setRegion(region: RegionalFormat): void {
    this.region = region;
  }

  /**
   * Get current regional setting (defaults to EU if AUTO)
   */
  // eslint-disable-next-line complexity -- Regional detection requires checking multiple locale patterns
  getRegion(): RegionalFormat {
    if (this.region !== 'AUTO') {
      return this.region;
    }

    // Attempt to detect region from system locale, default to EU
    try {
      const locale = Intl.DateTimeFormat().resolvedOptions().locale;
      if (locale.startsWith('en-US') || locale.startsWith('en_US')) {
        return 'US';
      } else if (
        locale.startsWith('en-GB') ||
        locale.startsWith('de') ||
        locale.startsWith('fr') ||
        locale.startsWith('it') ||
        locale.startsWith('es') ||
        locale.startsWith('ch') // Switzerland
      ) {
        return 'EU';
      }
    } catch {
      // Fall through to EU default
    }

    return 'EU'; // Default to EU
  }
  /**
   * Validate pagination parameters
   */
  validatePagination(limit?: number, offset?: number): ValidationResult {
    const errors: ValidationError[] = [];

    if (limit !== undefined) {
      if (limit < 0) {
        errors.push({
          field: 'limit',
          message: 'Limit must be non-negative',
          code: 'INVALID_LIMIT',
        });
      }
      if (limit > 1000) {
        errors.push({
          field: 'limit',
          message: 'Limit must not exceed 1000',
          code: 'LIMIT_TOO_LARGE',
        });
      }
    }

    if (offset !== undefined && offset < 0) {
      errors.push({
        field: 'offset',
        message: 'Offset must be non-negative',
        code: 'INVALID_OFFSET',
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
    };
  }
  /**
   * Validate entity data based on its type (uses Zod schemas)
   */
  // eslint-disable-next-line complexity -- Entity type validation requires switch statement with multiple cases
  validateEntity(
    type: EntityType,
    data: any,
    context?: ValidationContext
  ): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Use Zod schemas for known entity types
    try {
      switch (type) {
        case 'Contact':
          return this.validateWithZod(ContactEntitySchema, data);

        case 'Company':
          return this.validateWithZod(CompanyEntitySchema, data);

        case 'Email':
          return this.validateWithZod(EmailEntitySchema, data);

        case 'Phone':
          return this.validateWithZod(
            createPhoneEntitySchema(context?.region || this.getRegion()),
            data
          );

        case 'Meeting':
          return this.validateWithZod(MeetingEntitySchema, data);

        case 'VideoConferencePlatform':
          return this.validateWithZod(
            VideoConferencePlatformEntitySchema,
            data
          );

        case 'Tag':
          this.validateTag(data, errors, warnings);
          break;

        case 'Setting':
          this.validateSetting(data, errors, warnings);
          break;

        default:
          // Generic validation for custom entity types
          this.validateGeneric(data, errors, warnings);
      }
    } catch (error) {
      errors.push({
        field: 'general',
        message: `Validation error: ${(error as Error).message}`,
        code: 'VALIDATION_ERROR',
      });
    }

    return {
      isValid: errors.length === 0,
      errors,
      warnings: warnings.length > 0 ? warnings : undefined,
    };
  }

  /**
   * Validate using Zod schema and convert to ValidationResult
   */
  private validateWithZod(schema: z.ZodSchema, data: any): ValidationResult {
    const result = schema.safeParse(data);

    if (result.success) {
      return {
        isValid: true,
        errors: [],
        warnings: undefined,
      };
    }

    const formatted = formatZodErrors(result.error);
    const errors: ValidationError[] = [];

    // Convert field errors
    Object.entries(formatted.fieldErrors).forEach(([field, messages]) => {
      messages.forEach((message) => {
        errors.push({
          field,
          message,
          code: 'VALIDATION_ERROR',
        });
      });
    });

    // Convert general errors
    formatted.generalErrors.forEach((message) => {
      errors.push({
        field: 'general',
        message,
        code: 'VALIDATION_ERROR',
      });
    });

    return {
      isValid: false,
      errors,
      warnings: undefined,
    };
  }

  /**
   * Validate contact form data (from UI)
   */
  validateContactForm(
    data: any,
    context?: ValidationContext
  ): ValidationResult {
    const validationContext: ValidationContext = {
      region: context?.region || this.getRegion(),
      skipDeduplication: context?.skipDeduplication || false,
      allowPartialData: context?.allowPartialData || false,
    };

    const result = validateContactFormData(data, validationContext);

    if (result.success) {
      return {
        isValid: true,
        errors: [],
        warnings: undefined,
      };
    }

    const errors: ValidationError[] = [];

    // Convert field errors
    if (result.fieldErrors) {
      Object.entries(result.fieldErrors).forEach(([field, messages]) => {
        messages.forEach((message) => {
          errors.push({
            field,
            message,
            code: 'VALIDATION_ERROR',
          });
        });
      });
    }

    // Convert general errors
    if (result.generalErrors) {
      result.generalErrors.forEach((message) => {
        errors.push({
          field: 'general',
          message,
          code: 'VALIDATION_ERROR',
        });
      });
    }

    return {
      isValid: false,
      errors,
      warnings: undefined,
    };
  }

  private validateContact(
    data: any,
    errors: ValidationError[],
    _warnings: ValidationWarning[]
  ): void {
    // Use Zod schema validation instead (legacy method for backwards compatibility)
    const result = this.validateWithZod(ContactEntitySchema, data);
    errors.push(...result.errors);
  }

  private validateCompany(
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
    if (data.website && !this.isValidUrl(data.website)) {
      warnings.push({
        field: 'website',
        message: 'Website URL may be invalid',
        code: 'INVALID_URL',
      });
    }

    // Validate email domain matches website domain
    if (data.email && data.website) {
      const emailDomain = data.email.split('@')[1];
      const websiteDomain = this.extractDomain(data.website);

      if (emailDomain && websiteDomain && emailDomain !== websiteDomain) {
        warnings.push({
          field: 'email',
          message: 'Email domain does not match website domain',
          code: 'DOMAIN_MISMATCH',
        });
      }
    }
  }

  private validateEmail(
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
    } else if (!this.isValidEmail(data.address)) {
      errors.push({
        field: 'address',
        message: 'Invalid email format',
        code: 'INVALID_EMAIL',
      });
    }
  }

  // eslint-disable-next-line complexity -- Phone validation requires checking multiple format patterns
  private validatePhone(
    data: any,
    errors: ValidationError[],
    warnings: ValidationWarning[]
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
    const region = this.getRegion();
    const countryCode =
      data.country_code || (region === 'US' ? 'US' : undefined);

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

  private validateMeeting(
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

  private validateTag(
    data: any,
    errors: ValidationError[],
    _warnings: ValidationWarning[]
  ): void {
    // Tag name required
    if (!data.name) {
      errors.push({
        field: 'name',
        message: 'Tag name is required',
        code: 'MISSING_NAME',
      });
    }
  }

  private validateSetting(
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

  private validateGeneric(
    data: any,
    errors: ValidationError[],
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

  private isValidEmail(email: string): boolean {
    return isValidEmail(email);
  }

  private isValidUrl(url: string): boolean {
    try {
      new URL(url);
      return true;
    } catch {
      // Try adding protocol
      try {
        new URL(`https://${url}`);
        return true;
      } catch {
        return false;
      }
    }
  }

  private extractDomain(url: string): string | null {
    try {
      const urlObj = new URL(url.includes('://') ? url : `https://${url}`);
      return urlObj.hostname.replace('www.', '');
    } catch {
      return null;
    }
  }

  /**
   * Sanitize entity data by removing invalid fields
   */
  sanitizeEntityData(type: EntityType, data: any): any {
    const sanitized = { ...data };

    // Remove null and undefined values
    Object.keys(sanitized).forEach((key) => {
      if (sanitized[key] === null || sanitized[key] === undefined) {
        delete sanitized[key];
      }
    });

    // Trim string values
    Object.keys(sanitized).forEach((key) => {
      if (typeof sanitized[key] === 'string') {
        sanitized[key] = sanitized[key].trim();
      }
    });

    // Type-specific sanitization
    switch (type) {
      case 'Contact':
        // Normalize email to lowercase
        if (sanitized.email) {
          sanitized.email = sanitized.email.toLowerCase();
        }
        break;

      case 'Email':
        // Normalize email address to lowercase
        if (sanitized.address) {
          sanitized.address = sanitized.address.toLowerCase();
        }
        break;

      case 'Phone':
        // Keep only digits and common separators
        if (sanitized.number) {
          sanitized.number = sanitized.number.replace(/[^\d\s\-+().]/g, '');
        }
        break;

      case 'Company':
        // Normalize website URL
        if (sanitized.website && !sanitized.website.includes('://')) {
          sanitized.website = `https://${sanitized.website}`;
        }
        break;
    }

    return sanitized;
  }
}
