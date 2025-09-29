/**
 * Structured Output Validator for PersonalFlow CRM
 * Provides Zod schemas and validation for LLM outputs
 * Ensures data integrity and type safety for extracted entities
 */

import { z } from 'zod';
import { BaseService } from '../BaseService';
import type { ServiceResult, DatabaseService } from '../../types/services';
import { safeExecute } from '../../utils/modernErrorHandling';

// Core entity schemas
export const ContactSchema = z.object({
  type: z.literal('Contact'),
  name: z.string(),
  properties: z
    .object({
      first_name: z.string().optional(),
      last_name: z.string().optional(),
      full_name: z.string().optional(),
      email: z.string().email().optional(),
      phone: z.string().optional(),
      company: z.string().optional(),
      title: z.string().optional(),
      job_title: z.string().optional(),
      department: z.string().optional(),
      location: z.string().optional(),
      bio: z.string().optional(),
      notes: z.string().optional(),
      linkedin_url: z.string().url().optional(),
      twitter_url: z.string().url().optional(),
      website: z.string().url().optional(),
      tags: z.array(z.string()).optional(),
    })
    .strict(),
  confidence: z.number().min(0).max(1).optional().default(0.8),
  source: z.string().optional(),
});

export const CompanySchema = z.object({
  type: z.literal('Company'),
  name: z.string(),
  properties: z
    .object({
      company_name: z.string(),
      legal_name: z.string().optional(),
      industry: z.string().optional(),
      description: z.string().optional(),
      website: z.string().url().optional(),
      location: z.string().optional(),
      headquarters: z.string().optional(),
      founded: z.string().optional(),
      size: z.string().optional(),
      employee_count: z.number().optional(),
      revenue: z.string().optional(),
      ticker: z.string().optional(),
      linkedin_url: z.string().url().optional(),
      twitter_url: z.string().url().optional(),
      crunchbase_url: z.string().url().optional(),
      logo_url: z.string().url().optional(),
      specialties: z.array(z.string()).optional(),
      tags: z.array(z.string()).optional(),
    })
    .strict(),
  confidence: z.number().min(0).max(1).optional().default(0.8),
  source: z.string().optional(),
});

export const EmailSchema = z.object({
  type: z.literal('Email'),
  name: z.string().email(),
  properties: z
    .object({
      address: z.string().email(),
      domain: z.string().optional(),
      is_personal: z.boolean().optional(),
      is_work: z.boolean().optional(),
      is_primary: z.boolean().optional(),
      verified: z.boolean().optional(),
    })
    .strict(),
  confidence: z.number().min(0).max(1).optional().default(0.9),
  source: z.string().optional(),
});

export const PhoneSchema = z.object({
  type: z.literal('Phone'),
  name: z.string(),
  properties: z
    .object({
      number: z.string(),
      formatted: z.string().optional(),
      country_code: z.string().optional(),
      area_code: z.string().optional(),
      type: z.enum(['mobile', 'work', 'home', 'fax', 'other']).optional(),
      is_primary: z.boolean().optional(),
      verified: z.boolean().optional(),
    })
    .strict(),
  confidence: z.number().min(0).max(1).optional().default(0.8),
  source: z.string().optional(),
});

export const MeetingSchema = z.object({
  type: z.literal('Meeting'),
  name: z.string(),
  properties: z
    .object({
      title: z.string(),
      description: z.string().optional(),
      start_time: z.string().datetime().optional(),
      end_time: z.string().datetime().optional(),
      location: z.string().optional(),
      meeting_type: z.enum(['in-person', 'video', 'phone', 'other']).optional(),
      status: z
        .enum(['scheduled', 'completed', 'cancelled', 'no-show'])
        .optional(),
      agenda: z.string().optional(),
      notes: z.string().optional(),
      recording_url: z.string().url().optional(),
      calendar_event_id: z.string().optional(),
      video_platforms: z
        .array(
          z.object({
            platform: z.string(),
            meeting_id: z.string().optional(),
            join_url: z.string().url().optional(),
            passcode: z.string().optional(),
          })
        )
        .optional(),
    })
    .strict(),
  confidence: z.number().min(0).max(1).optional().default(0.8),
  source: z.string().optional(),
});

