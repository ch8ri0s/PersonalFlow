// SPDX-License-Identifier: EUPL-1.2
/**
 * KGQueryPlan Zod Schema Unit Tests (Story 29.3)
 *
 * Validates the hardened Zod schema rejects adversarial LLM output:
 * - Enum allow-lists for query_type, entity_type, relation_type, sort_by
 * - Regex constraints on search_terms and company_name
 * - .strict() rejects unknown keys at root and nested levels
 * - Boundary limits on arrays, string lengths, and numeric ranges
 */

import { describe, it, expect } from 'vitest';
import {
  KGQueryPlanSchema,
  ALLOWED_QUERY_TYPES,
  ALLOWED_ENTITY_TYPES,
  ALLOWED_RELATION_TYPES,
  ALLOWED_SORT_FIELDS,
  NL_QUERY_ERRORS,
} from '../../../../../src/services/kg/intelligence/nl-query-types';

// ─── Helpers ────────────────────────────────────────────────────────────────

/** Minimal valid plan for mutation tests */
function validPlan(overrides: Record<string, unknown> = {}) {
  return {
    query_type: 'fts',
    search_terms: ['alice'],
    entity_types: ['Contact'],
    ...overrides,
  };
}

// ─── Valid Plans ────────────────────────────────────────────────────────────

