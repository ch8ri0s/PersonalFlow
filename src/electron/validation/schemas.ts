// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines -- Validation schemas for all IPC handlers require comprehensive definitions */
/**
 * Zod Validation Schemas for IPC Handlers
 * Provides type-safe validation for all handler inputs
 */
import * as path from 'node:path';
import { z } from 'zod';

// ===== COMMON SCHEMAS =====
export const uuidSchema = z.string().uuid();

/**
 * Safe file path schema — blocks path traversal sequences.
 * Server-side handler should additionally verify the resolved path
 * is within the user's home directory using app.getPath('home').
 */
export const safeFilePathSchema = z
  .string()
  .min(1)
  .refine(
    (val) => {
      // Block null bytes and path traversal sequences.
      // Symlink resolution happens at the handler level via fs.realpathSync.
      if (val.includes('\0')) return false;
      return !val.includes('..') && path.isAbsolute(val);
    },
    { message: 'Invalid file path: path traversal is not allowed' }
  );
export const emailSchema = z.string().email();
export const dateSchema = z.union([z.string().datetime(), z.date()]);

// ===== ENTITY TYPE SCHEMAS =====
export const entityTypeSchema = z.enum([
  'User',
  'Contact',
  'Company',
  'Tag',
  'Email',
  'Phone',
  'SocialProfile',
  'Meeting',
  'Call',
  'Note',
  'Activity',
  'Setting',
  'Preference',
  'Consent',
  'Integration',
  'VideoConferencePlatform',
  'EmailProvider',
  'SyncState', // Apple Contacts sync state tracking
  'SyncConfig', // Integration sync configuration
  'AuditLog', // Audit trail entities (Story 6-4)
]);

// ===== ENTITY OPERATION SCHEMAS =====
export const entityCreateSchema = z.object({
  type: entityTypeSchema,
  data: z.record(z.string(), z.any()), // Will be validated based on entity type
});

export const entityCreateWithDuplicateCheckSchema = z.object({
  type: entityTypeSchema,
  data: z.record(z.string(), z.any()), // Will be validated based on entity type
  options: z
    .object({
      user_id: z.string().optional(),
      confidence: z.number().min(0).max(1).optional(),
      source: z.string().optional(),
      skip_duplicate_check: z.boolean().optional(),
      similarity_threshold: z.number().min(0).max(1).optional(),
      max_duplicates: z.number().int().positive().max(20).optional(),
    })
    .optional(),
});

export const entityGetSchema = z.object({
  id: uuidSchema,
});

// ===== TYPE-SPECIFIC UPDATE SCHEMAS (Security Enhancement) =====

// Contact update data schema
const contactUpdateDataSchema = z
  .object({
    first_name: z.string().min(1).max(255).optional(),
    last_name: z.string().min(1).max(255).optional(),
    title: z.string().max(255).optional(),
    job_title: z.string().max(255).optional(),
    bio: z.string().max(10000).optional(),
    linkedin_url: z.string().url().optional().or(z.literal('')),
    company: z.string().max(255).optional(),
    company_id: uuidSchema.optional(),
    location: z.string().max(500).optional(),
    website: z.string().url().optional().or(z.literal('')),
    notes: z.string().max(10000).optional(),
  })
  .passthrough(); // Allow additional fields for flexibility

// Email update data schema
const emailUpdateDataSchema = z
  .object({
    address: emailSchema.optional(),
    type: z.enum(['work', 'personal', 'other']).optional(),
    is_verified: z.boolean().optional(),
    is_primary: z.boolean().optional(),
  })
  .passthrough();

// Phone update data schema
const phoneUpdateDataSchema = z
  .object({
    number: z
      .string()
      .regex(/^\+?[\d\s\-()]+$/)
      .optional(),
    type: z.enum(['mobile', 'work', 'home', 'fax', 'other']).optional(),
    country_code: z.string().max(5).optional(),
    is_primary: z.boolean().optional(),
  })
  .passthrough();

// Company update data schema
const companyUpdateDataSchema = z
  .object({
    name: z.string().min(1).max(255).optional(),
    industry: z.string().max(255).optional(),
    size: z.string().max(50).optional(),
    website: z.string().url().optional().or(z.literal('')),
    description: z.string().max(5000).optional(),
    location: z.string().max(500).optional(),
    founded: z.string().max(50).optional(),
  })
  .passthrough();

// Generic update schema (fallback for other entity types)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const genericUpdateDataSchema = z.record(z.string(), z.any());

// Update schema with optional type field for backward compatibility
// When type is provided, apply type-specific validation
export const entityUpdateSchema = z
  .object({
    id: uuidSchema,
    type: entityTypeSchema.optional(), // Optional for backward compatibility
    data: z.record(z.string(), z.any()),
  })
  .superRefine((val, ctx) => {
    // Apply type-specific validation if type is provided
    if (val.type) {
      let schema: z.ZodType<any> | null = null;
      switch (val.type) {
        case 'Contact':
          schema = contactUpdateDataSchema;
          break;
        case 'Email':
          schema = emailUpdateDataSchema;
          break;
        case 'Phone':
          schema = phoneUpdateDataSchema;
          break;
        case 'Company':
          schema = companyUpdateDataSchema;
          break;
        default:
          // No specific validation for other types
          return;
      }

      if (schema) {
        const result = schema.safeParse(val.data);
        if (!result.success) {
          result.error.issues.forEach((issue) => {
            ctx.addIssue({
              ...issue,
              path: ['data', ...issue.path],
            });
          });
        }
      }
    }
  });

/**
 * Validate update data against type-specific schema.
 * Used by entity update handler to enforce validation
 * even when renderer omits the entity type.
 */
export function validateUpdateDataByType(
  type: string,
  data: Record<string, any>
): { success: true } | { success: false; error: string } {
  let schema: z.ZodType<any> | null = null;
  switch (type) {
    case 'Contact':
      schema = contactUpdateDataSchema;
      break;
    case 'Email':
      schema = emailUpdateDataSchema;
      break;
    case 'Phone':
      schema = phoneUpdateDataSchema;
      break;
    case 'Company':
      schema = companyUpdateDataSchema;
      break;
    default:
      return { success: true };
  }

  const result = schema.safeParse(data);
  if (!result.success) {
    return {
      success: false,
      error: result.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; '),
    };
  }
  return { success: true };
}

export const entityDeleteSchema = z.object({
  id: uuidSchema,
});

export const entityGetCascadeImpactSchema = z.object({
  id: uuidSchema,
});

export const entityRestoreSchema = z.object({
  id: uuidSchema,
  deleted_at: z.string(), // ISO timestamp of deletion (for matching cascaded items)
});

export const entitySearchSchema = z.object({
  type: entityTypeSchema.optional(),
  query: z.string().optional(),
  properties: z.record(z.string(), z.any()).optional(),
  limit: z.number().int().positive().max(1000).optional().default(100),
  offset: z.number().int().nonnegative().optional().default(0),
});

export const entityBatchGetSchema = z.object({
  ids: z.array(uuidSchema).min(1).max(1000),
});

export const entityQuerySchema = z.object({
  type: entityTypeSchema.optional(),
  filters: z.record(z.string(), z.any()).optional(),
  limit: z.number().int().positive().max(1000).optional().default(100),
  offset: z.number().int().nonnegative().optional().default(0),
  order_by: z.string().optional(),
});

export const entityNavigationSchema = z.object({
  current_id: uuidSchema,
  type: entityTypeSchema.optional(),
});

// ===== RELATIONSHIP OPERATION SCHEMAS =====
export const relationTypeSchema = z.enum([
  'has_email',
  'has_phone',
  'has_social_profile',
  'has_note',
  'works_at',
  'participated_in',
  'tagged_with',
  'part_of',
  'has_setting',
  'has_preference',
  'has_consent',
  'has_integration',
]);

export const relationCreateSchema = z.object({
  from_entity_id: uuidSchema,
  to_entity_id: uuidSchema,
  relation_type: relationTypeSchema,
  properties: z.record(z.string(), z.any()).optional(),
});

export const relationGetSchema = z.object({
  from_entity_id: uuidSchema.optional(),
  to_entity_id: uuidSchema.optional(),
  relation_type: relationTypeSchema.optional(),
});

export const relationDeleteSchema = z.object({
  id: uuidSchema,
});

export const relationTraverseSchema = z.object({
  entity_id: uuidSchema,
  relation_type: relationTypeSchema.optional(),
  depth: z.number().int().min(1).max(5).optional().default(1),
  direction: z
    .enum(['outgoing', 'incoming', 'both'])
    .optional()
    .default('both'),
});

export const relationBatchGetSchema = z.object({
  entity_ids: z.array(uuidSchema).min(1).max(1000),
  relation_types: z.array(relationTypeSchema).max(20).optional(),
});

export const relationQuerySchema = z.object({
  from_entity_id: z.union([uuidSchema, z.array(uuidSchema)]).optional(),
  to_entity_id: z.union([uuidSchema, z.array(uuidSchema)]).optional(),
  relation_type: relationTypeSchema.optional(),
  limit: z.number().int().positive().max(1000).optional(),
  offset: z.number().int().nonnegative().optional(),
});

// ===== SEARCH OPERATION SCHEMAS =====
export const searchByNameSchema = z.object({
  name: z.string().min(1),
  entity_type: entityTypeSchema.optional(),
  limit: z.number().int().positive().max(100).optional().default(10),
});