export const TagSchema = z.object({
  type: z.literal('Tag'),
  name: z.string(),
  properties: z
    .object({
      category: z.string().optional(),
      color: z.string().optional(),
      description: z.string().optional(),
    })
    .strict(),
  confidence: z.number().min(0).max(1).optional().default(0.9),
  source: z.string().optional(),
});

// Union schema for all entity types
export const EntitySchema = z.discriminatedUnion('type', [
  ContactSchema,
  CompanySchema,
  EmailSchema,
  PhoneSchema,
  MeetingSchema,
  TagSchema,
]);

// Relationship schemas
export const RelationshipSchema = z.object({
  from_entity_id: z.string().uuid(),
  to_entity_id: z.string().uuid(),
  relation_type: z.enum([
    'has_email',
    'has_phone',
    'works_at',
    'employed_by',
    'attends',
    'participates_in',
    'tagged_with',
    'located_in',
    'founded_by',
    'acquired_by',
    'partner_with',
    'competitor_of',
    'similar_to',
    'related_to',
  ]),
  properties: z.record(z.string(), z.any()).optional(),
  confidence: z.number().min(0).max(1).optional().default(0.8),
  source: z.string().optional(),
});

// Batch extraction schemas
export const EntityExtractionResultSchema = z.object({
  entities: z.array(EntitySchema),
  relationships: z.array(RelationshipSchema).optional(),
  metadata: z
    .object({
      source_text: z.string().optional(),
      extraction_method: z.string().optional(),
      model_used: z.string().optional(),
      timestamp: z.string().datetime().optional(),
      confidence_threshold: z.number().min(0).max(1).optional(),
    })
    .optional(),
});

// LinkedIn profile schema
export const LinkedInProfileSchema = z.object({
  name: z.string().optional(),
  headline: z.string().optional(),
  location: z.string().optional(),
  about: z.string().optional(),
  profile_url: z.string().url().optional(),
  image_url: z.string().url().optional(),
  experience: z
    .array(
      z.object({
        title: z.string(),
        company: z.string(),
        duration: z.string().optional(),
        description: z.string().optional(),
        location: z.string().optional(),
      })
    )
    .optional(),
  education: z
    .array(
      z.object({
        school: z.string(),
        degree: z.string().optional(),
        field: z.string().optional(),
        duration: z.string().optional(),
      })
    )
    .optional(),
  skills: z.array(z.string()).optional(),
  languages: z.array(z.string()).optional(),
  certifications: z.array(z.string()).optional(),
});

// Company data schema
export const CompanyDataSchema = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  industry: z.string().optional(),
  website: z.string().url().optional(),
  location: z.string().optional(),
  size: z.string().optional(),
  founded: z.string().optional(),
  specialties: z.array(z.string()).optional(),
  logo: z.string().url().optional(),
  social_links: z.record(z.string(), z.string().url()).optional(),
  funding: z
    .object({
      stage: z.string().optional(),
      amount: z.string().optional(),
      investors: z.array(z.string()).optional(),
    })
    .optional(),
});

export interface ValidationResult<T = any> {
  success: boolean;
  data?: T;
  errors?: z.ZodIssue[];
  formatted_errors?: string[];
}

