import type { ServiceResult } from '../../types/services';
import {
  safeExecute,
  createFailureResult,
  createSuccessResult,
} from '../../utils/modernErrorHandling';
import type { EntityType } from './EntityService';

export interface ValidationRule {
  field: string;
  required?: boolean;
  type?: 'string' | 'number' | 'boolean' | 'email' | 'phone' | 'date' | 'uuid';
  minLength?: number;
  maxLength?: number;
  pattern?: RegExp;
  validator?: (value: any) => boolean;
  sanitizer?: (value: any) => any;
}

export interface EntityValidationSchema {
  type: EntityType;
  rules: ValidationRule[];
}

/**
 * Input validation service for Knowledge Graph entities
 * Prevents SQL injection, XSS, and data corruption
 */
export class ValidationService {
  private schemas: Map<EntityType, ValidationRule[]> = new Map();

  constructor() {
    this.initializeSchemas();
  }

  /**
   * Validate entity data before creation/update
   */
  async validateEntity(
    entityType: EntityType,
    data: Record<string, any>
  ): Promise<ServiceResult<Record<string, any>>> {
    return safeExecute(
      async () => {
        const schema = this.schemas.get(entityType);
        if (!schema) {
          throw new Error(
            `No validation schema found for entity type: ${entityType}`
          );
        }

        const validatedData: Record<string, any> = {};
        const errors: string[] = [];

        // Validate each field according to schema
        for (const rule of schema) {
          const value = data[rule.field];

          // Check required fields
          if (
            rule.required &&
            (value === undefined || value === null || value === '')
          ) {
            errors.push(`${rule.field} is required`);
            continue;
          }

          // Skip validation for optional empty fields
          if (
            !rule.required &&
            (value === undefined || value === null || value === '')
          ) {
            continue;
          }

          // Type validation
          if (rule.type && !this.validateType(value, rule.type)) {
            errors.push(`${rule.field} must be of type ${rule.type}`);
            continue;
          }

          // Length validation
          if (typeof value === 'string') {
            if (rule.minLength && value.length < rule.minLength) {
              errors.push(
                `${rule.field} must be at least ${rule.minLength} characters`
              );
              continue;
            }
            if (rule.maxLength && value.length > rule.maxLength) {
              errors.push(
                `${rule.field} must be no more than ${rule.maxLength} characters`
              );
              continue;
            }
          }

          // Pattern validation
          if (
            rule.pattern &&
            typeof value === 'string' &&
            !rule.pattern.test(value)
          ) {
            errors.push(`${rule.field} format is invalid`);
            continue;
          }

          // Custom validation
          if (rule.validator && !rule.validator(value)) {
            errors.push(`${rule.field} failed custom validation`);
            continue;
          }

          // Sanitize the value
          const sanitizedValue = rule.sanitizer
            ? rule.sanitizer(value)
            : this.sanitizeValue(value);
          validatedData[rule.field] = sanitizedValue;
        }

        // Check for unexpected fields (potential injection attempt)
        for (const field in data) {
          if (!schema.some((rule) => rule.field === field)) {
            // Log potential injection attempt but don't fail
            console.warn(
              `Unexpected field '${field}' in ${entityType} data - potential injection attempt`
            );
          }
        }

        if (errors.length > 0) {
          throw new Error(`Validation errors: ${errors.join(', ')}`);
        }

        return validatedData;
      },
      {
        service: 'ValidationService',
        operation: 'validateEntity',
      }
    );
  }