export const searchByEmailSchema = z.object({
  email: emailSchema,
  include_related: z.boolean().optional().default(true),
});

export const searchSemanticSchema = z.object({
  query: z.string().min(1),
  entity_types: z.array(entityTypeSchema).optional(),
  limit: z.number().int().positive().max(100).optional().default(10),
  threshold: z.number().min(0).max(1).optional().default(0.7),
});

export const searchDuplicatesSchema = z.object({
  entity_type: entityTypeSchema,
  properties: z.record(z.string(), z.any()),
  threshold: z.number().min(0).max(1).optional().default(0.8),
});

export const searchByPhoneSchema = z.object({
  phone: z.string().min(1),
  include_related: z.boolean().optional().default(true),
});

export const searchFullTextSchema = z.object({
  query: z.string().min(1),
  entity_types: z.array(entityTypeSchema).optional(),
  limit: z.number().int().positive().max(100).optional().default(10),
});

export const searchCompanyDashboardSchema = z.object({
  search: z.string().optional(),
  industry: z.string().optional(),
  limit: z.number().int().positive().max(1000).optional().default(50),
  offset: z.number().int().nonnegative().optional().default(0),
  order_by: z
    .enum(['name', 'contact_count', 'created_at'])
    .optional()
    .default('name'),
  order_direction: z.enum(['ASC', 'DESC']).optional().default('ASC'),
});

// Story 3-5: Find path between two entities in Knowledge Graph
export const searchFindPathSchema = z.object({
  from_entity_id: uuidSchema,
  to_entity_id: uuidSchema,
  max_depth: z.number().int().min(1).max(6).optional().default(3),
});

// Story 3-7: Find all paths between two entities (alternate paths)
export const searchFindAllPathsSchema = z.object({
  from_entity_id: uuidSchema,
  to_entity_id: uuidSchema,
  max_depth: z.number().int().min(1).max(6).optional().default(6),
  max_paths: z.number().int().min(1).max(10).optional().default(5),
});

// Story 3-6: Explore 2nd and 3rd degree connections
export const searchGetConnectionDegreesSchema = z.object({
  entity_id: uuidSchema,
});

export const searchGetConnectionsByDegreeSchema = z.object({
  entity_id: uuidSchema,
  degree: z.union([z.literal(2), z.literal(3)]),
  limit: z.number().int().min(1).max(100).optional().default(20),
  offset: z.number().int().min(0).optional().default(0),
});

// ===== WORKFLOW OPERATION SCHEMAS =====
export const workflowCreateContactSchema = z.object({
  contact_data: z.record(z.string(), z.any()).default({}), // Contact data payload
  create_relations: z.boolean().optional().default(true),
});

export const workflowUpdateContactSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
  contact_data: z.record(z.string(), z.any()).optional().default({}),
  add_emails: z
    .array(
      z.object({
        address: z.string().email(),
        type: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
        is_verified: z.boolean().optional().default(false),
      })
    )
    .optional()
    .default([]),
  remove_emails: z.array(z.string()).optional().default([]),
  update_emails: z
    .array(
      z.object({
        id: z.string(),
        address: z.string().optional(),
        type: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
      })
    )
    .optional()
    .default([]),
  add_phones: z
    .array(
      z.object({
        number: z.string(),
        type: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
        country_code: z.string().optional().default(''),
      })
    )
    .optional()
    .default([]),
  remove_phones: z.array(z.string()).optional().default([]),
  update_phones: z
    .array(
      z.object({
        id: z.string(),
        number: z.string().optional(),
        type: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
      })
    )
    .optional()
    .default([]),
  add_video_accounts: z
    .array(
      z.object({
        platform: z.enum(['zoom', 'teams', 'google_meet', 'webex', 'other']),
        account_id: z.string(),
        personal_link: z.string().optional().default(''),
        display_name: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
        type: z.enum(['personal', 'work']).optional(),
      })
    )
    .optional()
    .default([]),
  remove_video_accounts: z.array(z.string()).optional().default([]),
  update_video_accounts: z
    .array(
      z.object({
        id: z.string(),
        personal_link: z.string().optional().default(''),
        display_name: z.string().optional().default(''),
        is_primary: z.boolean().optional().default(false),
        type: z.enum(['personal', 'work']).optional(),
      })
    )
    .optional()
    .default([]),
  user_id: z.string().optional(),
});

export const workflowMergeEntitiesSchema = z.object({
  primary_entity_id: z.string().min(1, 'Primary entity ID is required'),
  duplicate_entity_ids: z
    .array(z.string())
    .min(1, 'At least one duplicate ID required'),
  merge_strategy: z
    .enum(['properties', 'confidence', 'manual'])
    .default('properties'),
  merge_relations: z.boolean().optional(),
  custom_properties: z.record(z.string(), z.any()).optional(),
  user_id: z.string().optional(),
});

export const workflowPreviewMergeSchema = z.object({
  primary_entity_id: z.string().min(1, 'Primary entity ID is required'),
  duplicate_entity_ids: z
    .array(z.string())
    .min(1, 'At least one duplicate ID required'),
  merge_strategy: z
    .enum(['properties', 'confidence', 'manual'])
    .optional()
    .default('properties'),
});

export const workflowFindMergeCandidatesSchema = z.object({
  entity_id: z.string().min(1, 'Entity ID is required'),
  threshold: z.number().min(0).max(1).optional().default(0.8),
});

export const workflowImportSchema = z.object({
  data: z.any(), // Data to import (flexible format)
  format: z.string().min(1), // Format type (csv, json, etc)
  options: z.record(z.string(), z.any()).optional(),
});

export const workflowDeduplicateAllSchema = z.object({
  entity_type: entityTypeSchema.optional(),
  threshold: z.number().min(0).max(1).optional().default(0.8),
  auto_merge: z.boolean().optional().default(false),
});

export const workflowCheckDuplicatesSchema = z.object({
  first_name: z.string().optional().default(''),
  last_name: z.string().optional().default(''),
  emails: z
    .array(
      z.object({
        value: z.string(),
        is_primary: z.boolean().optional(),
      })
    )
    .optional()
    .default([]),
  phones: z
    .array(
      z.object({
        value: z.string(),
        is_primary: z.boolean().optional(),
      })
    )
    .optional()
    .default([]),
  job_title: z.string().optional().default(''),
  company: z.string().optional().default(''),
});

// Video platform schema for meeting IDs
export const videoPlatformSchema = z.object({
  platform: z.enum(['zoom', 'teams', 'google_meet', 'webex', 'other']),
  account_id: z.string().min(1, 'Account ID required'),
  personal_link: z.string().url().optional(),
  display_name: z.string().optional(),
  is_primary: z.boolean().optional().default(false),
  type: z.enum(['personal', 'work']).optional(),
});

// Contact streamlined creation schema (accepts snake_case for backend compatibility)
// Uses preprocess to handle undefined values from frontend
export const workflowStreamlinedCreateSchema = z
  .object({
    streamlined_data: z.object({
      first_name: z.string().min(1, 'First name is required'),
      last_name: z.string().min(1, 'Last name is required'),
      job_title: z.preprocess(
        (val) => (val === undefined ? '' : val),
        z.string().optional().default('')
      ),
      company: z.preprocess(
        (val) => (val === undefined ? '' : val),
        z.string().optional().default('')
      ),
      notes: z.preprocess(
        (val) => (val === undefined ? '' : val),
        z.string().optional().default('')
      ),
      linkedin_url: z.preprocess(
        (val) => (val === undefined ? undefined : val),
        z.string().optional()
      ),
      meeting_ids: z.preprocess(
        (val) => (val === undefined ? [] : val),
        z
          .array(
            z.union([
              z.string(), // Legacy support for string IDs
              videoPlatformSchema, // New structured video platform data
            ])
          )
          .optional()
          .default([])
      ),
      company_id: z.preprocess(
        (val) => (val === undefined ? undefined : val),
        z.string().optional()
      ),
      emails: z.preprocess(
        (val) => (val === undefined ? [] : val),
        z
          .array(
            z.object({
              address: z.string().email(),
              is_primary: z.boolean().optional().default(false),
              type: z.string().optional().default('work'),
              is_verified: z.boolean().optional().default(false),
            })
          )
          .optional()
          .default([])
      ),
      phones: z.preprocess(
        (val) => (val === undefined ? [] : val),
        z
          .array(
            z.object({
              number: z.string(),
              is_primary: z.boolean().optional().default(false),
              type: z.string().optional().default('mobile'),
              country_code: z.string().optional().default(''),
            })
          )
          .optional()
          .default([])
      ),
    }),
    workflow_options: z
      .object({
        background_mode: z.boolean().optional().default(false),
        skip_duplicate_check: z.boolean().optional().default(false),
        skip_company_extraction: z.boolean().optional().default(false),
        show_confirmation: z.boolean().optional().default(false),
        duplicate_threshold: z.number().optional().default(0.7),
        auto_merge_threshold: z.number().optional().default(0.9),
        create_missing_companies: z.boolean().optional().default(true),
      })
      .default({
        background_mode: false,
        skip_duplicate_check: false,
        skip_company_extraction: false,
        show_confirmation: false,
        duplicate_threshold: 0.7,
        auto_merge_threshold: 0.9,
        create_missing_companies: true,
      }),
    user_id: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    // Combined primary conflict validation for better performance
    const emails = data.streamlined_data.emails || [];
    const phones = data.streamlined_data.phones || [];
    const videos = data.streamlined_data.meeting_ids || [];

    // Check email primary conflicts
    const emailPrimaryCount = emails.filter((e) => e.is_primary).length;
    if (emailPrimaryCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only one email can be marked as primary',
        path: ['streamlined_data', 'emails'],
      });
    }

    // Check phone primary conflicts
    const phonePrimaryCount = phones.filter((p) => p.is_primary).length;
    if (phonePrimaryCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only one phone can be marked as primary',
        path: ['streamlined_data', 'phones'],
      });
    }

    // Check video platform primary conflicts
    const videoPrimaryCount = videos.filter(
      (v) => typeof v === 'object' && 'is_primary' in v && v.is_primary
    ).length;
    if (videoPrimaryCount > 1) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only one video platform can be marked as primary',
        path: ['streamlined_data', 'meeting_ids'],
      });
    }
  });