export interface EntityValidationOptions {
  strict?: boolean;
  allow_extra_fields?: boolean;
  confidence_threshold?: number;
}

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
    return safeExecute(
      async () => {
        const result = RelationshipSchema.safeParse(data);

        return {
          success: result.success,
          data: result.success ? result.data : undefined,
          errors: result.success ? undefined : result.error.issues,
          formatted_errors: result.success
            ? undefined
            : result.error.issues.map(
                (issue) => `${issue.path.join('.')}: ${issue.message}`
              ),
        };
      },
      {
        service: this.serviceName,
        operation: 'validateRelationship',
      }
    );
  }

  /**
   * Validate LinkedIn profile data
   */
  async validateLinkedInProfile(
    data: any
  ): Promise<ServiceResult<ValidationResult>> {
    return safeExecute(
      async () => {
        const result = LinkedInProfileSchema.safeParse(data);

        return {
          success: result.success,
          data: result.success ? result.data : undefined,
          errors: result.success ? undefined : result.error.issues,
          formatted_errors: result.success
            ? undefined
            : result.error.issues.map(
                (issue) => `${issue.path.join('.')}: ${issue.message}`
              ),
        };
      },
      {
        service: this.serviceName,
        operation: 'validateLinkedInProfile',
      }
    );
  }

  /**
   * Validate company data
   */
  async validateCompanyData(
    data: any
  ): Promise<ServiceResult<ValidationResult>> {
    return safeExecute(
      async () => {
        const result = CompanyDataSchema.safeParse(data);

        return {
          success: result.success,
          data: result.success ? result.data : undefined,
          errors: result.success ? undefined : result.error.issues,
          formatted_errors: result.success
            ? undefined
            : result.error.issues.map(
                (issue) => `${issue.path.join('.')}: ${issue.message}`
              ),
        };
      },
      {
        service: this.serviceName,
        operation: 'validateCompanyData',
      }
    );
  }

  /**
   * Sanitize and clean entity data
   */
  async sanitizeEntity(
    data: any,
    entityType: string
  ): Promise<ServiceResult<any>> {
    return safeExecute(
      async () => {
        // Basic sanitization
        const sanitized = { ...data };

        // Remove null values
        Object.keys(sanitized).forEach((key) => {
          if (sanitized[key] === null) {
            delete sanitized[key];
          }
        });

        // Clean properties object
        if (sanitized.properties) {
          Object.keys(sanitized.properties).forEach((key) => {
            const value = sanitized.properties[key];
            if (value === null || value === '' || value === undefined) {
              delete sanitized.properties[key];
            } else if (typeof value === 'string') {
              sanitized.properties[key] = value.trim();
            }
          });
        }

        // Type-specific sanitization
        if (entityType === 'Contact') {
          // Ensure full_name is constructed if missing
          if (
            !sanitized.properties?.full_name &&
            (sanitized.properties?.first_name ||
              sanitized.properties?.last_name)
          ) {
            sanitized.properties.full_name =
              `${sanitized.properties.first_name || ''} ${sanitized.properties.last_name || ''}`.trim();
          }

          // Normalize email
          if (sanitized.properties?.email) {
            sanitized.properties.email =
              sanitized.properties.email.toLowerCase();
          }
        } else if (entityType === 'Company') {
          // Ensure company_name exists
          if (!sanitized.properties?.company_name && sanitized.name) {
            sanitized.properties.company_name = sanitized.name;
          }
        } else if (entityType === 'Email') {
          // Normalize email address
          if (sanitized.properties?.address) {
            sanitized.properties.address =
              sanitized.properties.address.toLowerCase();
            sanitized.name = sanitized.properties.address;

            // Extract domain
            const domain = sanitized.properties.address.split('@')[1];
            if (domain) {
              sanitized.properties.domain = domain;
            }
          }
        }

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
          // Try to extract JSON from the string
          let jsonData;
          try {
            jsonData = JSON.parse(jsonString);
          } catch (parseError) {
            // Try to extract JSON from text that might contain extra content
            const jsonMatch =
              jsonString.match(/\{.*\}/s) || jsonString.match(/\[.*\]/s);
            if (jsonMatch) {
              jsonData = JSON.parse(jsonMatch[0]);
            } else {
              throw new Error(
                `Could not extract valid JSON from: ${jsonString.substring(0, 100)}...`
              );
            }
          }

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

// Export schema types for use in other services
export type ContactData = z.infer<typeof ContactSchema>;
export type CompanyData = z.infer<typeof CompanySchema>;
export type EmailData = z.infer<typeof EmailSchema>;
export type PhoneData = z.infer<typeof PhoneSchema>;
export type MeetingData = z.infer<typeof MeetingSchema>;
export type TagData = z.infer<typeof TagSchema>;
export type EntityData = z.infer<typeof EntitySchema>;
export type RelationshipData = z.infer<typeof RelationshipSchema>;
export type LinkedInProfileData = z.infer<typeof LinkedInProfileSchema>;
export type CompanyExtractedData = z.infer<typeof CompanyDataSchema>;