describe('KGQueryPlanSchema', () => {
  describe('valid plans', () => {
    it('accepts a minimal FTS plan', () => {
      const result = KGQueryPlanSchema.safeParse(validPlan());
      expect(result.success).toBe(true);
    });

    it('accepts a semantic plan with multiple entity types', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          query_type: 'semantic',
          entity_types: ['Contact', 'Company', 'Note'],
        })
      );
      expect(result.success).toBe(true);
    });

    it('accepts a graph plan with filters', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          query_type: 'graph',
          search_terms: ['Google'],
          entity_types: ['Contact'],
          filters: {
            relation_type: 'works_at',
            company_name: 'Google',
          },
          sort_by: 'relevance',
        })
      );
      expect(result.success).toBe(true);
    });

    it('accepts a plan with date_range filter', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          filters: {
            date_range: {
              start: '2025-01-01T00:00:00Z',
              end: '2025-12-31T23:59:59Z',
            },
          },
        })
      );
      expect(result.success).toBe(true);
    });

    it('accepts a plan with last_interaction_before_days filter', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          filters: {
            last_interaction_before_days: 180,
          },
        })
      );
      expect(result.success).toBe(true);
    });

    it('accepts all valid query_type values', () => {
      for (const queryType of ALLOWED_QUERY_TYPES) {
        const result = KGQueryPlanSchema.safeParse(
          validPlan({ query_type: queryType })
        );
        expect(result.success).toBe(true);
      }
    });

    it('accepts all valid entity_type values', () => {
      for (const entityType of ALLOWED_ENTITY_TYPES) {
        const result = KGQueryPlanSchema.safeParse(
          validPlan({ entity_types: [entityType] })
        );
        expect(result.success).toBe(true);
      }
    });

    it('accepts all valid relation_type values', () => {
      for (const relType of ALLOWED_RELATION_TYPES) {
        const result = KGQueryPlanSchema.safeParse(
          validPlan({ filters: { relation_type: relType } })
        );
        expect(result.success).toBe(true);
      }
    });

    it('accepts all valid sort_by values', () => {
      for (const sortBy of ALLOWED_SORT_FIELDS) {
        const result = KGQueryPlanSchema.safeParse(
          validPlan({ sort_by: sortBy })
        );
        expect(result.success).toBe(true);
      }
    });

    it('accepts accented characters in search_terms', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: ['François', 'Müller', "O'Brien"] })
      );
      expect(result.success).toBe(true);
    });

    it('accepts search terms with dots and @ signs', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: ['john.doe', 'user@example'] })
      );
      expect(result.success).toBe(true);
    });
  });

  // ─── Enum Allow-Lists ──────────────────────────────────────────────────

  describe('enum allow-lists', () => {
    it('rejects unknown query_type', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ query_type: 'sql' })
      );
      expect(result.success).toBe(false);
    });

    it('rejects unknown entity_type', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ entity_types: ['User'] })
      );
      expect(result.success).toBe(false);
    });

    it('rejects unknown relation_type', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { relation_type: 'manages' } })
      );
      expect(result.success).toBe(false);
    });

    it('rejects unknown sort_by', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ sort_by: 'email' })
      );
      expect(result.success).toBe(false);
    });
  });

  // ─── search_terms validation ───────────────────────────────────────────

  describe('search_terms', () => {
    it('requires at least 1 item (min 1)', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: [] })
      );
      expect(result.success).toBe(false);
    });

    it('allows up to 10 items', () => {
      const terms = Array.from({ length: 10 }, (_, i) => `term${i}`);
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: terms })
      );
      expect(result.success).toBe(true);
    });

    it('rejects more than 10 items', () => {
      const terms = Array.from({ length: 11 }, (_, i) => `term${i}`);
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: terms })
      );
      expect(result.success).toBe(false);
    });

    it('each term max 100 chars', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: ['a'.repeat(100)] })
      );
      expect(result.success).toBe(true);
    });

    it('rejects term longer than 100 chars', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: ['a'.repeat(101)] })
      );
      expect(result.success).toBe(false);
    });

    it('rejects empty string term (min 1)', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: [''] })
      );
      expect(result.success).toBe(false);
    });

    it('rejects SQL injection via semicolon', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: ["'; DROP TABLE entities;--"] })
      );
      expect(result.success).toBe(false);
    });

    it('rejects SQL injection via OR 1=1', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: ['OR 1=1'] })
      );
      expect(result.success).toBe(false);
    });

    it('rejects semicolons in search terms', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: ['test; SELECT *'] })
      );
      expect(result.success).toBe(false);
    });

    it('rejects parentheses in search terms', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ search_terms: ['test()'] })
      );
      expect(result.success).toBe(false);
    });
  });

  // ─── company_name validation ───────────────────────────────────────────

  describe('company_name filter', () => {
    it('accepts valid company name', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { company_name: 'Acme Corp' } })
      );
      expect(result.success).toBe(true);
    });

    it('requires min 1 char', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { company_name: '' } })
      );
      expect(result.success).toBe(false);
    });

    it('allows up to 255 chars', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { company_name: 'A'.repeat(255) } })
      );
      expect(result.success).toBe(true);
    });

    it('rejects more than 255 chars', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { company_name: 'A'.repeat(256) } })
      );
      expect(result.success).toBe(false);
    });

    it('rejects injection in company_name', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { company_name: "'; DROP TABLE entities;--" } })
      );
      expect(result.success).toBe(false);
    });

    it('rejects semicolons in company_name', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { company_name: 'test;evil' } })
      );
      expect(result.success).toBe(false);
    });
  });

  // ─── .strict() unknown keys ────────────────────────────────────────────

  describe('.strict() rejects unknown keys', () => {
    it('rejects unknown key at root level', () => {
      const result = KGQueryPlanSchema.safeParse({
        ...validPlan(),
        malicious_field: 'payload',
      });
      expect(result.success).toBe(false);
    });

    it('rejects unknown key inside filters', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          filters: {
            relation_type: 'works_at',
            sql_injection: 'DROP TABLE',
          },
        })
      );
      expect(result.success).toBe(false);
    });

    it('rejects unknown key inside date_range', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          filters: {
            date_range: {
              start: '2025-01-01T00:00:00Z',
              end: '2025-12-31T23:59:59Z',
              extra: 'bad',
            },
          },
        })
      );
      expect(result.success).toBe(false);
    });
  });

  // ─── entity_types ─────────────────────────────────────────────────────

  describe('entity_types', () => {
    it('requires at least 1 entity type', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ entity_types: [] })
      );
      expect(result.success).toBe(false);
    });

    it('allows up to 5 entity types', () => {
      // Only 4 valid types exist, so test with all 4
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          entity_types: ['Contact', 'Company', 'Note', 'Tag'],
        })
      );
      expect(result.success).toBe(true);
    });
  });

  // ─── date_range ───────────────────────────────────────────────────────

  describe('date_range filter', () => {
    it('requires valid ISO datetime for start', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          filters: {
            date_range: {
              start: 'not-a-date',
              end: '2025-12-31T23:59:59Z',
            },
          },
        })
      );
      expect(result.success).toBe(false);
    });

    it('requires valid ISO datetime for end', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          filters: {
            date_range: {
              start: '2025-01-01T00:00:00Z',
              end: 'not-a-date',
            },
          },
        })
      );
      expect(result.success).toBe(false);
    });

    it('rejects date_range with extra fields (.strict())', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({
          filters: {
            date_range: {
              start: '2025-01-01T00:00:00Z',
              end: '2025-12-31T23:59:59Z',
              timezone: 'UTC',
            },
          },
        })
      );
      expect(result.success).toBe(false);
    });
  });

  // ─── last_interaction_before_days ──────────────────────────────────────

  describe('last_interaction_before_days filter', () => {
    it('accepts a positive integer', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { last_interaction_before_days: 90 } })
      );
      expect(result.success).toBe(true);
    });

    it('rejects zero (must be positive)', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { last_interaction_before_days: 0 } })
      );
      expect(result.success).toBe(false);
    });

    it('rejects negative values', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { last_interaction_before_days: -30 } })
      );
      expect(result.success).toBe(false);
    });

    it('rejects float values (must be integer)', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { last_interaction_before_days: 30.5 } })
      );
      expect(result.success).toBe(false);
    });

    it('accepts max value of 3650', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { last_interaction_before_days: 3650 } })
      );
      expect(result.success).toBe(true);
    });

    it('rejects value exceeding 3650', () => {
      const result = KGQueryPlanSchema.safeParse(
        validPlan({ filters: { last_interaction_before_days: 3651 } })
      );
      expect(result.success).toBe(false);
    });
  });

  // ─── Error codes exported ──────────────────────────────────────────────

  describe('NL_QUERY_ERRORS constants', () => {
    it('exports all expected error codes', () => {
      expect(NL_QUERY_ERRORS.NO_PROVIDER).toBe('NL_QUERY_NO_PROVIDER');
      expect(NL_QUERY_ERRORS.PLAN_INVALID).toBe('NL_QUERY_PLAN_INVALID');
      expect(NL_QUERY_ERRORS.PARSE_ERROR).toBe('NL_QUERY_PARSE_ERROR');
      expect(NL_QUERY_ERRORS.TIMEOUT).toBe('NL_QUERY_TIMEOUT');
      expect(NL_QUERY_ERRORS.RATE_LIMITED).toBe('RATE_LIMITED');
      expect(NL_QUERY_ERRORS.INPUT_INVALID).toBe('NL_QUERY_INPUT_INVALID');
    });
  });
});