// Contact notes operations
export const workflowAddNoteSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
  content: z.string().min(1, 'Note content is required'),
  title: z.string().optional(),
  user_id: z.string().optional(),
});

export const workflowGetNotesSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
});

export const workflowDeleteNoteSchema = z.object({
  note_id: z.string().min(1, 'Note ID is required'),
});

export const workflowUpdateNoteSchema = z.object({
  note_id: z.string().min(1, 'Note ID is required'),
  content: z.string().optional(),
  title: z.string().optional(),
  format: z.enum(['plain', 'markdown']).optional(),
  user_id: z.string().optional(),
});

export const workflowPropagateRenameSchema = z.object({
  entity_id: z.string().min(1, 'Entity ID is required'),
  old_name: z.string().min(1, 'Old name is required'),
  new_name: z.string().min(1, 'New name is required'),
});

// Contact relationships
export const workflowGetRelationshipsSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
});

// Batch contact creation
// Bulk operations schemas
export const workflowBulkDeleteSchema = z.object({
  contact_ids: z.array(uuidSchema).min(1).max(500),
});

export const workflowBulkUpdateTagsSchema = z.object({
  contact_ids: z.array(uuidSchema).min(1).max(500),
  tags: z.array(z.string().min(1).max(100)),
  operation: z.enum(['add', 'remove', 'set']),
});

export const workflowBulkExportSchema = z.object({
  contact_ids: z.array(uuidSchema).min(1).max(10000),
  format: z.enum(['csv', 'json', 'vcard']).optional().default('csv'),
});

export const workflowBulkRestoreSchema = z.object({
  snapshots: z
    .array(
      z.object({
        id: uuidSchema,
        data: z.record(z.string(), z.any()),
      })
    )
    .min(1)
    .max(500),
});

export const workflowBatchCreateSchema = z.object({
  contacts: z.array(z.any()).min(1, 'At least one contact required'),
  options: z.record(z.string(), z.any()).optional(),
});

// Contact validation
export const workflowValidateContactSchema = z.object({
  contact_data: z
    .object({
      first_name: z.string().optional(),
      last_name: z.string().optional(),
      email: z.string().optional(),
      phone: z.string().optional(),
      job_title: z.string().optional(),
      company: z.string().optional(),
    })
    .optional(),
});

// Export contacts
export const workflowExportContactsSchema = z.object({
  format: z.enum(['json', 'csv']).optional().default('json'),
  filters: z.record(z.string(), z.any()).optional(),
  limit: z.number().min(1).max(100000).optional().default(10000),
  offset: z.number().min(0).optional().default(0),
});

// Add contact method (email/phone/video)
export const workflowAddContactMethodSchema = z.object({
  contact_id: z.string().min(1, 'Contact ID is required'),
  method_type: z.enum(['email', 'phone', 'video']),
  method_data: z.object({
    address: z.string().optional(), // For email
    number: z.string().optional(), // For phone
    account_id: z.string().optional(), // For video
    platform: z.string().optional(), // For video
    is_primary: z.boolean().optional(),
    type: z.string().optional(),
  }),
  user_id: z.string().optional(),
});

// Check duplicates with decision
export const workflowCheckDuplicatesWithDecisionSchema = z.object({
  form_data: z.object({
    first_name: z.string().optional(),
    last_name: z.string().optional(),
    emails: z
      .array(
        z.union([
          z.string(),
          z.object({
            address: z.string(),
            is_primary: z.boolean().optional(),
          }),
        ])
      )
      .optional(),
    phones: z
      .array(
        z.union([
          z.string(),
          z.object({
            number: z.string(),
            is_primary: z.boolean().optional(),
          }),
        ])
      )
      .optional(),
  }),
  skip_duplicate_check: z.boolean().optional().default(false),
  background_mode: z.boolean().optional().default(false),
});

// ===== SYSTEM OPERATION SCHEMAS =====
export const systemOperationSchema = z.object({
  action: z.enum(['log']),
  data: z.unknown().optional(),
});

export const entityGetByTypeSchema = z.object({
  type: z.string().min(1),
  filters: z.record(z.string(), z.unknown()).optional(),
  sort: z
    .array(
      z.object({
        field: z
          .string()
          .min(1)
          .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, 'Invalid column name'),
        direction: z.enum(['asc', 'desc']).optional(),
      })
    )
    .optional(),
  limit: z.number().int().positive().optional(),
  offset: z.number().int().min(0).optional(),
  lightweight: z.boolean().optional(),
});

const ALLOWED_EXTERNAL_HOSTNAMES = new Set([
  'linkedin.com',
  'www.linkedin.com',
  'github.com',
  'www.github.com',
  'accounts.google.com',
  'mail.google.com',
  'calendar.google.com',
  'support.google.com',
  'docs.google.com',
  'drive.google.com',
  'personalflow.app',
  'www.personalflow.app',
]);

export const systemOpenExternalSchema = z.object({
  url: z
    .string()
    .url('Invalid URL provided')
    .refine(
      (url) => {
        try {
          const parsed = new URL(url);
          if (
            !['https:', 'http:', 'mailto:', 'tel:'].includes(parsed.protocol)
          ) {
            return false;
          }
          // Reject mailto: URIs with query parameters (cc, bcc, subject, body
          // can be abused for email header injection)
          if (parsed.protocol === 'mailto:' && url.includes('?')) {
            return false;
          }
          return true;
        } catch {
          return false;
        }
      },
      {
        message:
          'Only https, http, mailto, and tel URLs are allowed. mailto: URIs must not contain query parameters.',
      }
    )
    .refine(
      (url) => {
        try {
          const parsed = new URL(url);
          if (parsed.protocol === 'mailto:' || parsed.protocol === 'tel:')
            return true;
          const hostname = parsed.hostname.toLowerCase();
          return ALLOWED_EXTERNAL_HOSTNAMES.has(hostname);
        } catch {
          return false;
        }
      },
      {
        message:
          'URL hostname is not on the allowlist of permitted external destinations.',
      }
    ),
});

// ===== SETTINGS OPERATION SCHEMAS =====
export const settingsGetSchema = z.object({
  key: z.string().min(1),
  user_id: uuidSchema.optional(),
});

export const settingsGetAllSchema = z
  .object({
    user_id: uuidSchema.optional(),
  })
  .optional()
  .default({});

// Settings update schema - supports both single key-value and bulk updates
// Uses passthrough() to allow any additional properties for bulk updates
export const settingsUpdateSchema = z.union([
  // Single key-value update
  z.object({
    key: z.string().min(1),
    value: z.any(),
    user_id: uuidSchema.optional(),
  }),
  // Bulk update - any object (backward compatibility)
  z.object({}).passthrough(),
]);

export const settingsBatchUpdateSchema = z.object({
  settings: z.array(
    z.object({
      key: z.string().min(1),
      value: z.any(),
    })
  ),
  user_id: uuidSchema.optional(),
});

// ===== USER OPERATION SCHEMAS =====
export const userCreateSchema = z.object({
  email: emailSchema,
  name: z.string().min(1),
  password: z.string().min(8).optional(), // Optional for OAuth users
  auth_provider: z
    .enum(['local', 'google', 'linkedin'])
    .optional()
    .default('local'),
});

export const userAuthenticateSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});

export const userGetCurrentSchema = z
  .object({
    // No parameters needed
  })
  .optional();

export const userUpdateSchema = z.object({
  data: z
    .object({
      name: z.string().min(1).max(255).optional(),
      email: z.string().email().optional(),
      avatar_url: z.string().url().or(z.literal('')).optional(),
      bio: z.string().max(5000).optional(),
      phone: z.string().max(50).optional(),
      company: z.string().max(255).optional(),
      job_title: z.string().max(255).optional(),
      location: z.string().max(500).optional(),
      linkedin_url: z.string().url().or(z.literal('')).optional(),
      website: z.string().url().or(z.literal('')).optional(),
      timezone: z.string().max(100).optional(),
    })
    .strict(),
});

export const userGetPreferencesSchema = z
  .object({
    // No parameters needed
  })
  .optional();

export const userSetPreferenceSchema = z.object({
  key: z.string().min(1).max(255),
  value: z.union([z.string().max(10000), z.number(), z.boolean(), z.null()]),
});

export const userUpdatePreferencesSchema = z.object({
  user_id: uuidSchema,
  preferences: z.record(z.string(), z.any()),
});

export const userGetOnboardingSchema = z
  .object({
    // No parameters needed
  })
  .optional();

export const userUpdateOnboardingSchema = z.object({
  step: z.number().int().min(0),
  completed: z.boolean(),
});

