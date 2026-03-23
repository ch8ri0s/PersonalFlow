/**
 * Company Deduplication Strategy - Scoring Logic Tests (TDD)
 *
 * Tests to expose and fix scoring inconsistency with Contact strategy.
 * PROBLEM: Company strategy sets score=0 for missing fields, incorrectly
 * adding their weight to totalWeight.
 *
 * EXPECTED: Missing fields should be skipped (not added to fieldScores),
 * matching Contact strategy behavior.
 */

import { describe, it, expect } from 'vitest';
import { CompanyDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/CompanyDeduplicationStrategy';
import type { Entity } from '../../../../../../src/types/kg';

describe('CompanyDeduplicationStrategy - Scoring Logic (TDD)', () => {
  const strategy = new CompanyDeduplicationStrategy();

  describe('Missing field handling', () => {
    it('should skip missing domain field (not set score to 0)', () => {
      const company1: Entity = {
        id: 'comp-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
          // domain missing
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'comp-2',
        type: 'Company',
        name: 'Acme Corp',
        properties: {
          name: 'Acme Corp',
          // domain missing
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = strategy.calculateSimilarity(company1, company2);

      // Domain should NOT be in fieldScores if both are missing
      expect(result.fieldScores.domain).toBeUndefined();
    });

    it('should skip missing website field (not set score to 0)', () => {
      const company1: Entity = {
        id: 'comp-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
          domain: 'acme.com',
          // website missing
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'comp-2',
        type: 'Company',
        name: 'Acme Corp',
        properties: {
          name: 'Acme Corp',
          domain: 'acme.com',
          // website missing
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = strategy.calculateSimilarity(company1, company2);

      // Website should NOT be in fieldScores if both are missing
      expect(result.fieldScores.website).toBeUndefined();
    });

    it('should skip field when only one entity has it', () => {
      const company1: Entity = {
        id: 'comp-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
          domain: 'acme.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'comp-2',
        type: 'Company',
        name: 'Acme Corp',
        properties: {
          name: 'Acme Corp',
          // domain missing
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = strategy.calculateSimilarity(company1, company2);

      // Domain should NOT be in fieldScores if only one has it
      expect(result.fieldScores.domain).toBeUndefined();
    });
  });

  describe('Weighted score calculation', () => {
    it('should only include weights for present fields', () => {
      const company1: Entity = {
        id: 'comp-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
          // Only name field present
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'comp-2',
        type: 'Company',
        name: 'Acme Corporation',
        properties: {
          name: 'Acme Corporation',
          // Only name field present
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = strategy.calculateSimilarity(company1, company2);

      // Should only have name in fieldScores
      expect(Object.keys(result.fieldScores)).toEqual(['name']);

      // Overall score should be based on name similarity only
      // "Acme Inc." vs "Acme Corporation" should have high similarity (both start with "Acme")
      expect(result.overall).toBeGreaterThan(0.7);
    });

    it('should calculate correct weighted average with partial fields', () => {
      const company1: Entity = {
        id: 'comp-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
          domain: 'acme.com',
          // website missing
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'comp-2',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
          domain: 'acme.com',
          // website missing
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = strategy.calculateSimilarity(company1, company2);

      // Perfect match on name and domain
      expect(result.fieldScores.name).toBe(1.0);
      expect(result.fieldScores.domain).toBe(1.0);
      expect(result.fieldScores.website).toBeUndefined();

      // Overall should be 1.0 (perfect match on available fields)
      expect(result.overall).toBe(1.0);
    });

    it('should not penalize missing fields in overall score', () => {
      // Two companies with exact name match, no other fields
      const company1: Entity = {
        id: 'comp-1',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'comp-2',
        type: 'Company',
        name: 'Acme Inc.',
        properties: {
          name: 'Acme Inc.',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = strategy.calculateSimilarity(company1, company2);

      // With only name field, exact match should give 1.0 overall score
      // NOT lowered by missing domain/website
      expect(result.overall).toBe(1.0);
    });
  });

  describe('Consistency with Contact strategy', () => {
    it('should match Contact strategy behavior: skip missing fields', () => {
      // This test documents expected behavior to match Contact strategy
      const company1: Entity = {
        id: 'comp-1',
        type: 'Company',
        name: 'Test Inc.',
        properties: {
          name: 'Test Inc.',
          domain: 'test.com',
          // website missing
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'comp-2',
        type: 'Company',
        name: 'Test Corp',
        properties: {
          name: 'Test Corp',
          // domain and website missing
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = strategy.calculateSimilarity(company1, company2);

      // Only name should be scored (domain missing in company2, website missing in both)
      expect(Object.keys(result.fieldScores)).toEqual(['name']);

      // Domain should be skipped (not set to 0)
      expect(result.fieldScores.domain).toBeUndefined();
      expect(result.fieldScores.website).toBeUndefined();
    });
  });

  describe('Edge cases', () => {
    it('should handle all fields missing gracefully', () => {
      const company1: Entity = {
        id: 'comp-1',
        type: 'Company',
        name: '',
        properties: {},
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'comp-2',
        type: 'Company',
        name: '',
        properties: {},
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = strategy.calculateSimilarity(company1, company2);

      // No fields to compare
      expect(Object.keys(result.fieldScores)).toHaveLength(0);
      expect(result.overall).toBe(0);
    });

    it('should handle null properties gracefully', () => {
      const company1: Entity = {
        id: 'comp-1',
        type: 'Company',
        name: 'Test',
        properties: null as any,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const company2: Entity = {
        id: 'comp-2',
        type: 'Company',
        name: 'Test',
        properties: null as any,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const result = strategy.calculateSimilarity(company1, company2);

      expect(result.fieldScores).toBeDefined();
      expect(result.overall).toBeGreaterThanOrEqual(0);
    });
  });
});
