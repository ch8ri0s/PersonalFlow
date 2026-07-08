/**
 * ComparisonService Tests (TDD - Phase 2.3)
 *
 * Tests written BEFORE implementation to follow strict TDD methodology.
 * ComparisonService handles entity similarity calculation using strategies.
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ComparisonService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/ComparisonService';
import { ContactDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import { CompanyDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/CompanyDeduplicationStrategy';
import { UnifiedDedupMatcher } from '../../../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import type { NormalizedEntity } from '../../../../../../../src/services/kg/workflows/deduplication/interfaces';
import type { Entity } from '../../../../../../../src/types/kg';
import * as hashUtils from '../../../../../../../src/utils/hashUtils';

// Helper to create Entity objects for testing
// Note: Contact schema uses emails/phones arrays, not email/phone strings
function createContactEntity(
  id: string,
  properties: Record<string, any>
): Entity {
  return {
    id,
    type: 'Contact',
    name:
      properties.first_name ||
      properties.emails?.[0]?.value ||
      properties.email ||
      'Test',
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

describe('ComparisonService - TDD', () => {
  let comparisonService: ComparisonService;
  let contactStrategy: ContactDeduplicationStrategy;
  let companyStrategy: CompanyDeduplicationStrategy;

  beforeEach(() => {
    contactStrategy = new ContactDeduplicationStrategy();
    companyStrategy = new CompanyDeduplicationStrategy();
    comparisonService = new ComparisonService(contactStrategy, companyStrategy);
  });

  describe('Single entity comparison', () => {
    it('should compare two Contact entities', () => {
      const contact1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-1', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        }),
      };

      const contact2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-2', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        }),
      };

      const result = comparisonService.compareEntities(
        contact1,
        contact2,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.overall).toBeGreaterThan(0.9); // High similarity
      expect(result.data!.fieldScores).toBeDefined();
    });

    it('should compare two Company entities', () => {
      const company1: NormalizedEntity = {
        id: 'company-1',
        type: 'Company',
        normalizedFields: {
          name: 'acme',
          domain: 'acme.com',
        },
        blockingKeys: [],
        originalEntity: createCompanyEntity('company-1', {
          name: 'Acme Inc.',
          domain: 'acme.com',
        }),
      };

      const company2: NormalizedEntity = {
        id: 'company-2',
        type: 'Company',
        normalizedFields: {
          name: 'acme',
          domain: 'acme.com',
        },
        blockingKeys: [],
        originalEntity: createCompanyEntity('company-2', {
          name: 'Acme Corporation',
          domain: 'acme.com',
        }),
      };

      const result = comparisonService.compareEntities(
        company1,
        company2,
        'Company'
      );

      expect(result.success).toBe(true);
      expect(result.data!.overall).toBe(1.0); // Perfect match
    });

    it('should return low similarity for different entities', () => {
      const contact1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-1', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        }),
      };

      const contact2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: {
          email: 'jane@different.com',
          firstName: 'jane',
          lastName: 'smith',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-2', {
          emails: [{ value: 'jane@different.com', isPrimary: true }],
          first_name: 'Jane',
          last_name: 'Smith',
        }),
      };

      const result = comparisonService.compareEntities(
        contact1,
        contact2,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data!.overall).toBeLessThan(0.5); // Low similarity
    });

    it('should handle entities with missing fields', () => {
      const contact1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
        },
        blockingKeys: [],
        originalEntity: {
          id: 'contact-1',
          type: 'Contact',
          name: 'John',
          properties: {
            emails: [{ value: 'john@example.com', isPrimary: true }],
          },
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      };

      const contact2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: {
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: [],
        originalEntity: {
          id: 'contact-2',
          type: 'Contact',
          name: 'John Doe',
          properties: { first_name: 'John', last_name: 'Doe' },
          is_current: 1,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      };

      const result = comparisonService.compareEntities(
        contact1,
        contact2,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      // Should handle gracefully (no shared fields)
    });
  });

  describe('Error handling', () => {
    it('should return error for unsupported entity type', () => {
      const entity1: NormalizedEntity = {
        id: 'entity-1',
        type: 'Unknown' as any,
        normalizedFields: {},
        blockingKeys: [],
        originalEntity: createContactEntity('contact-tmp', {
          emails: [{ value: 'test@example.com', isPrimary: true }],
        }),
      };

      const entity2: NormalizedEntity = {
        id: 'entity-2',
        type: 'Unknown' as any,
        normalizedFields: {},
        blockingKeys: [],
        originalEntity: createContactEntity('contact-tmp', {
          emails: [{ value: 'test@example.com', isPrimary: true }],
        }),
      };

      const result = comparisonService.compareEntities(
        entity1,
        entity2,
        'Unknown' as any
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Unsupported entity type');
    });

    it('should handle strategy throwing error gracefully', () => {
      const contact1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: null as any, // Potentially problematic
        blockingKeys: [],
        originalEntity: createContactEntity('contact-tmp', {
          emails: [{ value: 'test@example.com', isPrimary: true }],
        }),
      };

      const contact2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: null as any,
        blockingKeys: [],
        originalEntity: createContactEntity('contact-tmp', {
          emails: [{ value: 'test@example.com', isPrimary: true }],
        }),
      };

      const result = comparisonService.compareEntities(
        contact1,
        contact2,
        'Contact'
      );

      // Should either succeed or return error (not throw)
      expect(result).toBeDefined();
      expect(typeof result.success).toBe('boolean');
    });
  });

  describe('Batch comparison', () => {
    it('should compare multiple pairs', async () => {
      const pairs: Array<[NormalizedEntity, NormalizedEntity]> = [
        [
          {
            id: 'contact-1',
            type: 'Contact',
            normalizedFields: { email: 'john@example.com' },
            blockingKeys: [],
            originalEntity: createContactEntity('contact-1', {
              emails: [{ value: 'john@example.com', isPrimary: true }],
            }),
          },
          {
            id: 'contact-2',
            type: 'Contact',
            normalizedFields: { email: 'john@example.com' },
            blockingKeys: [],
            originalEntity: createContactEntity('contact-2', {
              emails: [{ value: 'john@example.com', isPrimary: true }],
            }),
          },
        ],
        [
          {
            id: 'contact-3',
            type: 'Contact',
            normalizedFields: { email: 'jane@example.com' },
            blockingKeys: [],
            originalEntity: createContactEntity('contact-3', {
              emails: [{ value: 'jane@example.com', isPrimary: true }],
            }),
          },
          {
            id: 'contact-4',
            type: 'Contact',
            normalizedFields: { email: 'jane@example.com' },
            blockingKeys: [],
            originalEntity: createContactEntity('contact-4', {
              emails: [{ value: 'jane@example.com', isPrimary: true }],
            }),
          },
        ],
      ];

      const result = await comparisonService.batchCompare(pairs, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!).toHaveLength(2);
      expect(result.data![0].pair).toBe(pairs[0]);
      expect(result.data![0].score).toBeDefined();
    });

    it('should handle empty pairs array', async () => {
      const result = await comparisonService.batchCompare([], 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!).toHaveLength(0);
    });

    it('should handle large batch efficiently', async () => {
      // Create 100 pairs
      const pairs: Array<[NormalizedEntity, NormalizedEntity]> = Array.from(
        { length: 100 },
        (_, i) => [
          {
            id: `contact-${i}-1`,
            type: 'Contact' as const,
            normalizedFields: { email: `user${i}@example.com` },
            blockingKeys: [],
            originalEntity: createContactEntity(`contact-${i}-1`, {
              emails: [{ value: `user${i}@example.com`, isPrimary: true }],
            }),
          },
          {
            id: `contact-${i}-2`,
            type: 'Contact' as const,
            normalizedFields: { email: `user${i}@example.com` },
            blockingKeys: [],
            originalEntity: createContactEntity(`contact-${i}-2`, {
              emails: [{ value: `user${i}@example.com`, isPrimary: true }],
            }),
          },
        ]
      );

      const start = Date.now();
      const result = await comparisonService.batchCompare(pairs, 'Contact');
      const duration = Date.now() - start;

      expect(result.success).toBe(true);
      expect(result.data!).toHaveLength(100);
      // Should process 100 pairs in < 100ms
      expect(duration).toBeLessThan(100);
    });

    it('should continue processing on individual errors', async () => {
      const pairs: Array<[NormalizedEntity, NormalizedEntity]> = [
        [
          {
            id: 'contact-1',
            type: 'Contact',
            normalizedFields: { email: 'john@example.com' },
            blockingKeys: [],
            originalEntity: createContactEntity('contact-1', {
              emails: [{ value: 'john@example.com', isPrimary: true }],
            }),
          },
          {
            id: 'contact-2',
            type: 'Contact',
            normalizedFields: { email: 'john@example.com' },
            blockingKeys: [],
            originalEntity: createContactEntity('contact-2', {
              emails: [{ value: 'john@example.com', isPrimary: true }],
            }),
          },
        ],
        [
          {
            id: 'contact-3',
            type: 'Contact',
            normalizedFields: null as any, // Potentially problematic
            blockingKeys: [],
            originalEntity: createContactEntity('contact-3', {
              emails: [{ value: 'test@example.com', isPrimary: true }],
            }),
          },
          {
            id: 'contact-4',
            type: 'Contact',
            normalizedFields: null as any,
            blockingKeys: [],
            originalEntity: createContactEntity('contact-4', {
              emails: [{ value: 'test@example.com', isPrimary: true }],
            }),
          },
        ],
      ];

      const result = await comparisonService.batchCompare(pairs, 'Contact');

      // Should succeed overall and process what it can
      expect(result.success).toBe(true);
      expect(result.data!.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Strategy delegation', () => {
    it('should use ContactDeduplicationStrategy for Contact entities', () => {
      const contact1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          phone: '15551234567',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-1', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
        }),
      };

      const contact2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          phone: '15551234567',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-2', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
        }),
      };

      const result = comparisonService.compareEntities(
        contact1,
        contact2,
        'Contact'
      );

      expect(result.success).toBe(true);
      // Should have Contact-specific field scores (email, phone)
      expect(result.data!.fieldScores.email).toBeDefined();
      expect(result.data!.fieldScores.phone).toBeDefined();
    });

    it('should use CompanyDeduplicationStrategy for Company entities', () => {
      const company1: NormalizedEntity = {
        id: 'company-1',
        type: 'Company',
        normalizedFields: {
          domain: 'acme.com',
          name: 'acme',
        },
        blockingKeys: [],
        originalEntity: createCompanyEntity('company-1', {
          domain: 'acme.com',
          name: 'Acme Inc.',
        }),
      };

      const company2: NormalizedEntity = {
        id: 'company-2',
        type: 'Company',
        normalizedFields: {
          domain: 'acme.com',
          name: 'acme',
        },
        blockingKeys: [],
        originalEntity: createCompanyEntity('company-2', {
          domain: 'acme.com',
          name: 'Acme Corp.',
        }),
      };

      const result = comparisonService.compareEntities(
        company1,
        company2,
        'Company'
      );

      expect(result.success).toBe(true);
      // Should have Company-specific field scores (domain, name)
      expect(result.data!.fieldScores.domain).toBeDefined();
      expect(result.data!.fieldScores.name).toBeDefined();
    });
  });

  describe('Edge cases', () => {
    it('should handle identical entities', () => {
      const contact: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-1', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        }),
      };

      const result = comparisonService.compareEntities(
        contact,
        contact,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data!.overall).toBe(1.0); // Perfect match
    });

    it('should handle entities with special characters', () => {
      const contact1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: {
          firstName: 'josé',
          lastName: 'garcía',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-1', {
          first_name: 'José',
          last_name: 'García',
        }),
      };

      const contact2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: {
          firstName: 'josé',
          lastName: 'garcía',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-2', {
          first_name: 'José',
          last_name: 'García',
        }),
      };

      const result = comparisonService.compareEntities(
        contact1,
        contact2,
        'Contact'
      );

      expect(result.success).toBe(true);
      expect(result.data!.overall).toBeGreaterThan(0.9);
    });

    it('should handle normalized entities with originalEntity', () => {
      const originalEntity1: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          emails: [{ value: 'JOHN@EXAMPLE.COM', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: { email: 'john@example.com' },
        blockingKeys: [],
        originalEntity: originalEntity1,
      };

      const contact2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: { email: 'john@example.com' },
        blockingKeys: [],
        originalEntity: originalEntity1, // Same original
      };

      const result = comparisonService.compareEntities(
        contact1,
        contact2,
        'Contact'
      );

      expect(result.success).toBe(true);
    });
  });

  // ==========================================================================
  // Story 52.4 Phase 2 — UnifiedDedupMatcher routing for Contact pairs
  // ==========================================================================
  describe('UnifiedDedupMatcher routing (Story 52.4 Phase 2)', () => {
    function contactPair(): [NormalizedEntity, NormalizedEntity] {
      const contact1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-1', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        }),
      };
      const contact2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-2', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        }),
      };
      return [contact1, contact2];
    }

    function companyPair(): [NormalizedEntity, NormalizedEntity] {
      const company1: NormalizedEntity = {
        id: 'company-1',
        type: 'Company',
        normalizedFields: { name: 'acme', domain: 'acme.com' },
        blockingKeys: [],
        originalEntity: createCompanyEntity('company-1', {
          name: 'Acme Inc.',
          domain: 'acme.com',
        }),
      };
      const company2: NormalizedEntity = {
        id: 'company-2',
        type: 'Company',
        normalizedFields: { name: 'acme', domain: 'acme.com' },
        blockingKeys: [],
        originalEntity: createCompanyEntity('company-2', {
          name: 'Acme Corp.',
          domain: 'acme.com',
        }),
      };
      return [company1, company2];
    }

    it('routes Contact pairs through UnifiedDedupMatcher.scoreNormalized (not the contact strategy)', () => {
      const matcher = new UnifiedDedupMatcher();
      const routed = new ComparisonService(
        contactStrategy,
        companyStrategy,
        matcher
      );

      const matcherSpy = vi.spyOn(matcher, 'scoreNormalized');
      const contactStrategySpy = vi.spyOn(
        contactStrategy,
        'calculateSimilarityFromNormalized'
      );

      const [c1, c2] = contactPair();
      const result = routed.compareEntities(c1, c2, 'Contact');

      expect(result.success).toBe(true);
      // The adapter produced the score; the legacy contact strategy did not.
      expect(matcherSpy).toHaveBeenCalledTimes(1);
      expect(matcherSpy).toHaveBeenCalledWith(c1, c2);
      expect(contactStrategySpy).not.toHaveBeenCalled();
      // Score equals exactly what the adapter returned (identical shape).
      expect(result.data).toEqual(matcherSpy.mock.results[0].value);
    });

    it('leaves Company pairs on the company strategy even when a matcher is injected', () => {
      const matcher = new UnifiedDedupMatcher();
      const routed = new ComparisonService(
        contactStrategy,
        companyStrategy,
        matcher
      );

      const matcherSpy = vi.spyOn(matcher, 'scoreNormalized');
      const companyStrategySpy = vi.spyOn(
        companyStrategy,
        'calculateSimilarityFromNormalized'
      );

      const [co1, co2] = companyPair();
      const result = routed.compareEntities(co1, co2, 'Company');

      expect(result.success).toBe(true);
      expect(companyStrategySpy).toHaveBeenCalledTimes(1);
      expect(matcherSpy).not.toHaveBeenCalled();
    });

    it('falls back to the contact strategy when NO matcher is injected', () => {
      // `comparisonService` (from beforeEach) has no matcher.
      const contactStrategySpy = vi.spyOn(
        contactStrategy,
        'calculateSimilarityFromNormalized'
      );

      const [c1, c2] = contactPair();
      const result = comparisonService.compareEntities(c1, c2, 'Contact');

      expect(result.success).toBe(true);
      expect(contactStrategySpy).toHaveBeenCalledTimes(1);
    });

    it('routes Contact pairs through the matcher in batchCompare too', async () => {
      const matcher = new UnifiedDedupMatcher();
      const routed = new ComparisonService(
        contactStrategy,
        companyStrategy,
        matcher
      );

      const matcherSpy = vi.spyOn(matcher, 'scoreNormalized');
      const contactStrategySpy = vi.spyOn(
        contactStrategy,
        'calculateSimilarityFromNormalized'
      );

      const pairs = [contactPair(), contactPair()];
      const result = await routed.batchCompare(pairs, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!).toHaveLength(2);
      expect(matcherSpy).toHaveBeenCalledTimes(2);
      expect(contactStrategySpy).not.toHaveBeenCalled();
    });
  });

  describe('Redundant normalization regression (audit finding #1)', () => {
    // Both entities already carry `normalizedFields` — as they would coming
    // out of the Preprocessing stage. compareEntities/batchCompare must
    // score from those fields directly and must NOT re-normalize (which
    // would also regenerate hash-based dedupe keys via SHA-256).
    function normalizedContactPair(): [NormalizedEntity, NormalizedEntity] {
      const contact1: NormalizedEntity = {
        id: 'contact-1',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          phone: '15551234567',
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-1', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        }),
      };
      const contact2: NormalizedEntity = {
        id: 'contact-2',
        type: 'Contact',
        normalizedFields: {
          email: 'john@example.com',
          phone: '15551234567',
          firstName: 'john',
          lastName: 'doe',
        },
        blockingKeys: [],
        originalEntity: createContactEntity('contact-2', {
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
          first_name: 'John',
          last_name: 'Doe',
        }),
      };
      return [contact1, contact2];
    }

    it('compareEntities does not regenerate dedupe-key SHA-256 hashes', () => {
      const generateDedupeKeySpy = vi.spyOn(hashUtils, 'generateDedupeKey');
      const generateDedupeKeysSpy = vi.spyOn(hashUtils, 'generateDedupeKeys');
      const generatePrimaryDedupeKeySpy = vi.spyOn(
        hashUtils,
        'generatePrimaryDedupeKey'
      );
      const normalizeEntitySpy = vi.spyOn(
        ContactDeduplicationStrategy.prototype,
        'normalizeEntity'
      );

      try {
        const [contact1, contact2] = normalizedContactPair();

        const result = comparisonService.compareEntities(
          contact1,
          contact2,
          'Contact'
        );

        expect(result.success).toBe(true);
        expect(normalizeEntitySpy).not.toHaveBeenCalled();
        expect(generateDedupeKeySpy).not.toHaveBeenCalled();
        expect(generateDedupeKeysSpy).not.toHaveBeenCalled();
        expect(generatePrimaryDedupeKeySpy).not.toHaveBeenCalled();
      } finally {
        generateDedupeKeySpy.mockRestore();
        generateDedupeKeysSpy.mockRestore();
        generatePrimaryDedupeKeySpy.mockRestore();
        normalizeEntitySpy.mockRestore();
      }
    });

    it('batchCompare does not regenerate dedupe-key SHA-256 hashes across a batch', async () => {
      const generateDedupeKeysSpy = vi.spyOn(hashUtils, 'generateDedupeKeys');
      const generatePrimaryDedupeKeySpy = vi.spyOn(
        hashUtils,
        'generatePrimaryDedupeKey'
      );
      const normalizeEntitySpy = vi.spyOn(
        ContactDeduplicationStrategy.prototype,
        'normalizeEntity'
      );

      try {
        const pairs: Array<[NormalizedEntity, NormalizedEntity]> = Array.from(
          { length: 10 },
          () => normalizedContactPair()
        );

        const result = await comparisonService.batchCompare(pairs, 'Contact');

        expect(result.success).toBe(true);
        expect(result.data!).toHaveLength(10);
        expect(normalizeEntitySpy).not.toHaveBeenCalled();
        expect(generateDedupeKeysSpy).not.toHaveBeenCalled();
        expect(generatePrimaryDedupeKeySpy).not.toHaveBeenCalled();
      } finally {
        generateDedupeKeysSpy.mockRestore();
        generatePrimaryDedupeKeySpy.mockRestore();
        normalizeEntitySpy.mockRestore();
      }
    });
  });
});