// ===== INTELLIGENCE OPERATION SCHEMAS =====
export const intelligenceGenerateTextSchema = z.object({
  prompt: z.string().min(1),
  options: z.record(z.string(), z.any()).optional(),
});

export const intelligenceEnrichEntitySchema = z.object({
  entity_id: z.string().min(1),
  options: z.record(z.string(), z.any()).optional(),
});

export const intelligenceExtractEntitiesSchema = z.object({
  text: z.string().optional(),
  html: z.string().optional(),
  url: z.string().url().optional(),
  parse_html: z.boolean().optional().default(false),
  use_llm: z.boolean().optional().default(true),
  entity_types: z.array(entityTypeSchema).optional(),
  options: z.record(z.string(), z.any()).optional(),
});

export const intelligenceGenerateEmbeddingSchema = z.object({
  text: z.string().min(1),
  model: z
    .enum(['all-MiniLM-L6-v2', 'sentence-transformers'])
    .optional()
    .default('all-MiniLM-L6-v2'),
});

export const intelligenceAnalyzeDuplicatesSchema = z.object({
  entity1: z.record(z.string(), z.any()),
  entity2: z.record(z.string(), z.any()),
  use_llm: z.boolean().optional().default(true),
});

// Extraction queue status schemas
export const intelligenceExtractionQueueStatusSchema = z.object({});

export const intelligenceExtractionEnqueueSchema = z.object({
  text: z.string().min(1),
  entity_types: z.array(z.string()).optional(),
  context: z.string().optional(),
  priority: z.number().optional().default(0),
});

export const intelligenceExtractionCancelSchema = z.object({
  request_id: z.string().min(1),
});

export const intelligenceExtractionResultSchema = z.object({
  request_id: z.string().min(1),
});

// Embedding Queue Schemas
export const intelligenceEmbeddingQueueStatusSchema = z.object({});

export const intelligenceEmbeddingEnqueueSchema = z.object({
  entity_id: z.string().min(1),
  priority: z.number().int().min(0).max(100).optional().default(0),
});

export const intelligenceEmbeddingCancelSchema = z.object({
  request_id: z.string().min(1),
});

export const intelligenceEmbeddingResultSchema = z.object({
  request_id: z.string().min(1),
});

// AI Provider Status
export const intelligenceAIStatusSchema = z.object({});

// Embedding Coverage Statistics
export const intelligenceEmbeddingCoverageSchema = z.object({
  entity_types: z.array(z.string()).optional(),
});

// Embedding Backfill
export const intelligenceEmbeddingBackfillSchema = z.object({
  entity_types: z.array(z.string()).optional(),
  batch_size: z.number().int().min(1).max(100).optional(),
  max_total: z.number().int().min(1).max(1000).optional(),
  priority: z.number().int().min(-10).max(10).optional(),
});

// ===== ANALYTICS OPERATION SCHEMAS =====
export const analyticsGetStatusSchema = z.object({});

export const analyticsPageSchema = z.object({
  page: z.string().min(1).max(256),
  properties: z
    .record(
      z.string().max(64),
      z.union([z.string().max(512), z.number(), z.boolean(), z.null()])
    )
    .optional(),
});

export const analyticsTrackSchema = z.object({
  event: z.string().min(1).max(256),
  properties: z
    .record(
      z.string().max(64),
      z.union([z.string().max(512), z.number(), z.boolean(), z.null()])
    )
    .optional(),
});

export const analyticsFlushSchema = z.object({});

// ===== LINKEDIN OPERATION SCHEMAS =====
export const linkedInGetStatusSchema = z.object({});

export const linkedInStartOAuthSchema = z.object({});

export const linkedInCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

export const linkedInDisconnectSchema = z.object({});

export const linkedInGetUserProfileSchema = z.object({});

export const linkedInGetConnectionsSchema = z.object({
  integration_id: uuidSchema.optional(),
  limit: z.number().int().positive().max(100).optional().default(50),
});

export const linkedInRefreshConnectionSchema = z.object({});

export const linkedInGetApiPortSchema = z.object({});
export const linkedInHealthCheckSchema = z.object({});
export const linkedInGetExtensionPathSchema = z.object({});
export const linkedInOpenExtensionFolderSchema = z.object({});

export const linkedInSearchWithManualSelectionSchema = z.object({
  query: z.string().min(1).max(500),
  options: z
    .object({
      debug: z.boolean().optional(),
      visible: z.boolean().optional(),
      autoSelectProfile: z.boolean().optional(),
      confidenceThreshold: z.number().min(0).max(1).optional(),
    })
    .optional(),
});

// ===== GMAIL OPERATION SCHEMAS =====
export const gmailGetStatusSchema = z.object({});

export const gmailStartOAuthSchema = z.object({});

export const gmailCallbackSchema = z.object({
  code: z.string().min(1),
  state: z.string().min(1),
});

export const gmailDisconnectSchema = z.object({});

export const gmailGetUserProfileSchema = z.object({});

export const gmailRefreshTokenSchema = z.object({});

export const gmailForceReloadCredentialsSchema = z.object({});

export const gmailSyncSchema = z.object({
  integration_id: uuidSchema,
  full_sync: z.boolean().optional().default(false),
});

export const gmailGetContactSuggestionsSchema = z.object({
  limit: z.number().int().positive().max(100).optional().default(10),
  offset: z.number().int().nonnegative().optional().default(0),
});

export const gmailRejectSuggestionSchema = z.object({
  suggestionId: z.string().uuid(),
  reason: z.string().optional(),
});

// Story 5.2: Gmail Scan schemas
export const gmailScanStartSchema = z.object({
  incremental: z.boolean().optional().default(false),
  max_emails: z.number().int().positive().optional(),
});

export const gmailScanProgressSchema = z.object({});

export const gmailScanCancelSchema = z.object({});

export const gmailScanStatusSchema = z.object({});

export const gmailScanCreateSuggestionsSchema = z.object({});

// Story 5.6: Gmail refresh and scan history schemas
export const gmailRefreshSchema = z.object({
  max_emails: z.number().int().positive().optional(),
  force: z.boolean().optional(),
});

export const gmailScanLastTimestampSchema = z.object({});

// Story 5.10: Generic data source scan schemas
export const dataSourceScanStartSchema = z.object({
  incremental: z.boolean().optional().default(false),
  max_emails: z.number().int().positive().optional(),
});
export const dataSourceScanCancelSchema = z.object({});
export const dataSourceScanProgressSchema = z.object({});
export const dataSourceScanStatusSchema = z.object({});
export const dataSourceRefreshSchema = z.object({
  max_emails: z.number().int().positive().optional(),
  force: z.boolean().optional(),
});
export const dataSourceDisconnectSchema = z.object({});

// Story 5.8: Gmail preview (recent emails + upcoming events)
export const gmailGetRecentEmailsSchema = z.object({
  limit: z.number().int().positive().max(10).optional().default(5),
});

export const gmailGetUpcomingEventsSchema = z.object({
  limit: z.number().int().positive().max(10).optional().default(5),
});

// ===== MAC CONTACTS OPERATION SCHEMAS =====

// SECURITY: Strict validation for Apple identifiers to prevent injection
const appleIdentifierSchema = z
  .string()
  .min(1)
  .max(255)
  .regex(/^[a-zA-Z0-9:\-_]+$/, 'Invalid Apple identifier format');

export const macContactsGetStatusSchema = z.object({});

export const macContactsGetPermissionStatusSchema = z.object({});

export const macContactsRequestPermissionSchema = z.object({});

export const macContactsImportSchema = z
  .object({
    direction: z.enum(['to_apple', 'from_apple', 'bidirectional']).optional(),
    merge_duplicates: z.boolean().optional().default(true),
    selected_contacts: z.array(appleIdentifierSchema).optional(),
    batch_size: z.number().min(1).max(500).optional().default(50),
    conflict_resolution: z
      .enum(['prefer_local', 'prefer_apple', 'manual', 'newest'])
      .optional(),
    auto_deduplicate: z.boolean().optional().default(true),
    create_missing: z.boolean().optional().default(true),
  })
  .strict();

export const macContactsSyncSchema = z
  .object({
    direction: z
      .enum(['to_apple', 'from_apple', 'bidirectional'])
      .optional()
      .default('bidirectional'),
    conflict_resolution: z
      .enum(['prefer_local', 'prefer_apple', 'manual', 'newest'])
      .optional()
      .default('manual'),
    batch_size: z.number().min(1).max(500).optional().default(50),
    auto_deduplicate: z.boolean().optional().default(true),
    create_missing: z.boolean().optional().default(true),
  })
  .strict();

export const macContactsSyncContactToAppleSchema = z
  .object({
    contactId: uuidSchema,
  })
  .strict();

export const macContactsGetSyncStatesSchema = z
  .object({
    status: z.enum(['pending', 'synced', 'conflict', 'error']).optional(),
    direction: z.enum(['to_apple', 'from_apple', 'bidirectional']).optional(),
  })
  .strict();

export const macContactsDeleteSyncStateSchema = z
  .object({
    syncStateId: uuidSchema,
  })
  .strict();

export const macContactsResetAllImportsSchema = z.object({}).strict();

// ===== MAC CONTACTS CHANGE DETECTION SCHEMAS =====
export const macContactsDetectChangesSchema = z.object({}).strict();

export const macContactsGetDetectedChangesSchema = z.object({}).strict();

