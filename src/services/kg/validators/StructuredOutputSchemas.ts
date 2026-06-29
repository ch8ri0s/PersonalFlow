// SPDX-License-Identifier: EUPL-1.2
/**
 * Structured Output Schemas for PersonalFlow CRM
 *
 * Zod schemas and inferred types for validating LLM outputs. Extracted from
 * StructuredOutputValidator.ts to break the circular dependency between the
 * validator service class and its pure-function validation helpers, which need
 * the schemas at module-evaluation time. These are re-exported from
 * StructuredOutputValidator.ts for backward compatibility.
 */

import { z } from 'zod';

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