  /**
   * Validate and sanitize search queries to prevent SQL injection
   */
  async validateSearchQuery(
    query: string,
    entityType?: EntityType
  ): Promise<ServiceResult<string>> {
    return safeExecute(
      async () => {
        if (!query || typeof query !== 'string') {
          throw new Error('Search query must be a non-empty string');
        }

        // Length limits to prevent DoS
        if (query.length > 1000) {
          throw new Error('Search query too long (max 1000 characters)');
        }

        // Sanitize for SQL injection prevention
        const sanitized = query
          .replace(/['"`;\\]/g, '') // Remove SQL injection characters
          .replace(/<script[^>]*>.*<\/script>/gi, '') // Remove script tags
          .replace(/[<>]/g, '') // Remove HTML tags
          .trim();

        if (sanitized.length === 0) {
          throw new Error('Search query is empty after sanitization');
        }

        return sanitized;
      },
      {
        service: 'ValidationService',
        operation: 'validateSearchQuery',
      }
    );
  }

  /**
   * Validate relation data
   */
  async validateRelation(
    fromEntityId: string,
    toEntityId: string,
    relationType: string,
    properties?: Record<string, any>
  ): Promise<
    ServiceResult<{
      from: string;
      to: string;
      type: string;
      properties?: Record<string, any>;
    }>
  > {
    return safeExecute(
      async () => {
        const errors: string[] = [];

        // Validate entity IDs are UUIDs
        if (!this.isValidUUID(fromEntityId)) {
          errors.push('fromEntityId must be a valid UUID');
        }
        if (!this.isValidUUID(toEntityId)) {
          errors.push('toEntityId must be a valid UUID');
        }

        // Validate relation type
        if (
          !relationType ||
          typeof relationType !== 'string' ||
          relationType.length === 0
        ) {
          errors.push(
            'relationType is required and must be a non-empty string'
          );
        }

        // Prevent self-relations unless explicitly allowed
        if (fromEntityId === toEntityId) {
          const allowedSelfRelations = [
            'related_to',
            'duplicate_of',
            'version_of',
          ];
          if (!allowedSelfRelations.includes(relationType)) {
            errors.push(
              'Self-relations are not allowed for this relation type'
            );
          }
        }

        // Validate properties if provided
        let validatedProperties: Record<string, any> | undefined;
        if (properties) {
          validatedProperties = {};
          for (const [key, value] of Object.entries(properties)) {
            // Sanitize property keys and values
            const sanitizedKey = this.sanitizeValue(key) as string;
            const sanitizedValue = this.sanitizeValue(value);

            if (sanitizedKey && sanitizedKey.length > 0) {
              validatedProperties[sanitizedKey] = sanitizedValue;
            }
          }
        }

        if (errors.length > 0) {
          throw new Error(`Relation validation errors: ${errors.join(', ')}`);
        }

        return {
          from: fromEntityId,
          to: toEntityId,
          type: relationType,
          properties: validatedProperties,
        };
      },
      {
        service: 'ValidationService',
        operation: 'validateRelation',
      }
    );
  }

  /**
   * Validate pagination parameters
   */
  validatePagination(
    limit?: number,
    offset?: number
  ): ServiceResult<{ limit: number; offset: number }> {
    const errors: string[] = [];

    // Default and validate limit
    const validatedLimit = limit || 50;
    if (validatedLimit < 1 || validatedLimit > 1000) {
      errors.push('Limit must be between 1 and 1000');
    }

    // Default and validate offset
    const validatedOffset = offset || 0;
    if (validatedOffset < 0) {
      errors.push('Offset must be non-negative');
    }

    if (errors.length > 0) {
      return createFailureResult(
        `Pagination validation errors: ${errors.join(', ')}`,
        {
          service: 'ValidationService',
          operation: 'validatePagination',
        }
      );
    }

    return createSuccessResult({
      limit: validatedLimit,
      offset: validatedOffset,
    });
  }

  // Private helper methods

  private initializeSchemas(): void {
    // Contact validation schema
    this.schemas.set('Contact', [
      {
        field: 'first_name',
        type: 'string',
        maxLength: 100,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'last_name',
        type: 'string',
        maxLength: 100,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'email',
        type: 'email',
        maxLength: 254,
        sanitizer: (v) => this.sanitizeEmail(v),
      },
      {
        field: 'phone',
        type: 'phone',
        sanitizer: (v) => this.sanitizePhone(v),
      },
      {
        field: 'company',
        type: 'string',
        maxLength: 200,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'title',
        type: 'string',
        maxLength: 100,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'bio',
        type: 'string',
        maxLength: 1000,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'linkedin_url',
        type: 'string',
        pattern: /^https:\/\/www\.linkedin\.com\/in\/[\w-]+\/?$/,
      },
      {
        field: 'twitter_handle',
        type: 'string',
        pattern: /^@?[A-Za-z0-9_]+$/,
        maxLength: 15,
      },
    ]);

    // Company validation schema
    this.schemas.set('Company', [
      {
        field: 'name',
        required: true,
        type: 'string',
        minLength: 1,
        maxLength: 200,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'website',
        type: 'string',
        pattern: /^https?:\/\/[\w\-._~:/?#[\]@!$&'()*+,;=.]+$/,
      },
      {
        field: 'industry',
        type: 'string',
        maxLength: 100,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'size',
        type: 'string',
        validator: (v) =>
          ['startup', 'small', 'medium', 'large', 'enterprise'].includes(v),
      },
      {
        field: 'description',
        type: 'string',
        maxLength: 2000,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'founded_year',
        type: 'number',
        validator: (v) => v > 1800 && v <= new Date().getFullYear(),
      },
      {
        field: 'employee_count',
        type: 'number',
        validator: (v) => v >= 0 && v <= 10000000,
      },
    ]);

    // Email validation schema
    this.schemas.set('Email', [
      {
        field: 'address',
        required: true,
        type: 'email',
        maxLength: 254,
        sanitizer: (v) => this.sanitizeEmail(v),
      },
      {
        field: 'type',
        type: 'string',
        validator: (v) => ['personal', 'work', 'other'].includes(v),
      },
      { field: 'verified', type: 'boolean' },
    ]);

    // Phone validation schema
    this.schemas.set('Phone', [
      {
        field: 'number',
        required: true,
        type: 'phone',
        sanitizer: (v) => this.sanitizePhone(v),
      },
      {
        field: 'type',
        type: 'string',
        validator: (v) =>
          ['mobile', 'home', 'work', 'fax', 'other'].includes(v),
      },
      { field: 'country_code', type: 'string', pattern: /^\+\d{1,3}$/ },
    ]);

    // User validation schema
    this.schemas.set('User', [
      {
        field: 'username',
        required: true,
        type: 'string',
        minLength: 3,
        maxLength: 50,
        pattern: /^[a-zA-Z0-9_-]+$/,
      },
      {
        field: 'email',
        required: true,
        type: 'email',
        maxLength: 254,
        sanitizer: (v) => this.sanitizeEmail(v),
      },
      {
        field: 'first_name',
        type: 'string',
        maxLength: 100,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'last_name',
        type: 'string',
        maxLength: 100,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'avatar_url',
        type: 'string',
        pattern: /^https?:\/\/[\w\-._~:/?#[\]@!$&'()*+,;=.]+$/,
      },
    ]);

    // Setting validation schema
    this.schemas.set('Setting', [
      {
        field: 'key',
        required: true,
        type: 'string',
        minLength: 1,
        maxLength: 100,
        pattern: /^[a-z0-9._]+$/,
      },
      { field: 'value', required: true },
      {
        field: 'category',
        type: 'string',
        maxLength: 50,
        sanitizer: (v) => this.sanitizeText(v),
      },
      {
        field: 'description',
        type: 'string',
        maxLength: 500,
        sanitizer: (v) => this.sanitizeText(v),
      },
      { field: 'user_id', type: 'uuid' },
    ]);
  }

  private validateType(value: any, type: string): boolean {
    switch (type) {
      case 'string':
        return typeof value === 'string';
      case 'number':
        return typeof value === 'number' && !isNaN(value);
      case 'boolean':
        return typeof value === 'boolean';
      case 'email':
        return typeof value === 'string' && this.isValidEmail(value);
      case 'phone':
        return typeof value === 'string' && this.isValidPhone(value);
      case 'date':
        return (
          value instanceof Date ||
          (typeof value === 'string' && !isNaN(Date.parse(value)))
        );
      case 'uuid':
        return typeof value === 'string' && this.isValidUUID(value);
      default:
        return true;
    }
  }

  private isValidEmail(email: string): boolean {
    const emailRegex =
      /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    return emailRegex.test(email);
  }

  private isValidPhone(phone: string): boolean {
    const phoneRegex = /^\+?[1-9]\d{1,14}$|^\+?\d{10,15}$/;
    return phoneRegex.test(phone.replace(/[\s()-]/g, ''));
  }

  private isValidUUID(uuid: string): boolean {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(uuid);
  }

  private sanitizeValue(value: any): any {
    if (typeof value === 'string') {
      return this.sanitizeText(value);
    }
    if (typeof value === 'object' && value !== null) {
      // Recursively sanitize object properties
      const sanitized: any = {};
      for (const [key, val] of Object.entries(value)) {
        sanitized[this.sanitizeText(key)] = this.sanitizeValue(val);
      }
      return sanitized;
    }
    return value;
  }

  private sanitizeText(text: string): string {
    if (!text || typeof text !== 'string') return '';

    return text
      .replace(/<script[^>]*>.*<\/script>/gi, '') // Remove script tags
      .replace(/<[^>]*>/g, '') // Remove HTML tags
      .replace(/['"`;\\]/g, '') // Remove SQL injection characters
      .trim();
  }

  private sanitizeEmail(email: string): string {
    if (!email || typeof email !== 'string') return '';
    return email.toLowerCase().trim();
  }

  private sanitizePhone(phone: string): string {
    if (!phone || typeof phone !== 'string') return '';
    // Remove all non-digit characters except + (for country code)
    return phone.replace(/[^\d+]/g, '');
  }
}