export const macContactsAcceptChangeSchema = z
  .object({
    changeId: uuidSchema,
  })
  .strict();

export const macContactsIgnoreChangeSchema = z
  .object({
    changeId: uuidSchema,
  })
  .strict();

export const macContactsAcceptAllChangesSchema = z
  .object({
    contactId: uuidSchema,
  })
  .strict();

export const macContactsGetChangeStatsSchema = z.object({}).strict();

// Write-back and conflict resolution schemas (Story 9-3)
export const macContactsGetWriteBackStatusSchema = z.object({}).strict();

export const macContactsProcessWriteBackQueueSchema = z
  .object({
    batch_size: z.number().int().min(1).max(100).optional(),
  })
  .strict();

export const macContactsGetConflictsSchema = z.object({}).strict();

export const macContactsResolveConflictSchema = z
  .object({
    syncStateId: uuidSchema,
    resolutionStrategy: z.enum([
      'prefer_local',
      'prefer_apple',
      'newest',
      'manual',
    ]),
    fieldName: z.string().optional(),
    manualValue: z
      .union([
        z.string(),
        z.number(),
        z.boolean(),
        z.array(z.string()),
        z.null(),
      ])
      .optional(),
  })
  .strict();

export const macContactsResolveAllConflictsSchema = z
  .object({
    syncStateId: uuidSchema,
    strategy: z.enum(['prefer_local', 'prefer_apple', 'newest']),
  })
  .strict();

export const macContactsRetryFailedWriteBacksSchema = z
  .object({
    maxRetries: z.number().int().min(1).max(10).optional(),
  })
  .strict();

// ===== AI OPERATION SCHEMAS =====
export const aiGetLocalModelInfoSchema = z.object({});

export const aiGetStatusSchema = z.object({});

export const aiGenerateEmbeddingSchema = z.object({
  text: z.string().min(1),
});

export const aiExtractEntitiesSchema = z.object({
  text: z.string().optional(),
  html: z.string().optional(),
  entity_types: z.array(entityTypeSchema).optional(),
  options: z.record(z.string(), z.any()).optional(),
});

export const aiGenerateTextSchema = z.object({
  prompt: z.string().min(1),
  options: z.record(z.string(), z.any()).optional(),
});

export const aiAnalyzeDuplicatesSchema = z.object({
  entity1: z.record(z.string(), z.any()),
  entity2: z.record(z.string(), z.any()),
  entity_type: entityTypeSchema.optional(),
});

export const aiEnrichEntitySchema = z.object({
  entity_id: z.string().min(1),
  enrichment_type: z.string().optional(),
});

export const aiParseHtmlSchema = z.object({
  html: z.string().min(1),
  url: z.string().url().optional(),
  parse_type: z.string().optional(),
});

export const aiGetStatsSchema = z.object({});

// Hardware compatibility check schemas (Story 23.0)
export const aiCheckHardwareSchema = z.object({});
export const aiGetHardwareProfileSchema = z.object({});
export const aiResetHardwareProfileSchema = z.object({});
export const aiGetPendingHardwareRecommendationSchema = z.object({});
export const aiGetOllamaStatusSchema = z.object({});

// ===== SUGGESTION OPERATION SCHEMAS (Story 2.6) =====
export const suggestionTypeSchema = z.enum([
  'contact',
  'company',
  'relationship',
  'email',
  'phone',
]);

export const suggestionStatusSchema = z.enum([
  'pending',
  'approved',
  'dismissed',
  'deferred',
]);

export const suggestionListSchema = z.object({
  status: z
    .union([suggestionStatusSchema, z.array(suggestionStatusSchema)])
    .optional(),
  type: z
    .union([suggestionTypeSchema, z.array(suggestionTypeSchema)])
    .optional(),
  min_confidence: z.number().min(0).max(1).optional(),
  max_confidence: z.number().min(0).max(1).optional(),
  limit: z.number().int().positive().max(100).optional(),
  offset: z.number().int().nonnegative().optional(),
  order_by: z.enum(['confidence', 'created_at', 'updated_at']).optional(),
  order_direction: z.enum(['ASC', 'DESC']).optional(),
});

export const suggestionGetSchema = z.object({
  id: uuidSchema,
});

export const suggestionApproveSchema = z.object({
  id: uuidSchema,
});

export const suggestionDismissSchema = z.object({
  id: uuidSchema,
});

export const suggestionDeferSchema = z.object({
  id: uuidSchema,
});

export const suggestionBulkApproveSchema = z.object({
  ids: z.array(uuidSchema).min(1).max(50),
});

export const suggestionBulkDismissSchema = z.object({
  ids: z.array(uuidSchema).min(1).max(50),
});

export const suggestionCountsSchema = z.object({});

export const suggestionAuditHistorySchema = z.object({
  id: uuidSchema,
});

export const suggestionIsEmailBlockedSchema = z.object({
  email: z.string().email(),
});

export const suggestionBlockedEmailsSchema = z.object({});

export const suggestionUnblockEmailSchema = z.object({
  email: z.string().email(),
});

// ===== CONTACT DETAIL OPERATION SCHEMAS (Feature: 006) =====
export const contactDetailGetSchema = z.object({
  id: uuidSchema,
  include_employment: z.boolean().optional().default(true),
  include_notes: z.boolean().optional().default(false),
  include_last_interaction: z.boolean().optional().default(true), // Story 3-4
});

// Story 3-4, Task 4: Batch fetch last interactions for contact list
export const contactBatchLastInteractionsSchema = z.object({
  contact_ids: z.array(uuidSchema).min(1).max(200),
});

export const contactTagsUpdateSchema = z.object({
  contact_id: uuidSchema,
  tags: z.array(z.string().min(1).max(50)),
  operation: z.enum(['set', 'add', 'remove']).default('set'),
});

export const contactTagsGetAvailableSchema = z.object({
  search: z.string().optional(),
  limit: z.number().min(1).max(100).optional().default(50),
});

// Story 1.8: Update employment relationship dates and job title
export const contactUpdateEmploymentSchema = z.object({
  contact_id: uuidSchema,
  relation_id: uuidSchema,
  job_title: z.string().max(200).optional(),
  start_date: z.string().optional(), // ISO 8601 date string
  end_date: z.string().optional(), // ISO 8601 date string
  is_current: z.boolean().optional(),
});

// Change company for a contact (closes previous employment)
export const contactChangeCompanySchema = z
  .object({
    contact_id: uuidSchema,
    company_id: z.string().min(1).optional(),
    company_name: z.string().max(200).optional(),
    job_title: z.string().max(200).optional(),
  })
  .refine((data) => data.company_id || data.company_name, {
    message: 'Either company_id or company_name is required',
  });

// ===== EMPLOYMENT OPERATION SCHEMAS =====
export const employmentGetHistorySchema = z.object({
  contact_id: uuidSchema,
});

export const employmentGetCurrentSchema = z.object({
  contact_id: uuidSchema,
});

export const employmentGetPastSchema = z.object({
  contact_id: uuidSchema,
});

export const employmentGetCompanyEmployeesSchema = z.object({
  company_id: uuidSchema,
  current_only: z.boolean().optional().default(false),
});

export const employmentCreateSchema = z.object({
  contact_id: uuidSchema,
  company_id: uuidSchema,
  job_title: z.string().min(1).max(255),
  start_date: z.string(), // ISO date
  end_date: z.string().optional(),
  is_current: z.boolean().default(true),
  department: z.string().max(255).optional(),
  employment_type: z
    .enum(['full-time', 'part-time', 'contract', 'internship', 'freelance'])
    .optional(),
  responsibilities: z.string().max(5000).optional(),
  achievements: z.string().max(5000).optional(),
  created_by: z.string().optional(),
  updated_by: z.string().optional(),
});

export const employmentUpdateSchema = z.object({
  id: uuidSchema,
  data: z.object({
    job_title: z.string().min(1).max(255).optional(),
    start_date: z.string().optional(),
    end_date: z.string().optional(),
    is_current: z.boolean().optional(),
    department: z.string().max(255).optional(),
    employment_type: z
      .enum(['full-time', 'part-time', 'contract', 'internship', 'freelance'])
      .optional(),
    responsibilities: z.string().max(5000).optional(),
    achievements: z.string().max(5000).optional(),
    updated_by: z.string().optional(),
  }),
  user_id: z.string().optional(),
});

export const employmentEndSchema = z.object({
  id: uuidSchema,
  end_date: z.string(), // ISO date
});

export const employmentSetAsCurrentSchema = z.object({
  id: uuidSchema,
});

export const employmentDeleteSchema = z.object({
  id: uuidSchema,
});

export const employmentGetStatsSchema = z.object({
  contact_id: uuidSchema,
});

export const employmentSearchByJobTitleSchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().positive().max(100).optional().default(50),
});

// ===== INTERACTION OPERATION SCHEMAS =====
export const interactionTypeSchema = z.enum([
  'email',
  'call',
  'meeting',
  'note',
  'activity',
]);

export const interactionGetContactHistorySchema = z.object({
  contact_id: uuidSchema,
  limit: z.number().int().positive().max(100).optional(),
});

export const interactionGetCompanyHistorySchema = z.object({
  company_id: uuidSchema,
  limit: z.number().int().positive().max(100).optional(),
});

export const interactionGetRecentSchema = z.object({
  limit: z.number().int().positive().max(100).optional().default(20),
});

