import { describe, it, expect, beforeEach } from 'vitest';
import { MatchingService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/MatchingService';
import type { ComparisonResult } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/ComparisonService';
import type { NormalizedEntity } from '../../../../../../../src/services/kg/workflows/deduplication/interfaces';
import type { Entity } from '../../../../../../../src/types/kg';
import type { SimilarityScore } from '../../../../../../../src/services/kg/workflows/deduplication/strategies/types';

/**
 * Test Suite: MatchingService
 *
 * Phase 3 of Entity Resolution Pipeline - Threshold-based Duplicate Identification
 *
 * Purpose: Apply similarity thresholds to identify which entity pairs are duplicates
 *
 * Test Coverage:
 * - Single pair matching (above/below threshold)
 * - Batch matching operations
 * - Entity-specific thresholds (Contact vs Company)
 * - Edge cases (exact threshold, extreme scores)
 * - Error handling and validation
 *
 * Architecture:
 * - Stateless service (no instance state)
 * - ServiceResult pattern for error handling
 * - Support for entity-specific threshold configuration
 */

// Helper functions to create test entities
function createContactEntity(
  id: string,
  properties: Record<string, any>
): Entity {
  return {
    id,
    type: 'Contact',
    name: properties.first_name || properties.email || 'Test Contact',
    properties,
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function createCompanyEntity(
  id: string,
  properties: Record<string, any>
): Entity {
  return {
    id,
    type: 'Company',
    name: properties.name || 'Test Company',
    properties,
    is_current: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function createNormalizedContact(id: string, email: string): NormalizedEntity {
  return {
    id,
    type: 'Contact',
    normalizedFields: {
      email: email.toLowerCase(),
      firstName: 'test',
      lastName: 'user',
    },
    blockingKeys: [`email_domain:${email.split('@')[1]}`],
    originalEntity: createContactEntity(id, {
      email,
      first_name: 'Test',
      last_name: 'User',
    }),
  };
}

function createNormalizedCompany(
  id: string,
  name: string,
  domain: string
): NormalizedEntity {
  return {
    id,
    type: 'Company',
    normalizedFields: {
      name: name.toLowerCase(),
      domain: domain.toLowerCase(),
    },
    blockingKeys: [`domain:${domain.toLowerCase()}`],
    originalEntity: createCompanyEntity(id, {
      name,
      domain,
    }),
  };
}

function createComparisonResult(
  entity1: NormalizedEntity,
  entity2: NormalizedEntity,
  overallScore: number
): ComparisonResult {
  return {
    pair: [entity1, entity2],
    score: {
      overall: overallScore,
      components: {
        name: overallScore,
        email: overallScore,
      },
    },
  };
}

describe('MatchingService', () => {
  let matchingService: MatchingService;

  beforeEach(() => {
    matchingService = new MatchingService();
  });

  describe('matchPair', () => {
    it('should identify pair as duplicate when score is above threshold', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const comparisonResult = createComparisonResult(contact1, contact2, 0.95);

      const result = matchingService.matchPair(
        comparisonResult,
        'Contact',
        0.8
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.isDuplicate).toBe(true);
      expect(result.data!.score).toBe(0.95);
      expect(result.data!.pair).toEqual([contact1, contact2]);
    });

    it('should identify pair as NOT duplicate when score is below threshold', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact(
        'contact-2',
        'jane@different.com'
      );
      const comparisonResult = createComparisonResult(contact1, contact2, 0.3);

      const result = matchingService.matchPair(
        comparisonResult,
        'Contact',
        0.8
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.isDuplicate).toBe(false);
      expect(result.data!.score).toBe(0.3);
    });

    it('should identify pair as duplicate when score equals threshold (inclusive)', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const comparisonResult = createComparisonResult(contact1, contact2, 0.8);

      const result = matchingService.matchPair(
        comparisonResult,
        'Contact',
        0.8
      );

      expect(result.success).toBe(true);
      expect(result.data!.isDuplicate).toBe(true); // Threshold is inclusive (>=)
      expect(result.data!.score).toBe(0.8);
    });

    it('should handle perfect score (1.0) correctly', () => {
      const company1 = createNormalizedCompany(
        'company-1',
        'Acme Inc',
        'acme.com'
      );
      const company2 = createNormalizedCompany(
        'company-2',
        'Acme Inc',
        'acme.com'
      );
      const comparisonResult = createComparisonResult(company1, company2, 1.0);

      const result = matchingService.matchPair(
        comparisonResult,
        'Company',
        0.85
      );

      expect(result.success).toBe(true);
      expect(result.data!.isDuplicate).toBe(true);
      expect(result.data!.score).toBe(1.0);
    });

    it('should handle zero score correctly', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact(
        'contact-2',
        'completely@different.com'
      );
      const comparisonResult = createComparisonResult(contact1, contact2, 0.0);

      const result = matchingService.matchPair(
        comparisonResult,
        'Contact',
        0.8
      );

      expect(result.success).toBe(true);
      expect(result.data!.isDuplicate).toBe(false);
      expect(result.data!.score).toBe(0.0);
    });

    it('should use default threshold of 0.8 when not provided', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const comparisonResult = createComparisonResult(contact1, contact2, 0.85);

      const result = matchingService.matchPair(comparisonResult, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.isDuplicate).toBe(true); // 0.85 >= 0.8 (default)
    });

    it('should return error for invalid threshold (< 0)', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const comparisonResult = createComparisonResult(contact1, contact2, 0.9);

      const result = matchingService.matchPair(
        comparisonResult,
        'Contact',
        -0.1
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid threshold');
      expect(result.code).toBe(400);
    });

    it('should return error for invalid threshold (> 1)', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const comparisonResult = createComparisonResult(contact1, contact2, 0.9);

      const result = matchingService.matchPair(
        comparisonResult,
        'Contact',
        1.5
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid threshold');
      expect(result.code).toBe(400);
    });
  });

  describe('batchMatch', () => {
    it('should match multiple pairs in batch', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const contact3 = createNormalizedContact(
        'contact-3',
        'jane@different.com'
      );

      const comparisons: ComparisonResult[] = [
        createComparisonResult(contact1, contact2, 0.95), // Duplicate
        createComparisonResult(contact1, contact3, 0.2), // Not duplicate
        createComparisonResult(contact2, contact3, 0.15), // Not duplicate
      ];

      const result = matchingService.batchMatch(comparisons, 'Contact', 0.8);

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(3);

      // First pair should be duplicate
      expect(result.data![0].isDuplicate).toBe(true);
      expect(result.data![0].score).toBe(0.95);

      // Second and third pairs should not be duplicates
      expect(result.data![1].isDuplicate).toBe(false);
      expect(result.data![2].isDuplicate).toBe(false);
    });

    it('should handle empty array', () => {
      const result = matchingService.batchMatch([], 'Contact', 0.8);

      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
      expect(result.message).toContain('No comparison results to match');
    });

    it('should handle large batch efficiently', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const comparisons: ComparisonResult[] = [];

      // Create 100 comparison results
      for (let i = 2; i <= 101; i++) {
        const contact = createNormalizedContact(
          `contact-${i}`,
          `user${i}@example.com`
        );
        comparisons.push(
          createComparisonResult(contact1, contact, Math.random())
        );
      }

      const startTime = Date.now();
      const result = matchingService.batchMatch(comparisons, 'Contact', 0.8);
      const duration = Date.now() - startTime;

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(100);
      expect(duration).toBeLessThan(100); // Should complete in < 100ms
    });

    it('should filter to only duplicates when requested', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const contact3 = createNormalizedContact(
        'contact-3',
        'jane@different.com'
      );

      const comparisons: ComparisonResult[] = [
        createComparisonResult(contact1, contact2, 0.95), // Duplicate
        createComparisonResult(contact1, contact3, 0.2), // Not duplicate
        createComparisonResult(contact2, contact3, 0.15), // Not duplicate
      ];

      const result = matchingService.batchMatch(comparisons, 'Contact', 0.8, {
        duplicatesOnly: true,
      });

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(1); // Only the duplicate
      expect(result.data![0].isDuplicate).toBe(true);
      expect(result.data![0].score).toBe(0.95);
    });

    it('should use default threshold when not provided', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');

      const comparisons: ComparisonResult[] = [
        createComparisonResult(contact1, contact2, 0.85), // Above default 0.8
      ];

      const result = matchingService.batchMatch(comparisons, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data![0].isDuplicate).toBe(true);
    });

    it('should return error for invalid threshold in batch', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');

      const comparisons: ComparisonResult[] = [
        createComparisonResult(contact1, contact2, 0.9),
      ];

      const result = matchingService.batchMatch(comparisons, 'Contact', 2.0);

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid threshold');
      expect(result.code).toBe(400);
    });
  });

  describe('Entity-Specific Thresholds', () => {
    it('should support different thresholds for Contact entities', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const comparisonResult = createComparisonResult(contact1, contact2, 0.75);

      // Contact threshold: 0.7 (more lenient for contacts due to name variations)
      const result = matchingService.matchPair(
        comparisonResult,
        'Contact',
        0.7
      );

      expect(result.success).toBe(true);
      expect(result.data!.isDuplicate).toBe(true);
    });

    it('should support different thresholds for Company entities', () => {
      const company1 = createNormalizedCompany(
        'company-1',
        'Acme Inc',
        'acme.com'
      );
      const company2 = createNormalizedCompany(
        'company-2',
        'Acme Inc',
        'acme.com'
      );
      const comparisonResult = createComparisonResult(company1, company2, 0.9);

      // Company threshold: 0.85 (stricter for companies due to domain matching)
      const result = matchingService.matchPair(
        comparisonResult,
        'Company',
        0.85
      );

      expect(result.success).toBe(true);
      expect(result.data!.isDuplicate).toBe(true);
    });

    it('should handle mixed entity types in batch with single threshold', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const company1 = createNormalizedCompany(
        'company-1',
        'Acme Inc',
        'acme.com'
      );
      const company2 = createNormalizedCompany(
        'company-2',
        'Acme Inc',
        'acme.com'
      );

      const contactComparisons: ComparisonResult[] = [
        createComparisonResult(contact1, contact2, 0.95),
      ];
      const companyComparisons: ComparisonResult[] = [
        createComparisonResult(company1, company2, 0.95),
      ];

      const contactResult = matchingService.batchMatch(
        contactComparisons,
        'Contact',
        0.8
      );
      const companyResult = matchingService.batchMatch(
        companyComparisons,
        'Company',
        0.85
      );

      expect(contactResult.success).toBe(true);
      expect(contactResult.data![0].isDuplicate).toBe(true);
      expect(companyResult.success).toBe(true);
      expect(companyResult.data![0].isDuplicate).toBe(true);
    });
  });

  describe('Edge Cases with Field Scores', () => {
    it('should preserve field scores in match results', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');

      const comparisonWithFieldScores: ComparisonResult = {
        pair: [contact1, contact2],
        score: {
          overall: 0.95,
          components: {
            email: 1.0,
            firstName: 0.9,
            lastName: 0.95,
          },
          fieldScores: {
            email: 1.0,
            firstName: 0.9,
            lastName: 0.95,
          },
        },
      };

      const result = matchingService.matchPair(
        comparisonWithFieldScores,
        'Contact',
        0.8
      );

      expect(result.success).toBe(true);
      expect(result.data!.isDuplicate).toBe(true);
      expect(result.data!.similarityScore).toBeDefined();
      expect(result.data!.similarityScore?.fieldScores).toEqual({
        email: 1.0,
        firstName: 0.9,
        lastName: 0.95,
      });
    });

    it('should handle batch with field scores', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const contact3 = createNormalizedContact('contact-3', 'jane@different.com');

      const comparisonsWithFieldScores: ComparisonResult[] = [
        {
          pair: [contact1, contact2],
          score: {
            overall: 0.95,
            fieldScores: {
              email: 1.0,
              firstName: 0.9,
            },
          },
        },
        {
          pair: [contact2, contact3],
          score: {
            overall: 0.2,
            fieldScores: {
              email: 0.0,
              firstName: 0.4,
            },
          },
        },
      ];

      const result = matchingService.batchMatch(
        comparisonsWithFieldScores,
        'Contact',
        0.8
      );

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(2);
      expect(result.data![0].similarityScore?.fieldScores).toBeDefined();
    });
  });

  describe('Match Statistics', () => {
    it('should include match statistics in result metadata', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact('contact-2', 'john@example.com');
      const contact3 = createNormalizedContact(
        'contact-3',
        'jane@different.com'
      );

      const comparisons: ComparisonResult[] = [
        createComparisonResult(contact1, contact2, 0.95), // Duplicate
        createComparisonResult(contact1, contact3, 0.2), // Not duplicate
        createComparisonResult(contact2, contact3, 0.15), // Not duplicate
      ];

      const result = matchingService.batchMatch(comparisons, 'Contact', 0.8);

      expect(result.success).toBe(true);
      expect(result.message).toContain('1 duplicates found'); // 1 out of 3
    });

    it('should report zero duplicates when none found', () => {
      const contact1 = createNormalizedContact('contact-1', 'john@example.com');
      const contact2 = createNormalizedContact(
        'contact-2',
        'jane@different.com'
      );

      const comparisons: ComparisonResult[] = [
        createComparisonResult(contact1, contact2, 0.2), // Below threshold
      ];

      const result = matchingService.batchMatch(comparisons, 'Contact', 0.8);

      expect(result.success).toBe(true);
      expect(result.message).toContain('0 duplicates found');
    });
  });
});
