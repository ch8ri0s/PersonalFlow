// SPDX-License-Identifier: EUPL-1.2
/**
 * Structured Output Validator for PersonalFlow CRM
 * Provides Zod schemas and validation for LLM outputs
 * Ensures data integrity and type safety for extracted entities
 */

import { z } from 'zod';
import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import { safeExecute } from '../../utils/modernErrorHandling';
import {
  ContactSchema,
  CompanySchema,
  EmailSchema,
  PhoneSchema,
  MeetingSchema,
  TagSchema,
  EntitySchema,
  RelationshipSchema,
  EntityExtractionResultSchema,
  LinkedInProfileSchema,
  CompanyDataSchema,
  type ValidationResult,
  type EntityValidationOptions,
} from './validators/StructuredOutputSchemas';

// Re-export all schemas and inferred types for backward compatibility — these
// previously lived in this file and were moved to a leaf module to break a
// circular dependency with the validation helpers.
export * from './validators/StructuredOutputSchemas';

export class StructuredOutputValidator extends BaseService {
  private schemas: Map<string, z.ZodSchema> = new Map();

  constructor(db?: DatabaseService) {
    super('StructuredOutputValidator', db);
  }

  protected async initializeService(): Promise<void> {
    // Register all schemas
    this.schemas.set('Contact', ContactSchema);
    this.schemas.set('Company', CompanySchema);
    this.schemas.set('Email', EmailSchema);
    this.schemas.set('Phone', PhoneSchema);
    this.schemas.set('Meeting', MeetingSchema);
    this.schemas.set('Tag', TagSchema);
    this.schemas.set('Entity', EntitySchema);
    this.schemas.set('Relationship', RelationshipSchema);
    this.schemas.set('EntityExtractionResult', EntityExtractionResultSchema);
    this.schemas.set('LinkedInProfile', LinkedInProfileSchema);
    this.schemas.set('CompanyData', CompanyDataSchema);
  }

  /**
   * Validate a single entity
   */
  async validateEntity(
    data: any,
    entityType?: string,
    options: EntityValidationOptions = {}
  ): Promise<ServiceResult<ValidationResult>> {
    return safeExecute(
      async () => {
        const schema = entityType ? this.schemas.get(entityType) : EntitySchema;
        if (!schema) {
          throw new Error(`Unknown entity type: ${entityType}`);
        }

        const result = schema.safeParse(data);

        if (result.success) {
          // Check confidence threshold if specified
          if (
            options.confidence_threshold &&
            (result.data as any).confidence < options.confidence_threshold
          ) {
            return {
              success: false,
              errors: [
                {
                  code: 'custom',
                  path: ['confidence'],
                  message: `Confidence ${(result.data as any).confidence} below threshold ${options.confidence_threshold}`,
                },
              ] as z.ZodIssue[],
              formatted_errors: [
                `Confidence too low: ${(result.data as any).confidence}`,
              ],
            };
          }

          return {
            success: true,
            data: result.data,
          };
        } else {
          return {
            success: false,
            errors: result.error.issues,
            formatted_errors: result.error.issues.map(
              (issue) => `${issue.path.join('.')}: ${issue.message}`
            ),
          };
        }
      },
      {
        service: this.serviceName,
        operation: 'validateEntity',
      }
    );
  }

  /**
   * Validate multiple entities
   */
  async validateEntities(
    entities: any[],
    options: EntityValidationOptions = {}
  ): Promise<ServiceResult<ValidationResult[]>> {
    return safeExecute(
      async () => {
        const results: ValidationResult[] = [];

        for (const entity of entities) {
          const validationResult = await this.validateEntity(
            entity,
            entity.type,
            options
          );
          if (validationResult.success && validationResult.data) {
            results.push(validationResult.data);
          } else {
            results.push({
              success: false,
              errors: [
                { code: 'custom', path: [], message: 'Validation failed' },
              ] as z.ZodIssue[],
            });
          }
        }

        return results;
      },
      {
        service: this.serviceName,
        operation: 'validateEntities',
      }
    );
  }

  /**
   * Validate relationship data
   */
  async validateRelationship(
    data: any
  ): Promise<ServiceResult<ValidationResult>> {
    const { validateRelationship } =
      await import('./validators/StructuredOutputValidationHelpers');
    return validateRelationship(data, this.serviceName);
  }

  /**
   * Validate LinkedIn profile data
   */
  async validateLinkedInProfile(
    data: any
  ): Promise<ServiceResult<ValidationResult>> {
    const { validateLinkedInProfile } =
      await import('./validators/StructuredOutputValidationHelpers');
    return validateLinkedInProfile(data, this.serviceName);
  }

  /**
   * Validate company data
   */
  async validateCompanyData(
    data: any
  ): Promise<ServiceResult<ValidationResult>> {
    const { validateCompanyData } =
      await import('./validators/StructuredOutputValidationHelpers');
    return validateCompanyData(data, this.serviceName);
  }

  /**
   * Sanitize and clean entity data
   */
  async sanitizeEntity(
    data: any,
    entityType: string
  ): Promise<ServiceResult<Record<string, unknown>>> {
    return safeExecute(
      async () => {
        const { removeNullValues, cleanProperties, applyTypeSanitization } =
          await import('./validators/SanitizationHelpers');

        // Basic sanitization
        const sanitized = { ...data };

        // Remove null values
        removeNullValues(sanitized);

        // Clean properties object
        if (sanitized.properties) {
          cleanProperties(sanitized.properties);
        }

        // Type-specific sanitization
        applyTypeSanitization(entityType, sanitized);

        return sanitized;
      },
      {
        service: this.serviceName,
        operation: 'sanitizeEntity',
      }
    );
  }

  /**
   * Parse and validate JSON from LLM output
   */
  async parseAndValidateJSON(
    jsonString: string,
    schemaName: string,
    options: EntityValidationOptions = {}
  ): Promise<ServiceResult<ValidationResult | ValidationResult[]>> {
    return safeExecute(
      async () => {
        try {
          const { extractJSON } =
            await import('./validators/JSONParserHelpers');

          // Try to extract JSON from the string
          const jsonData = extractJSON(jsonString);

          // Validate using appropriate schema
          if (schemaName === 'entities' && Array.isArray(jsonData)) {
            const result = await this.validateEntities(jsonData, options);
            return (
              result.data || [
                { success: false, errors: [], formatted_errors: [] },
              ]
            );
          } else {
            const result = await this.validateEntity(
              jsonData,
              schemaName,
              options
            );
            return (
              result.data || {
                success: false,
                errors: [],
                formatted_errors: [],
              }
            );
          }
        } catch (error) {
          return {
            success: false,
            errors: [
              {
                code: 'custom',
                path: ['json'],
                message: `JSON parsing failed: ${(error as Error).message}`,
              },
            ] as z.ZodIssue[],
            formatted_errors: [
              `JSON parsing failed: ${(error as Error).message}`,
            ],
          };
        }
      },
      {
        service: this.serviceName,
        operation: 'parseAndValidateJSON',
      }
    );
  }

  /**
   * Get schema for a specific entity type
   */
  getSchema(entityType: string): z.ZodSchema | undefined {
    return this.schemas.get(entityType);
  }

  /**
   * List all available schemas
   */
  getAvailableSchemas(): string[] {
    return Array.from(this.schemas.keys());
  }

  protected async execute<T>(
    operation: () => Promise<T> | T,
    operationName: string
  ): Promise<ServiceResult<T>> {
    return this.withErrorHandling(async () => operation(), operationName);
  }
}
