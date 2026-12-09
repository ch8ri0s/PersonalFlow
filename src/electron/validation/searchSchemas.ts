// SPDX-License-Identifier: EUPL-1.2
/**
 * Search operation validation schemas.
 */
import { z } from 'zod';
import { uuidSchema, emailSchema, entityTypeSchema } from './commonSchemas';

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

// Story 90.4: the contacts search box (text leg ∪ phone leg, no model). The
// query is capped here, before any regex runs; the phone parser itself only
// reads the first 64 characters.
export const CONTACT_SEARCH_QUERY_MAX = 256;

export const searchContactsSchema = z.object({
  query: z.string().min(1).max(CONTACT_SEARCH_QUERY_MAX),
  entity_types: z.array(entityTypeSchema).optional(),
  limit: z.number().int().positive().max(100).optional().default(50),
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

export const searchHybridSchema = z.object({
  query: z.string().min(1),
  entity_types: z.array(entityTypeSchema).optional(),
  top_k: z.number().int().positive().max(50).optional().default(5),
  candidate_multiplier: z.number().int().min(1).max(10).optional().default(3),
  rrf_k: z.number().int().positive().optional().default(60),
  heading_boost: z.number().min(0).max(1).optional().default(0.05),
  mmr_lambda: z.number().min(0).max(1).optional().default(0.7),
  similarity_threshold: z.number().min(0).max(1).optional(),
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

export const searchSchemas = {
  byName: searchByNameSchema,
  byEmail: searchByEmailSchema,
  byPhone: searchByPhoneSchema,
  semantic: searchSemanticSchema,
  duplicates: searchDuplicatesSchema,
  fullText: searchFullTextSchema,
  contacts: searchContactsSchema,
  hybrid: searchHybridSchema,
  companyDashboard: searchCompanyDashboardSchema,
  findPath: searchFindPathSchema,
  findAllPaths: searchFindAllPathsSchema,
  getConnectionDegrees: searchGetConnectionDegreesSchema,
  getConnectionsByDegree: searchGetConnectionsByDegreeSchema,
};
