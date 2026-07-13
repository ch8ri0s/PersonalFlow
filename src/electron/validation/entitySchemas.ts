// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity CRUD and type-specific validation schemas.
 */
import { z } from 'zod';
import {
  uuidSchema,
  entityTypeSchema,
  emailSchema,
  urlSchema,
} from './commonSchemas';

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

// Story 55.1: "mark verified" — stamps last_verified_at, no field changes.
export const entityMarkVerifiedSchema = z.object({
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
    linkedin_url: urlSchema.optional().or(z.literal('')),
    company: z.string().max(255).optional(),
    company_id: uuidSchema.optional(),
    location: z.string().max(500).optional(),
    website: urlSchema.optional().or(z.literal('')),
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
    website: urlSchema.optional().or(z.literal('')),
    description: z.string().max(5000).optional(),
    location: z.string().max(500).optional(),
    founded: z.string().max(50).optional(),
  })
  .passthrough();

// Generic update schema (fallback for other entity types)
// eslint-disable-next-line @typescript-eslint/no-unused-vars
const genericUpdateDataSchema = z.record(z.string(), z.any());

// Update schema with optional type field for backward compatibility.
// When `type` is provided, apply type-specific validation.
// When `observation` is provided, the handler atomically records an
// audit observation on the contact entity alongside the update (P10 —
// originally deferred from Story 44.2's Save URL flow which wanted an
// audit row but had no IPC hook to produce one).
export const entityUpdateSchema = z
  .object({
    id: uuidSchema,
    type: entityTypeSchema.optional(), // Optional for backward compatibility
    data: z.record(z.string(), z.any()),
    observation: z
      .object({
        type: z.string().min(1),
        category: z.string().min(1).optional(),
        content: z.string().min(1),
        source: z.string().min(1),
        properties: z.record(z.string(), z.unknown()).optional(),
      })
      .optional(),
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

export const entitySchemas = {
  create: entityCreateSchema,
  createWithDuplicateCheck: entityCreateWithDuplicateCheckSchema,
  get: entityGetSchema,
  markVerified: entityMarkVerifiedSchema,
  update: entityUpdateSchema,
  delete: entityDeleteSchema,
  getCascadeImpact: entityGetCascadeImpactSchema,
  restore: entityRestoreSchema,
  search: entitySearchSchema,
  batchGet: entityBatchGetSchema,
  query: entityQuerySchema,
  navigation: entityNavigationSchema,
};
