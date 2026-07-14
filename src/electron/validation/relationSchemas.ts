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

/**
 * Lean edge-list query for the "show all" relationship graph view — see
 * `RelationQueryRepository.getGraphEdgesForEntities`. `entity_ids` is
 * capped generously (10000) since it carries the full set of currently
 * loaded contacts/companies/tags (not just the 200-contact render cap);
 * the repository chunks the IN-clause internally regardless of size.
 */
export const relationGraphEdgesSchema = z.object({
  entity_ids: z.array(uuidSchema).min(1).max(10000),
  limit: z.number().int().positive().max(20000).optional(),
});

// ── Point-in-time employment queries (Story 56.2) ──────────────────────────

/**
 * Full ISO date or timestamp string: a complete `YYYY-MM-DD`, optionally with a
 * time suffix (e.g. "2024-01-01" or "2024-01-01T09:12:34.567Z").
 *
 * MUST be day-precision: a bare year ("2024") or year-month ("2024-06") is
 * REJECTED at the IPC boundary. `RelationshipQueryService.endOfDay` only pads
 * exactly-10-char strings to end-of-day, so a sub-day query date would skip that
 * padding and silently produce wrong/empty asOf results — better to reject it
 * here than mishandle it downstream.
 */
const isoDateSchema = z
  .string()
  .regex(
    // Strict day-precision date; optional time suffix validated as a flat
    // char class (digits/`:`/`.`/`Z`/`+`/`-`) rather than nested alternating
    // groups — same accepted set, far lower regex complexity (Sonar S5843).
    /^\d{4}-\d{2}-\d{2}(T[\d:.+Z-]+)?$/,
    'must be a full YYYY-MM-DD date (optionally with a time suffix)'
  )
  .max(40);

export const employerAsOfSchema = z.object({
  contact_id: uuidSchema,
  date: isoDateSchema,
});

export const contactsAtCompanySchema = z.object({
  company_id: uuidSchema,
  date: isoDateSchema,
  period_end: isoDateSchema.optional(),
});

// ── Inferred connections (co-attendance, slice 1) ──────────────────────────

/** Single inference signal in slice 1. */
export const inferredSignalTypeSchema = z.enum(['co_attendance']);

export const inferConnectionsSchema = z.object({
  contact_id: uuidSchema,
  size_cap: z.number().int().positive().max(1000).optional(),
  floor: z.number().min(0).max(1).optional(),
  half_life_months: z.number().positive().max(120).optional(),
});

export const promoteInferredSchema = z.object({
  from_entity_id: uuidSchema,
  to_entity_id: uuidSchema,
  signal_type: inferredSignalTypeSchema,
  confidence: z.number().min(0).max(1),
  evidence: z.string().max(2000),
});

export const dismissInferredSchema = z.object({
  from_entity_id: uuidSchema,
  to_entity_id: uuidSchema,
  signal_type: inferredSignalTypeSchema,
});

export const relationSchemas = {
  create: relationCreateSchema,
  get: relationGetSchema,
  delete: relationDeleteSchema,
  traverse: relationTraverseSchema,
  batchGet: relationBatchGetSchema,
  query: relationQuerySchema,
  graphEdges: relationGraphEdgesSchema,
  employerAsOf: employerAsOfSchema,
  contactsAtCompany: contactsAtCompanySchema,
  inferConnections: inferConnectionsSchema,
  promoteInferred: promoteInferredSchema,
  dismissInferred: dismissInferredSchema,
};
