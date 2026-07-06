// SPDX-License-Identifier: EUPL-1.2
/**
 * Validation Service for Knowledge Graph entities
 * Validates entity data based on type-specific rules with Zod schemas
 */
import type { EntityType } from './EntityService.types';
import type { ServiceResult } from '../../utils/ServiceResultBuilder';
import {
  createPhoneEntitySchema,
  EmailEntitySchema,
  MeetingEntitySchema,
  CompanyEntitySchema,
  ContactEntitySchema,
  VideoConferencePlatformEntitySchema,
  validateContactFormData,
  formatZodErrors,
  type ValidationContext,
  type RegionalFormat,
} from './schemas/ContactValidationSchemas';
import { z } from 'zod';
import { logger } from '../../utils/logger';

// Import from extracted modules
import type {
  ValidationResult,
  ValidationError,
  ValidationWarning,
} from './validation/ValidationTypes';
import {
  isValidUUID,
  sanitizeText,
  sanitizeProperties,
} from './validation/ValidationHelpers';
import {
  validateTag,
  validateSetting,
  validateUser,
  validateGeneric,
} from './validation/EntityValidators';

// Re-export types for external consumers
export type {
  ValidationResult,
  ValidationError,
  ValidationWarning,
} from './validation/ValidationTypes';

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
      return { isValid: true, errors: [], warnings: undefined };
    }

    const formatted = formatZodErrors(result.error);
    const errors: ValidationError[] = [];

    // Convert field errors
    Object.entries(formatted.fieldErrors).forEach(([field, messages]) => {
      messages.forEach((message) => {
        errors.push({ field, message, code: 'VALIDATION_ERROR' });
      });
    });

    // Convert general errors
    formatted.generalErrors.forEach((message) => {
      errors.push({ field: 'general', message, code: 'VALIDATION_ERROR' });
    });

    return { isValid: false, errors, warnings: undefined };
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
      return { isValid: true, errors: [], warnings: undefined };
    }

    const errors: ValidationError[] = [];

    // Convert field errors
    if (result.fieldErrors) {
      Object.entries(result.fieldErrors).forEach(([field, messages]) => {
        messages.forEach((message) => {
          errors.push({ field, message, code: 'VALIDATION_ERROR' });
        });
      });
    }

    // Convert general errors
    if (result.generalErrors) {
      result.generalErrors.forEach((message) => {
        errors.push({ field: 'general', message, code: 'VALIDATION_ERROR' });
      });
    }

    return { isValid: false, errors, warnings: undefined };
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
        if (sanitized.email) sanitized.email = sanitized.email.toLowerCase();
        break;
      case 'Email':
        if (sanitized.address)
          sanitized.address = sanitized.address.toLowerCase();
        break;
      case 'Phone':
        if (sanitized.number)
          sanitized.number = sanitized.number.replace(/[^\d\s\-+().]/g, '');
        break;
      case 'Company':
        if (sanitized.website && !sanitized.website.includes('://')) {
          sanitized.website = `https://${sanitized.website}`;
        }
        break;
    }

    return sanitized;
  }

  // =================================================================
  // ServiceResult-based API (for test compatibility)
  // =================================================================

  /**
   * Validate entity and return ServiceResult format
   */
  async validateEntity(
    type: EntityType | string,
    data: any
  ): Promise<ServiceResult<Record<string, unknown>>> {
    try {
      // Sanitize the data first
      const sanitized = sanitizeProperties({ ...data });

      // Use existing validation logic
      const result = this.validateEntityInternal(type as EntityType, sanitized);

      if (result.isValid) {
        return { success: true, data: sanitized };
      }

      // Format errors into a single error message
      const errorMessage = result.errors
        .map((e) => `${e.field}: ${e.message}`)
        .join('; ');
      return { success: false, error: errorMessage };
    } catch (error) {
      return {
        success: false,
        error: `Validation failed: ${(error as Error).message}`,
      };
    }
  }

  /**
   * Strategy map for Zod schema-based validation
   */
  private readonly zodValidationStrategies: Record<string, () => z.ZodSchema> =
    {
      Contact: () => ContactEntitySchema,
      Company: () => CompanyEntitySchema,
      Email: () => EmailEntitySchema,
      Meeting: () => MeetingEntitySchema,
      VideoConferencePlatform: () => VideoConferencePlatformEntitySchema,
    };

  /**
   * Strategy map for custom validation methods
   */
  private readonly customValidationStrategies: Record<
    string,
    (
      data: any,
      errors: ValidationError[],
      warnings: ValidationWarning[]
    ) => void
  > = {
    Tag: (data, errors, warnings) => validateTag(data, errors, warnings),
    Setting: (data, errors, warnings) =>
      validateSetting(data, errors, warnings),
    User: (data, errors, warnings) => validateUser(data, errors, warnings),
  };

  /**
   * Internal validation method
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

    try {
      // Try Zod schema validation first
      const zodResult = this.tryZodValidation(type, data, context);
      if (zodResult) return zodResult;

      // Try custom validation
      const customValidator = this.customValidationStrategies[type];
      if (customValidator) {
        customValidator(data, errors, warnings);
      } else {
        // Generic validation for unknown entity types
        validateGeneric(data, errors, warnings);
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
   * Try Zod validation for known entity types
   */
  private tryZodValidation(
    type: EntityType,
    data: any,
    context?: ValidationContext
  ): ValidationResult | null {
    // Special case: Phone requires dynamic schema with region
    if (type === 'Phone') {
      return this.validateWithZod(
        createPhoneEntitySchema(context?.region || this.getRegion()),
        data
      );
    }

    // Special case: Contact with logging
    if (type === 'Contact') {
      const result = this.validateWithZod(ContactEntitySchema, data);
      logger.debug('Contact validation executed', {
        isValid: result.isValid,
        errorCount: result.errors.length,
        fields: Object.keys(data),
      });
      return result;
    }

    // Standard Zod validation
    const schemaFactory = this.zodValidationStrategies[type];
    if (schemaFactory) return this.validateWithZod(schemaFactory(), data);

    return null;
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
    const suspiciousPatterns = [
      'DROP',
      'DELETE',
      'INSERT',
      'UPDATE',
      'SELECT',
      'script',
      'malicious',
    ];

    for (const field of dataFields) {
      if (!expectedFields.includes(field)) {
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
   * Validate search query and return ServiceResult format
   */
  async validateSearchQuery(query: any): Promise<ServiceResult<string>> {
    try {
      if (typeof query !== 'string' || query.trim().length === 0) {
        return { success: false, error: 'Query must be a non-empty string' };
      }

      if (query.length > 1000) {
        return {
          success: false,
          error: 'Query is too long (max 1000 characters)',
        };
      }

      const sanitized = sanitizeText(query);

      if (sanitized.trim().length === 0) {
        return { success: false, error: 'Query is empty after sanitization' };
      }

      return { success: true, data: sanitized };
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
  ): Promise<
    ServiceResult<{
      from: string;
      to: string;
      type: string;
      properties: Record<string, unknown>;
    }>
  > {
    try {
      const errors: string[] = [];

      if (!isValidUUID(fromEntityId))
        errors.push('fromEntityId must be a valid UUID');
      if (!isValidUUID(toEntityId))
        errors.push('toEntityId must be a valid UUID');
      if (!relationType || relationType.trim().length === 0)
        errors.push('relationType is required');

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
        return { success: false, error: errors.join('; ') };
      }

      const sanitizedProperties = properties
        ? sanitizeProperties(properties)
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
   * Validate pagination parameters
   */
  validatePagination(
    limit?: number,
    offset?: number
  ): ServiceResult<{ limit: number; offset: number }> {
    try {
      const errors: string[] = [];
      const finalLimit = limit !== undefined ? limit : 50;
      const finalOffset = offset !== undefined ? offset : 0;

      if (finalLimit < 1 || finalLimit > 1000)
        errors.push('Limit must be between 1 and 1000');
      if (finalOffset < 0) errors.push('Offset must be non-negative');

      if (errors.length > 0) {
        return { success: false, error: errors.join('; ') };
      }

      return {
        success: true,
        data: { limit: finalLimit, offset: finalOffset },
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
    _options?: { check_duplicates?: boolean }
  ): Promise<
    ServiceResult<{
      valid_count: number;
      error_count: number;
      duplicate_count: number;
      errors: Array<{
        row_number: number;
        field_name: string;
        error_type: string;
        error_message: string;
      }>;
      validated_at: string;
    }>
  > {
    try {
      const errors: any[] = [];
      let validCount = 0;
      let errorCount = 0;

      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const rowNumber = i + 1;
        const result = await this.validateEntity('Contact', row);

        if (result.success) {
          validCount++;
        } else {
          errorCount++;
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
          duplicate_count: 0,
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