export const interactionFindByContactSchema = z.object({
  contact_id: uuidSchema,
  options: z
    .object({
      type: interactionTypeSchema.optional(),
      date_from: z.string().optional(),
      date_to: z.string().optional(),
      limit: z.number().int().positive().max(100).optional(),
    })
    .optional(),
});

export const interactionFindByCompanySchema = z.object({
  company_id: uuidSchema,
  options: z
    .object({
      type: interactionTypeSchema.optional(),
      date_from: z.string().optional(),
      date_to: z.string().optional(),
      limit: z.number().int().positive().max(100).optional(),
    })
    .optional(),
});

export const interactionFindByTypeSchema = z.object({
  type: interactionTypeSchema,
  options: z
    .object({
      contact_id: uuidSchema.optional(),
      company_id: uuidSchema.optional(),
      date_from: z.string().optional(),
      date_to: z.string().optional(),
      limit: z.number().int().positive().max(100).optional(),
    })
    .optional(),
});

export const interactionFindUpcomingSchema = z.object({
  limit: z.number().int().positive().max(100).optional().default(10),
  contact_id: uuidSchema.optional(),
  company_id: uuidSchema.optional(),
});

export const interactionFindByDateRangeSchema = z.object({
  date_from: z.string(),
  date_to: z.string(),
  options: z
    .object({
      contact_id: uuidSchema.optional(),
      company_id: uuidSchema.optional(),
      type: interactionTypeSchema.optional(),
    })
    .optional(),
});

export const interactionSearchByContentSchema = z.object({
  query: z.string().min(1),
  options: z
    .object({
      contact_id: uuidSchema.optional(),
      company_id: uuidSchema.optional(),
      type: interactionTypeSchema.optional(),
      limit: z.number().int().positive().max(100).optional(),
    })
    .optional(),
});

export const interactionCreateSchema = z.object({
  type: interactionTypeSchema,
  contact_id: uuidSchema.optional(),
  company_id: uuidSchema.optional(),
  title: z.string().min(1).max(500),
  content: z.string().max(10000).optional(),
  date: z.string(), // ISO datetime
  duration_minutes: z.number().int().positive().optional(),
  direction: z.enum(['inbound', 'outbound']).optional(),
  outcome: z.string().max(1000).optional(),
  participants: z.array(uuidSchema).optional(),
  metadata: z.record(z.string(), z.any()).optional(),
  user_id: z.string().optional(),
});

export const interactionUpdateSchema = z.object({
  id: uuidSchema,
  data: z.object({
    title: z.string().min(1).max(500).optional(),
    content: z.string().max(10000).optional(),
    date: z.string().optional(),
    duration_minutes: z.number().int().positive().optional(),
    direction: z.enum(['inbound', 'outbound']).optional(),
    outcome: z.string().max(1000).optional(),
    metadata: z.record(z.string(), z.any()).optional(),
  }),
  user_id: z.string().optional(),
});

export const interactionDeleteSchema = z.object({
  id: uuidSchema,
});

export const interactionAddParticipantSchema = z.object({
  interaction_id: uuidSchema,
  participant_id: uuidSchema,
});

export const interactionRemoveParticipantSchema = z.object({
  interaction_id: uuidSchema,
  participant_id: uuidSchema,
});

export const interactionGetContactStatsSchema = z.object({
  contact_id: uuidSchema,
});

export const interactionGetCompanyStatsSchema = z.object({
  company_id: uuidSchema,
});

// ===== NAVIGATION OPERATION SCHEMAS (Story 3.8) =====
export const navigationTrackVisitSchema = z.object({
  entity_id: uuidSchema,
  entity_type: z.enum(['Contact', 'Company']),
  entity_name: z.string().max(500).optional(),
});

export const navigationGetRecentSchema = z
  .object({
    limit: z.number().int().positive().max(100).optional(),
    entity_type: z.enum(['Contact', 'Company']).optional(),
  })
  .optional();

export const navigationGetFrequentSchema = z
  .object({
    limit: z.number().int().positive().max(50).optional(),
    entity_type: z.enum(['Contact', 'Company']).optional(),
  })
  .optional();

export const navigationClearHistorySchema = z.object({}).optional();

export const navigationRemoveEntrySchema = z.object({
  entity_id: uuidSchema,
});

// ===== BOOKMARK OPERATION SCHEMAS (Story 3-9) =====
export const bookmarkSavePathSchema = z.object({
  path: z.array(uuidSchema).min(2).max(20),
  name: z.string().max(200).optional(),
  notes: z.string().max(2000).optional(),
});

export const bookmarkGetPathsSchema = z.object({}).optional();

export const bookmarkGetPathSchema = z.object({
  path_id: uuidSchema,
});

export const bookmarkDeletePathSchema = z.object({
  path_id: uuidSchema,
});

export const bookmarkValidatePathSchema = z.object({
  path_id: uuidSchema,
});

export const bookmarkUpdatePathSchema = z.object({
  path_id: uuidSchema,
  name: z.string().max(200).optional(),
  notes: z.string().max(2000).optional(),
});

// ===== UPDATE OPERATION SCHEMAS =====
export const updateCheckSchema = z.object({
  force: z.boolean().optional().default(false),
});

export const updateDownloadSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
});

// ===== COMPANY OPERATION SCHEMAS =====
export const companySearchSchema = z.object({
  query: z.string().min(2).max(500),
  limit: z.number().int().positive().max(100).optional().default(10),
});

export const companyAutoTagContactsSchema = z.object({
  company_id: z.string().min(1),
  tag_name: z.string().min(1).max(100),
  tag_color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
});

export const companyBulkEnrichmentSchema = z
  .object({
    company_ids: z.array(z.string().min(1)).min(1).max(50).optional(),
    selected_company_ids: z.array(z.string().min(1)).min(1).max(50).optional(),
  })
  .refine(
    (data) =>
      (data.company_ids && data.company_ids.length > 0) ||
      (data.selected_company_ids && data.selected_company_ids.length > 0),
    {
      message: 'Either company_ids or selected_company_ids must be provided',
    }
  );

export const companyGetContactsSchema = z.object({
  company_id: uuidSchema,
  include_former: z.boolean().optional().default(true),
});

export const companyDeleteOrphansSchema = z.object({
  dry_run: z.boolean().optional().default(false),
});

// ===== CONTACT INTELLIGENCE OPERATION SCHEMAS =====
export const contactAutoTagSchema = z.object({
  contact_id: z.string().min(1),
});

export const contactEnhanceSchema = z.object({
  contact: z.object({
    id: z.string().min(1),
  }),
  enhancement_types: z
    .array(
      z.enum([
        'linkedin',
        'company',
        'skills',
        'education',
        'experience',
        'all',
      ])
    )
    .optional(),
});

// ===== METRICS OPERATION SCHEMAS =====
export const metricsGetAllSchema = z.object({}).optional();

export const metricsExportPrometheusSchema = z.object({}).optional();

export const metricsExportJSONSchema = z.object({}).optional();

export const metricsGetSchema = z.object({
  name: z.string().min(1),
  labels: z.record(z.string(), z.any()).optional().default({}),
});

export const metricsResetSchema = z.object({}).optional();

export const metricsResetMetricSchema = z.object({
  name: z.string().min(1),
});

export const metricsGetSummarySchema = z.object({}).optional();

// ===== VALIDATION HELPER =====
export function validateInput<T>(schema: z.ZodSchema<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const errors = result.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join(', ');
    throw new Error(`Validation failed: ${errors}`);
  }
  return result.data;
}

// ===== PRIVACY/CONSENT SCHEMAS (Story 6-4) =====
const integrationTypeSchema = z.enum(['gmail', 'mac_contacts', 'linkedin']);

export const privacyGetConsentsSchema = z.object({}).optional();

export const privacyGrantConsentSchema = z.object({
  integration_type: integrationTypeSchema,
  scopes: z.array(z.string()).optional(),
});

export const privacyRevokeConsentSchema = z.object({
  integration_type: integrationTypeSchema,
});

export const privacyGetConsentSchema = z.object({
  integration_type: integrationTypeSchema,
});

export const privacyGetConsentHistorySchema = z.object({
  integration_type: integrationTypeSchema,
});

export const privacyHasConsentSchema = z.object({
  integration_type: integrationTypeSchema,
});

// ===== PRIVACY/MANIFEST SCHEMAS (Story 6-5) =====
export const privacyGetIntegrationManifestSchema = z.object({
  integration_type: integrationTypeSchema,
});

export const privacyGetIntegrationManifestsSchema = z.object({});

// ===== PRIVACY/AUDIT LOG SCHEMAS (Story 6-6) =====
const auditEventTypeSchema = z.enum([
  'import',
  'export',
  'sync',
  'ai_processing',
  'consent_change',
  'data_access',
]);

export const privacyGetAuditLogSchema = z.object({
  filters: z
    .object({
      event_type: auditEventTypeSchema.optional(),
      integration: z.string().optional(),
      date_from: z.string().optional(),
      date_to: z.string().optional(),
    })
    .optional(),
  pagination: z
    .object({
      limit: z.number().int().positive().max(500).optional().default(50),
      offset: z.number().int().nonnegative().optional().default(0),
    })
    .optional(),
});

export const privacyExportAuditLogSchema = z.object({
  format: z.enum(['csv', 'json']),
  date_range: z
    .object({
      from: z.string().optional(),
      to: z.string().optional(),
    })
    .optional(),
});

