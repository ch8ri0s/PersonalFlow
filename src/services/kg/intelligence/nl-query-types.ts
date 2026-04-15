// SPDX-License-Identifier: EUPL-1.2
/**
 * Natural Language Query Types (Story 29.3)
 *
 * Hardened Zod schema for LLM-generated query plans.
 * Treats all LLM output as adversarial input — strict enum allow-lists,
 * regex constraints, and .strict() on all objects.
 */
import { z } from 'zod';

// ===== ALLOW-LIST CONSTANTS =====
// Exported so the executor can defensively re-check values

export const ALLOWED_QUERY_TYPES = ['fts', 'semantic', 'graph'] as const;

export const ALLOWED_ENTITY_TYPES = [
  'Contact',
  'Company',
  'Note',
  'Tag',
] as const;

export const ALLOWED_RELATION_TYPES = [
  'works_at',
  'formerly_at',
  'knows',
  'reported_to',
  'member_of',
  'tagged_with',
] as const;

export const ALLOWED_SORT_FIELDS = [
  'relevance',
  'last_interaction',
  'name',
  'created_at',
] as const;

/** Max length for a single search term */
const MAX_SEARCH_TERM_LENGTH = 100;

/** Max number of search terms */
const MAX_SEARCH_TERMS = 10;

/** Max number of entity types in a single query */
const MAX_ENTITY_TYPES = 5;

/** Max days for last_interaction_before_days filter */
const MAX_INTERACTION_DAYS = 3650;

/** Max length for company_name filter */
const MAX_COMPANY_NAME_LENGTH = 255;

/**
 * Regex for search terms and company names — allows word characters, spaces,
 * hyphens, apostrophes, dots, @, and common accented characters.
 * Rejects SQL metacharacters, semicolons, and other injection vectors.
 */
const SAFE_SEARCH_TERM_REGEX = /^[\w\s\-'.@àâäéèêëïîôöùûüç]*$/iu;

// ===== ZOD SCHEMA =====

export const KGQueryPlanSchema = z
  .object({
    query_type: z.enum(ALLOWED_QUERY_TYPES),
    search_terms: z
      .array(
        z
          .string()
          .min(1)
          .max(MAX_SEARCH_TERM_LENGTH)
          .regex(SAFE_SEARCH_TERM_REGEX)
      )
      .min(1)
      .max(MAX_SEARCH_TERMS),
    entity_types: z
      .array(z.enum(ALLOWED_ENTITY_TYPES))
      .min(1)
      .max(MAX_ENTITY_TYPES),
    filters: z
      .object({
        relation_type: z.enum(ALLOWED_RELATION_TYPES).optional(),
        company_name: z
          .string()
          .min(1)
          .max(MAX_COMPANY_NAME_LENGTH)
          .regex(SAFE_SEARCH_TERM_REGEX)
          .optional(),
        date_range: z
          .object({
            start: z.string().datetime(),
            end: z.string().datetime(),
          })
          .strict()
          .optional(),
        last_interaction_before_days: z
          .number()
          .int()
          .positive()
          .max(MAX_INTERACTION_DAYS)
          .optional(),
      })
      .strict()
      .optional(),
    sort_by: z.enum(ALLOWED_SORT_FIELDS).optional(),
  })
  .strict();

// ===== TYPESCRIPT TYPE =====

export type KGQueryPlan = z.infer<typeof KGQueryPlanSchema>;

// ===== RESULT TYPES =====

export interface NLQueryResult {
  results: NLQueryResultItem[];
  query_plan: KGQueryPlan;
  total: number;
}

export interface NLQueryResultItem {
  entity_id: string;
  name: string;
  entity_type: (typeof ALLOWED_ENTITY_TYPES)[number];
  properties: Record<string, unknown>;
  score?: number;
}

// ===== ERROR CODES =====

export const NL_QUERY_ERRORS = {
  NO_PROVIDER: 'NL_QUERY_NO_PROVIDER',
  PLAN_INVALID: 'NL_QUERY_PLAN_INVALID',
  PARSE_ERROR: 'NL_QUERY_PARSE_ERROR',
  TIMEOUT: 'NL_QUERY_TIMEOUT',
  RATE_LIMITED: 'RATE_LIMITED',
  INPUT_INVALID: 'NL_QUERY_INPUT_INVALID',
} as const;

export type NLQueryError =
  (typeof NL_QUERY_ERRORS)[keyof typeof NL_QUERY_ERRORS];
