/* eslint-disable max-lines, complexity, security/detect-object-injection */
/**
 * Validation Service for Knowledge Graph entities
 * Validates entity data based on type-specific rules with Zod schemas
 */
import type { EntityType } from './EntityService.types';
import type { ServiceResult } from '../../types/services';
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
    _data: any,
    _errors: ValidationError[],
    _warnings: ValidationWarning[]
  ): void {
    // Tag name is optional in data - can be provided via options.name
    // extractEntityName will handle extracting name from data.name or data.label as fallback
    // No validation needed for Tag data - very flexible entity type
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

  /**
   * Public method to validate email format (exposed for ContactWorkflowService)
   */
  public checkEmailFormat(email: string): boolean {
    return isValidEmail(email);
  }

  /**
   * Validate contact ID format (UUID with optional cont- prefix)
   */
  public validateContactId(contactId: string): {
    valid: boolean;
    error?: string;
  } {
    if (!contactId || contactId.trim() === '') {
      return { valid: false, error: 'Invalid contact ID: empty or missing' };
    }

    // Check for UUID format (with or without cont- prefix)
    const uuidWithPrefixRegex =
      /^cont-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const uuidWithoutPrefixRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

    if (
      !uuidWithPrefixRegex.test(contactId) &&
      !uuidWithoutPrefixRegex.test(contactId)
    ) {
      return {
        valid: false,
        error: 'Invalid contact ID format: must be a valid UUID',
      };
    }

    return { valid: true };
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

  /**
   * Helper to check if a value is valid UUID format
   */
  private isValidUUID(uuid: string): boolean {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }

  /**
   * Helper to check if a value is valid phone format
   */
  private isValidPhone(phone: string): boolean {
    // Clean phone number
    const cleaned = phone.replace(/[\s\-()]/g, '');
    // Phone should have at least 7 digits and at most 15 (E.164 max)
    const phoneRegex = /^\+?\d{7,15}$/;
    return phoneRegex.test(cleaned);
  }

  /**
   * Sanitize text to remove HTML tags and SQL injection attempts
   */
  private sanitizeText(text: string): string {
    if (!text) return text;

    // Remove script tags and their content first
    let sanitized = text.replace(
      /<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi,
      ''
    );

    // Remove all other HTML tags (preserving text content)
    sanitized = sanitized.replace(/<[^>]*>/g, '');

    // Remove SQL injection patterns (quotes, semicolons) but preserve the text
    sanitized = sanitized.replace(/[";']/g, '');

    return sanitized.trim();
  }

  /**
   * Sanitize object properties recursively
   */
  private sanitizeProperties(properties: any): any {
    if (!properties || typeof properties !== 'object') {
      return properties;
    }

    const sanitized: any = {};

    for (const [key, value] of Object.entries(properties)) {
      // Sanitize key
      const sanitizedKey = this.sanitizeText(key);

      // Sanitize value
      if (typeof value === 'string') {
        sanitized[sanitizedKey] = this.sanitizeText(value);
      } else if (typeof value === 'object' && value !== null) {
        sanitized[sanitizedKey] = this.sanitizeProperties(value);
      } else {
        sanitized[sanitizedKey] = value;
      }
    }

    return sanitized;
  }

  // =================================================================
  // ServiceResult-based API (for test compatibility)
  // =================================================================

  /**
   * Validate entity and return ServiceResult format
   * This method wraps the internal validation and provides test-compatible API
   */
  async validateEntity(
    type: EntityType | string,
    data: any
  ): Promise<ServiceResult<any>> {
    try {
      // Sanitize the data first
      const sanitized = this.sanitizeProperties({ ...data });

      // Use existing validation logic
      const result = this.validateEntityInternal(type as EntityType, sanitized);

      if (result.isValid) {
        return {
          success: true,
          data: sanitized,
        };
      }

      // Format errors into a single error message
      const errorMessage = result.errors
        .map((e) => `${e.field}: ${e.message}`)
        .join('; ');

      return {
        success: false,
        error: errorMessage,
      };
    } catch (error) {
      return {
        success: false,
        error: `Validation failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Internal validation method (renamed from validateEntity)
   */
  private validateEntityInternal(
    type: EntityType,
    data: any,
    context?: ValidationContext
  ): ValidationResult {
    const errors: ValidationError[] = [];
    const warnings: ValidationWarning[] = [];

    // Detect unexpected fields that might indicate injection attempts
    this.detectUnexpectedFields(type, data);

    // Use Zod schemas for known entity types
    try {
      switch (type) {
        case 'Contact': {
          const contactValidation = this.validateWithZod(
            ContactEntitySchema,
            data
          );
          // Log validation to ensure it's being used
          logger.debug('Contact validation executed', {
            isValid: contactValidation.isValid,
            errorCount: contactValidation.errors.length,
            fields: Object.keys(data),
          });
          return contactValidation;
        }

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

        case 'User':
          this.validateUser(data, errors, warnings);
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
   * Detect unexpected fields that might indicate malicious input
   */
  private detectUnexpectedFields(type: EntityType, data: any): void {
    const expectedFieldsByType: Record<string, string[]> = {
      Contact: [
        'first_name',
        'last_name',
        'full_name',
        'email',
        'phone',
        'company',
        'job_title',
        'title',
        'linkedin_url',
        'twitter_handle',
        'bio',
        'location',
        'avatar_url',
        'notes',
        'source',
        'source_id',
        'emails',
        'phones',
        'video_accounts',
        'tags',
        'meeting_ids',
        'meetingIds',
      ],
      Company: [
        'name',
        'company_name',
        'website',
        'domain',
        'industry',
        'size',
        'founded',
        'founded_year',
        'employee_count',
        'description',
      ],
      Email: ['address', 'type', 'is_primary', 'is_verified', 'verified'],
      Phone: ['number', 'type', 'country_code', 'is_primary'],
      User: ['username', 'email', 'first_name', 'last_name', 'avatar_url'],
      Setting: ['key', 'value', 'category', 'description', 'user_id'],
      Tag: ['name', 'color', 'description'],
      Meeting: [
        'title',
        'start_time',
        'end_time',
        'description',
        'location',
        'meeting_ids',
      ],
    };

    const expectedFields = expectedFieldsByType[type] || [];
    const dataFields = Object.keys(data);

    for (const field of dataFields) {
      if (!expectedFields.includes(field)) {
        // Check for suspicious patterns
        const suspiciousPatterns = [
          'DROP',
          'DELETE',
          'INSERT',
          'UPDATE',
          'SELECT',
          'script',
          'malicious',
        ];
        const hasSuspiciousContent = suspiciousPatterns.some(
          (pattern) =>
            field.toLowerCase().includes(pattern.toLowerCase()) ||
            (typeof data[field] === 'string' &&
              data[field].toLowerCase().includes(pattern.toLowerCase()))
        );

        if (hasSuspiciousContent) {
          logger.warn(
            `Unexpected field '${field}' with suspicious content detected in ${type} entity validation`
          );
        }
      }
    }
  }

  /**
   * Validate User entity
   */
  private validateUser(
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
    } else if (!this.isValidEmail(data.email)) {
      errors.push({
        field: 'email',
        message: 'Invalid email format',
        code: 'INVALID_EMAIL',
      });
    }
  }

  /**
   * Validate search query and return ServiceResult format
   */
  async validateSearchQuery(query: any): Promise<ServiceResult<string>> {
    try {
      // Check if query is a non-empty string
      if (typeof query !== 'string' || query.trim().length === 0) {
        return {
          success: false,
          error: 'Query must be a non-empty string',
        };
      }

      // Check length
      if (query.length > 1000) {
        return {
          success: false,
          error: 'Query is too long (max 1000 characters)',
        };
      }

      // Sanitize query
      const sanitized = this.sanitizeText(query);

      // Check if query is empty after sanitization
      if (sanitized.trim().length === 0) {
        return {
          success: false,
          error: 'Query is empty after sanitization',
        };
      }

      return {
        success: true,
        data: sanitized,
      };
    } catch (error) {
      return {
        success: false,
        error: `Search query validation failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Validate relation and return ServiceResult format
   */
  async validateRelation(
    fromEntityId: string,
    toEntityId: string,
    relationType: string,
    properties?: any
  ): Promise<ServiceResult<any>> {
    try {
      const errors: string[] = [];

      // Validate UUIDs
      if (!this.isValidUUID(fromEntityId)) {
        errors.push('fromEntityId must be a valid UUID');
      }

      if (!this.isValidUUID(toEntityId)) {
        errors.push('toEntityId must be a valid UUID');
      }

      // Validate relation type
      if (!relationType || relationType.trim().length === 0) {
        errors.push('relationType is required');
      }

      // Check for self-relations (only allowed for specific types)
      if (fromEntityId === toEntityId) {
        const allowedSelfRelations = [
          'related_to',
          'similar_to',
          'duplicate_of',
          'merged_into',
        ];

        if (!allowedSelfRelations.includes(relationType)) {
          errors.push(
            `Self-relations are not allowed for relation type: ${relationType}`
          );
        }
      }

      if (errors.length > 0) {
        return {
          success: false,
          error: errors.join('; '),
        };
      }

      // Sanitize properties if provided
      const sanitizedProperties = properties
        ? this.sanitizeProperties(properties)
        : {};

      return {
        success: true,
        data: {
          from: fromEntityId,
          to: toEntityId,
          type: relationType,
          properties: sanitizedProperties,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: `Relation validation failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Validate pagination parameters (overloaded for ServiceResult compatibility)
   */
  validatePagination(
    limit?: number,
    offset?: number
  ): ServiceResult<{ limit: number; offset: number }> {
    try {
      const errors: string[] = [];

      // Default values
      const finalLimit = limit !== undefined ? limit : 50;
      const finalOffset = offset !== undefined ? offset : 0;

      // Validate limit
      if (finalLimit < 1 || finalLimit > 1000) {
        errors.push('Limit must be between 1 and 1000');
      }

      // Validate offset
      if (finalOffset < 0) {
        errors.push('Offset must be non-negative');
      }

      if (errors.length > 0) {
        return {
          success: false,
          error: errors.join('; '),
        };
      }

      return {
        success: true,
        data: {
          limit: finalLimit,
          offset: finalOffset,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: `Pagination validation failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Validate batch of contacts for CSV import
   */
  async validateBatchContacts(
    rows: any[],
    options?: { check_duplicates?: boolean }
  ): Promise<ServiceResult<any>> {
    try {
      const errors: any[] = [];
      let validCount = 0;
      let errorCount = 0;

      // Validate each row
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rowNumber = i + 1;

        // Validate contact entity
        const result = await this.validateEntity('Contact', row);

        if (result.success) {
          validCount++;
        } else {
          errorCount++;
          // Add row number to each error
          if (result.error) {
            errors.push({
              row_number: rowNumber,
              field_name: '',
              error_type: 'VALIDATION_ERROR',
              error_message: result.error,
            });
          }
        }
      }

      return {
        success: true,
        data: {
          valid_count: validCount,
          error_count: errorCount,
          duplicate_count: 0, // TODO: Implement duplicate detection
          errors,
          validated_at: new Date().toISOString(),
        },
      };
    } catch (error) {
      return {
        success: false,
        error: `Batch validation failed: ${(error as Error).message}`,
      };
    }
  }
}