// ===== PRIVACY/TELEMETRY SCHEMAS (Story 6-10) =====
export const privacyGetTelemetryStatusSchema = z.object({}).optional();

export const privacySetTelemetryEnabledSchema = z.object({
  enabled: z.boolean(),
});

export const privacyGetTelemetryDataDescriptionSchema = z.object({}).optional();

// ===== PRIVACY/NETWORK ALLOWLIST SCHEMAS (Story 6-11) =====
export const privacyGetNetworkAllowlistSchema = z.object({}).optional();

export const privacyVerifyRequestSchema = z.object({
  url: z.string().url(),
});

// ===== BULK IMPORT SCHEMAS (Feature: 001-csv-bulk-import) =====

// Column mapping schema
const columnMappingSchema = z.object({
  csv_column_name: z.string().min(1),
  mapped_to_field: z.string().optional(),
  transform: z.string().optional(),
});

export const bulkImportUploadCsvSchema = z.object({
  file_path: safeFilePathSchema.optional(),
  file_name: z.string().optional(),
  file_content: z.string().optional(),
  max_preview_rows: z.number().int().positive().max(100).optional(),
});

export const bulkImportGetPreviewSchema = z.object({
  file_path: safeFilePathSchema,
  max_rows: z.number().int().positive().max(100).optional(),
});

export const bulkImportAutoDetectMappingsSchema = z.object({
  csv_columns: z.array(z.string().min(1)).min(1),
});

export const bulkImportConfigureMappingSchema = z.object({
  session_id: z.string().min(1),
  mappings: z.array(columnMappingSchema).min(1),
});

export const bulkImportValidateSchema = z.object({
  session_id: z.string().min(1),
  mappings: z.array(columnMappingSchema).min(1),
  check_duplicates: z.boolean().optional(),
});

export const bulkImportGenerateErrorReportSchema = z.object({
  validation_result: z.record(z.string(), z.any()),
  output_path: safeFilePathSchema.optional(),
});

export const bulkImportExecuteSchema = z.object({
  session_id: z.string().min(1),
  mappings: z.array(columnMappingSchema).min(1),
  import_options: z.object({
    batch_size: z.number().int().positive().max(1000).optional(),
    duplicate_handling: z.string().optional(),
    create_companies: z.boolean().optional(),
    user_id: z.string().optional(),
  }),
});

export const bulkImportGetProgressSchema = z.object({
  session_id: z.string().min(1),
});

export const bulkImportGetHistorySchema = z.object({
  limit: z.number().int().positive().max(100).optional(),
  offset: z.number().int().nonnegative().optional(),
});

export const bulkImportGetSessionSchema = z.object({
  session_id: z.string().min(1),
});

export const bulkImportDetectDuplicatesSchema = z.object({
  rows: z.array(z.record(z.string(), z.any())).min(1),
});

// ===== EXPORT SCHEMAS (Story 6-7) =====
export const exportToVCardSchema = z.object({
  contact_ids: z.array(uuidSchema).max(10000), // Empty array = export all contacts
});

export const exportToCsvSchema = z.object({
  contact_ids: z.array(uuidSchema).max(10000), // Empty array = export all contacts
  selected_fields: z.array(z.string().min(1).max(100)).min(1).max(50),
});

export const exportGetFieldsSchema = z.object({}).optional();

// ===== NETWORK SCHEMAS (Story 6-8) =====
export const networkGetStatusSchema = z.object({}).optional();

// ===== ACTIVITY REGISTRY SCHEMAS (Story 15.1) =====
export const activityGetActiveSchema = z.object({}).optional();

