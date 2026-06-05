// SPDX-License-Identifier: EUPL-1.2
/**
 * Relationship operation validation schemas.
 */
import { z } from 'zod';
import { uuidSchema } from './commonSchemas';

export const relationTypeSchema = z.enum([
  'has_email',
  'has_phone',
  'has_social_profile',
  'has_note',
  'works_at',
  'participated_in',
  'met_at',
  'tagged_with',
  'part_of',
  'has_setting',
  'has_preference',
  'has_consent',
  'has_integration',
  'reports_to',
  'manages',
  'colleagues',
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
  relation_types: z.array(relationTypeSchema).max(20).optional(),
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

export const relationSchemas = {
  create: relationCreateSchema,
  get: relationGetSchema,
  delete: relationDeleteSchema,
  traverse: relationTraverseSchema,
  batchGet: relationBatchGetSchema,
  query: relationQuerySchema,
};
