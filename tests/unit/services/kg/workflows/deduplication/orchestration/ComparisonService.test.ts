/**
 * ComparisonService Tests (TDD - Phase 2.3)
 *
 * Tests written BEFORE implementation to follow strict TDD methodology.
 * ComparisonService handles entity similarity calculation using strategies.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ComparisonService } from '../../../../../../../src/services/kg/workflows/deduplication/orchestration/ComparisonService';
import { ContactDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import { CompanyDeduplicationStrategy } from '../../../../../../../src/services/kg/workflows/deduplication/CompanyDeduplicationStrategy';
import type { NormalizedEntity } from '../../../../../../../src/services/kg/workflows/deduplication/interfaces';
import type { Entity } from '../../../../../../../src/types/kg';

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
    it('should compare multiple pairs', () => {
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

      const result = comparisonService.batchCompare(pairs, 'Contact');

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.length).toBe(2);
      expect(result.data![0].pair).toBe(pairs[0]);
      expect(result.data![0].score).toBeDefined();
    });

    it('should handle empty pairs array', () => {
      const result = comparisonService.batchCompare([], 'Contact');

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(0);
    });

    it('should handle large batch efficiently', () => {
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
      const result = comparisonService.batchCompare(pairs, 'Contact');
      const duration = Date.now() - start;

      expect(result.success).toBe(true);
      expect(result.data!.length).toBe(100);
      // Should process 100 pairs in < 100ms
      expect(duration).toBeLessThan(100);
    });

    it('should continue processing on individual errors', () => {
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

      const result = comparisonService.batchCompare(pairs, 'Contact');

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
});