export const activityGetRecentSchema = z
  .object({
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional();

export const activityCancelSchema = z.object({
  activity_id: z.string().min(1),
});

export const activityRetrySchema = z.object({
  activity_id: z.string().min(1),
});

// Export all schemas for use in handlers
export const schemas = {
  entity: {
    create: entityCreateSchema,
    createWithDuplicateCheck: entityCreateWithDuplicateCheckSchema,
    get: entityGetSchema,
    update: entityUpdateSchema,
    delete: entityDeleteSchema,
    getCascadeImpact: entityGetCascadeImpactSchema,
    restore: entityRestoreSchema,
    search: entitySearchSchema,
    batchGet: entityBatchGetSchema,
    query: entityQuerySchema,
    navigation: entityNavigationSchema,
  },
  relation: {
    create: relationCreateSchema,
    get: relationGetSchema,
    delete: relationDeleteSchema,
    traverse: relationTraverseSchema,
    batchGet: relationBatchGetSchema,
    query: relationQuerySchema,
  },
  search: {
    byName: searchByNameSchema,
    byEmail: searchByEmailSchema,
    byPhone: searchByPhoneSchema,
    semantic: searchSemanticSchema,
    duplicates: searchDuplicatesSchema,
    fullText: searchFullTextSchema,
    companyDashboard: searchCompanyDashboardSchema,
    findPath: searchFindPathSchema,
    findAllPaths: searchFindAllPathsSchema,
    getConnectionDegrees: searchGetConnectionDegreesSchema,
    getConnectionsByDegree: searchGetConnectionsByDegreeSchema,
  },
  workflow: {
    createContact: workflowCreateContactSchema,
    updateContact: workflowUpdateContactSchema,
    checkDuplicates: workflowCheckDuplicatesSchema,
    streamlinedCreate: workflowStreamlinedCreateSchema,
    addNote: workflowAddNoteSchema,
    getNotes: workflowGetNotesSchema,
    deleteNote: workflowDeleteNoteSchema,
    updateNote: workflowUpdateNoteSchema,
    propagateRename: workflowPropagateRenameSchema,
    getRelationships: workflowGetRelationshipsSchema,
    mergeEntities: workflowMergeEntitiesSchema,
    previewMerge: workflowPreviewMergeSchema,
    findMergeCandidates: workflowFindMergeCandidatesSchema,
    import: workflowImportSchema,
    deduplicateAll: workflowDeduplicateAllSchema,
    batchCreate: workflowBatchCreateSchema,
    bulkDelete: workflowBulkDeleteSchema,
    bulkUpdateTags: workflowBulkUpdateTagsSchema,
    bulkExport: workflowBulkExportSchema,
    bulkRestore: workflowBulkRestoreSchema,
    validateContact: workflowValidateContactSchema,
    exportContacts: workflowExportContactsSchema,
    addContactMethod: workflowAddContactMethodSchema,
    checkDuplicatesWithDecision: workflowCheckDuplicatesWithDecisionSchema,
  },
  settings: {
    get: settingsGetSchema,
    getAll: settingsGetAllSchema,
    update: settingsUpdateSchema,
    batchUpdate: settingsBatchUpdateSchema,
  },
  user: {
    create: userCreateSchema,
    authenticate: userAuthenticateSchema,
    getCurrent: userGetCurrentSchema,
    update: userUpdateSchema,
    getPreferences: userGetPreferencesSchema,
    setPreference: userSetPreferenceSchema,
    updatePreferences: userUpdatePreferencesSchema,
    getOnboarding: userGetOnboardingSchema,
    updateOnboarding: userUpdateOnboardingSchema,
  },
  intelligence: {
    generateText: intelligenceGenerateTextSchema,
    enrichEntity: intelligenceEnrichEntitySchema,
    extractEntities: intelligenceExtractEntitiesSchema,
    generateEmbedding: intelligenceGenerateEmbeddingSchema,
    analyzeDuplicates: intelligenceAnalyzeDuplicatesSchema,
    extractionQueueStatus: intelligenceExtractionQueueStatusSchema,
    extractionEnqueue: intelligenceExtractionEnqueueSchema,
    extractionCancel: intelligenceExtractionCancelSchema,
    extractionResult: intelligenceExtractionResultSchema,
    embeddingQueueStatus: intelligenceEmbeddingQueueStatusSchema,
    embeddingEnqueue: intelligenceEmbeddingEnqueueSchema,
    embeddingCancel: intelligenceEmbeddingCancelSchema,
    embeddingResult: intelligenceEmbeddingResultSchema,
    aiStatus: intelligenceAIStatusSchema,
    embeddingCoverage: intelligenceEmbeddingCoverageSchema,
    embeddingBackfill: intelligenceEmbeddingBackfillSchema,
  },
  analytics: {
    getStatus: analyticsGetStatusSchema,
    page: analyticsPageSchema,
    track: analyticsTrackSchema,
    flush: analyticsFlushSchema,
  },
  linkedIn: {
    getStatus: linkedInGetStatusSchema,
    startOAuth: linkedInStartOAuthSchema,
    callback: linkedInCallbackSchema,
    disconnect: linkedInDisconnectSchema,
    getUserProfile: linkedInGetUserProfileSchema,
    getConnections: linkedInGetConnectionsSchema,
    refreshConnection: linkedInRefreshConnectionSchema,
    searchWithManualSelection: linkedInSearchWithManualSelectionSchema,
    getApiPort: linkedInGetApiPortSchema,
    healthCheck: linkedInHealthCheckSchema,
    getExtensionPath: linkedInGetExtensionPathSchema,
    openExtensionFolder: linkedInOpenExtensionFolderSchema,
  },
  gmail: {
    getStatus: gmailGetStatusSchema,
    startOAuth: gmailStartOAuthSchema,
    callback: gmailCallbackSchema,
    disconnect: gmailDisconnectSchema,
    getUserProfile: gmailGetUserProfileSchema,
    refreshToken: gmailRefreshTokenSchema,
    forceReloadCredentials: gmailForceReloadCredentialsSchema,
    sync: gmailSyncSchema,
    getContactSuggestions: gmailGetContactSuggestionsSchema,
    rejectSuggestion: gmailRejectSuggestionSchema,
    scanStart: gmailScanStartSchema,
    scanProgress: gmailScanProgressSchema,
    scanCancel: gmailScanCancelSchema,
    scanStatus: gmailScanStatusSchema,
    scanCreateSuggestions: gmailScanCreateSuggestionsSchema,
    refresh: gmailRefreshSchema,
    scanLastTimestamp: gmailScanLastTimestampSchema,
    getRecentEmails: gmailGetRecentEmailsSchema,
    getUpcomingEvents: gmailGetUpcomingEventsSchema,
  },
  macContacts: {
    getStatus: macContactsGetStatusSchema,
    getPermissionStatus: macContactsGetPermissionStatusSchema,
    requestPermission: macContactsRequestPermissionSchema,
    import: macContactsImportSchema,
    sync: macContactsSyncSchema,
    syncContactToApple: macContactsSyncContactToAppleSchema,
    getSyncStates: macContactsGetSyncStatesSchema,
    deleteSyncState: macContactsDeleteSyncStateSchema,
    resetAllImports: macContactsResetAllImportsSchema,
    detectChanges: macContactsDetectChangesSchema,
    getDetectedChanges: macContactsGetDetectedChangesSchema,
    acceptChange: macContactsAcceptChangeSchema,
    ignoreChange: macContactsIgnoreChangeSchema,
    acceptAllChanges: macContactsAcceptAllChangesSchema,
    getChangeStats: macContactsGetChangeStatsSchema,
    getWriteBackStatus: macContactsGetWriteBackStatusSchema,
    processWriteBackQueue: macContactsProcessWriteBackQueueSchema,
    getConflicts: macContactsGetConflictsSchema,
    resolveConflict: macContactsResolveConflictSchema,
    resolveAllConflicts: macContactsResolveAllConflictsSchema,
    retryFailedWriteBacks: macContactsRetryFailedWriteBacksSchema,
    setAutoSync: z.object({ enabled: z.boolean() }),
  },
  ai: {
    getLocalModelInfo: aiGetLocalModelInfoSchema,
    getStatus: aiGetStatusSchema,
    generateEmbedding: aiGenerateEmbeddingSchema,
    extractEntities: aiExtractEntitiesSchema,
    generateText: aiGenerateTextSchema,
    analyzeDuplicates: aiAnalyzeDuplicatesSchema,
    enrichEntity: aiEnrichEntitySchema,
    parseHtml: aiParseHtmlSchema,
    getStats: aiGetStatsSchema,
    checkHardware: aiCheckHardwareSchema,
    getHardwareProfile: aiGetHardwareProfileSchema,
    resetHardwareProfile: aiResetHardwareProfileSchema,
    getPendingHardwareRecommendation: aiGetPendingHardwareRecommendationSchema,
    getOllamaStatus: aiGetOllamaStatusSchema,
  },
  suggestion: {
    list: suggestionListSchema,
    get: suggestionGetSchema,
    approve: suggestionApproveSchema,
    dismiss: suggestionDismissSchema,
    defer: suggestionDeferSchema,
    bulkApprove: suggestionBulkApproveSchema,
    bulkDismiss: suggestionBulkDismissSchema,
    counts: suggestionCountsSchema,
    auditHistory: suggestionAuditHistorySchema,
    isEmailBlocked: suggestionIsEmailBlockedSchema,
    blockedEmails: suggestionBlockedEmailsSchema,
    unblockEmail: suggestionUnblockEmailSchema,
  },
  system: {
    openExternal: systemOpenExternalSchema,
    operation: systemOperationSchema,
    entityGetByType: entityGetByTypeSchema,
  },
  update: {
    check: updateCheckSchema,
    download: updateDownloadSchema,
  },
  company: {
    search: companySearchSchema,
    autoTagContacts: companyAutoTagContactsSchema,
    bulkEnrichment: companyBulkEnrichmentSchema,
    getContacts: companyGetContactsSchema,
    deleteOrphans: companyDeleteOrphansSchema,
  },
  contactIntelligence: {
    autoTag: contactAutoTagSchema,
    enhance: contactEnhanceSchema,
  },
  contactDetail: {
    get: contactDetailGetSchema,
    updateTags: contactTagsUpdateSchema,
    getAvailableTags: contactTagsGetAvailableSchema,
    updateEmployment: contactUpdateEmploymentSchema,
    batchLastInteractions: contactBatchLastInteractionsSchema, // Story 3-4, Task 4
    changeCompany: contactChangeCompanySchema,
  },
  metrics: {
    getAll: metricsGetAllSchema,
    exportPrometheus: metricsExportPrometheusSchema,
    exportJSON: metricsExportJSONSchema,
    get: metricsGetSchema,
    reset: metricsResetSchema,
    resetMetric: metricsResetMetricSchema,
    getSummary: metricsGetSummarySchema,
  },
  employment: {
    getHistory: employmentGetHistorySchema,
    getCurrent: employmentGetCurrentSchema,
    getPast: employmentGetPastSchema,
    getCompanyEmployees: employmentGetCompanyEmployeesSchema,
    create: employmentCreateSchema,
    update: employmentUpdateSchema,
    end: employmentEndSchema,
    setAsCurrent: employmentSetAsCurrentSchema,
    delete: employmentDeleteSchema,
    getStats: employmentGetStatsSchema,
    searchByJobTitle: employmentSearchByJobTitleSchema,
  },
  interaction: {
    getContactHistory: interactionGetContactHistorySchema,
    getCompanyHistory: interactionGetCompanyHistorySchema,
    getRecent: interactionGetRecentSchema,
    findByContact: interactionFindByContactSchema,
    findByCompany: interactionFindByCompanySchema,
    findByType: interactionFindByTypeSchema,
    findUpcoming: interactionFindUpcomingSchema,
    findByDateRange: interactionFindByDateRangeSchema,
    searchByContent: interactionSearchByContentSchema,
    create: interactionCreateSchema,
    update: interactionUpdateSchema,
    delete: interactionDeleteSchema,
    addParticipant: interactionAddParticipantSchema,
    removeParticipant: interactionRemoveParticipantSchema,
    getContactStats: interactionGetContactStatsSchema,
    getCompanyStats: interactionGetCompanyStatsSchema,
  },
  navigation: {
    trackVisit: navigationTrackVisitSchema,
    getRecent: navigationGetRecentSchema,
    getFrequent: navigationGetFrequentSchema,
    clearHistory: navigationClearHistorySchema,
    removeEntry: navigationRemoveEntrySchema,
  },
  bookmark: {
    savePath: bookmarkSavePathSchema,
    getPaths: bookmarkGetPathsSchema,
    getPath: bookmarkGetPathSchema,
    deletePath: bookmarkDeletePathSchema,
    validatePath: bookmarkValidatePathSchema,
    updatePath: bookmarkUpdatePathSchema,
  },
  dataSource: {
    scanStart: dataSourceScanStartSchema,
    scanCancel: dataSourceScanCancelSchema,
    scanProgress: dataSourceScanProgressSchema,
    scanStatus: dataSourceScanStatusSchema,
    refresh: dataSourceRefreshSchema,
    disconnect: dataSourceDisconnectSchema,
  },
  privacy: {
    getConsents: privacyGetConsentsSchema,
    grantConsent: privacyGrantConsentSchema,
    revokeConsent: privacyRevokeConsentSchema,
    getConsent: privacyGetConsentSchema,
    getConsentHistory: privacyGetConsentHistorySchema,
    hasConsent: privacyHasConsentSchema,
    getIntegrationManifest: privacyGetIntegrationManifestSchema,
    getIntegrationManifests: privacyGetIntegrationManifestsSchema,
    getAuditLog: privacyGetAuditLogSchema,
    exportAuditLog: privacyExportAuditLogSchema,
    getTelemetryStatus: privacyGetTelemetryStatusSchema,
    setTelemetryEnabled: privacySetTelemetryEnabledSchema,
    getTelemetryDataDescription: privacyGetTelemetryDataDescriptionSchema,
    getNetworkAllowlist: privacyGetNetworkAllowlistSchema,
    verifyRequest: privacyVerifyRequestSchema,
  },
  bulkImport: {
    uploadCsv: bulkImportUploadCsvSchema,
    getPreview: bulkImportGetPreviewSchema,
    autoDetectMappings: bulkImportAutoDetectMappingsSchema,
    configureMapping: bulkImportConfigureMappingSchema,
    validate: bulkImportValidateSchema,
    generateErrorReport: bulkImportGenerateErrorReportSchema,
    execute: bulkImportExecuteSchema,
    getProgress: bulkImportGetProgressSchema,
    getHistory: bulkImportGetHistorySchema,
    getSession: bulkImportGetSessionSchema,
    detectDuplicates: bulkImportDetectDuplicatesSchema,
  },
  export: {
    toVCard: exportToVCardSchema,
    toCsv: exportToCsvSchema,
    getFields: exportGetFieldsSchema,
  },
  network: {
    getStatus: networkGetStatusSchema,
  },
  activity: {
    getActive: activityGetActiveSchema,
    getRecent: activityGetRecentSchema,
    cancel: activityCancelSchema,
    retry: activityRetrySchema,
  },
};
