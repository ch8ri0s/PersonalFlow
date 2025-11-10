/**
 * Contact Deduplication Strategy Tests (TDD)
 *
 * Tests for contact-specific deduplication strategy implementation
 * These tests are written BEFORE implementation to follow TDD methodology
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ContactDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import type { Entity } from '../../../../../../src/types/kg';

describe('ContactDeduplicationStrategy - TDD', () => {
  let strategy: ContactDeduplicationStrategy;

  beforeEach(() => {
    strategy = new ContactDeduplicationStrategy();
  });

  describe('Strategy metadata', () => {
    it('should have correct entity type', () => {
      expect(strategy.entityType).toBe('Contact');
    });
  });

  describe('normalizeEntity', () => {
    it('should normalize contact with all fields', () => {
      const contact: Entity = {
        id: 'contact-1',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'JOHN.DOE@EXAMPLE.COM',
          phone: '(555) 123-4567',
          company: 'Acme Inc.',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.id).toBe('contact-1');
      expect(normalized.type).toBe('Contact');
      expect(normalized.normalizedFields.email).toBe('john.doe@example.com');
      expect(normalized.normalizedFields.phone).toBe('5551234567');
      expect(normalized.normalizedFields.firstName).toBe('john');
      expect(normalized.normalizedFields.lastName).toBe('doe');
      expect(normalized.normalizedFields.company).toBe('acme');
    });

    it('should handle missing optional fields', () => {
      const contact: Entity = {
        id: 'contact-2',
        type: 'Contact',
        name: 'Jane',
        properties: {
          first_name: 'Jane',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields.firstName).toBe('jane');
      expect(normalized.normalizedFields.email).toBeUndefined();
      expect(normalized.normalizedFields.phone).toBeUndefined();
    });

    it('should include original entity reference', () => {
      const contact: Entity = {
        id: 'contact-3',
        type: 'Contact',
        name: 'Test',
        properties: {},
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.originalEntity).toBe(contact);
    });

    it('should normalize email to lowercase', () => {
      const contact: Entity = {
        id: 'contact-4',
        type: 'Contact',
        name: 'Test',
        properties: {
          email: 'TEST@EXAMPLE.COM',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields.email).toBe('test@example.com');
    });

    it('should normalize phone to digits only', () => {
      const contact: Entity = {
        id: 'contact-5',
        type: 'Contact',
        name: 'Test',
        properties: {
          phone: '+1 (555) 123-4567',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      // CHANGED (2025-11-10): Now preserves country code by default
      expect(normalized.normalizedFields.phone).toBe('15551234567');
    });

    it('should normalize company name', () => {
      const contact: Entity = {
        id: 'contact-6',
        type: 'Contact',
        name: 'Test',
        properties: {
          company: 'Apple Inc.',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields.company).toBe('apple');
    });
  });

  describe('getBlockingKeys', () => {
    it('should generate email domain blocking key', () => {
      const contact: Entity = {
        id: 'contact-7',
        type: 'Contact',
        name: 'Test',
        properties: {
          email: 'john@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(contact);

      expect(keys).toContain('email_domain:example.com');
    });

    it('should generate phone area code blocking key', () => {
      const contact: Entity = {
        id: 'contact-8',
        type: 'Contact',
        name: 'Test',
        properties: {
          phone: '555-123-4567',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(contact);

      expect(keys).toContain('phone_area:555');
    });

    it('should generate last name initial blocking key', () => {
      const contact: Entity = {
        id: 'contact-9',
        type: 'Contact',
        name: 'Test',
        properties: {
          last_name: 'Doe',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(contact);

      expect(keys).toContain('lastname_initial:d');
    });

    it('should generate multiple blocking keys when all fields present', () => {
      const contact: Entity = {
        id: 'contact-10',
        type: 'Contact',
        name: 'Test',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '555-123-4567',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(contact);

      expect(keys.length).toBeGreaterThanOrEqual(3);
      expect(keys).toContain('email_domain:example.com');
      expect(keys).toContain('phone_area:555');
      expect(keys).toContain('lastname_initial:d');
    });

    it('should handle contact with no blocking-eligible fields', () => {
      const contact: Entity = {
        id: 'contact-11',
        type: 'Contact',
        name: 'Test',
        properties: {
          first_name: 'John',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(contact);

      expect(Array.isArray(keys)).toBe(true);
    });
  });

  describe('getFieldWeights', () => {
    it('should return correct field weights', () => {
      const weights = strategy.getFieldWeights();

      expect(weights.email).toBe(0.35);
      expect(weights.phone).toBe(0.15);
      expect(weights.firstName).toBe(0.2);
      expect(weights.lastName).toBe(0.2);
      expect(weights.company).toBe(0.1);
    });

    it('should have weights that sum to 1.0', () => {
      const weights = strategy.getFieldWeights();
      const sum = Object.values(weights).reduce(
        (total, weight) => total + weight,
        0
      );

      expect(sum).toBeCloseTo(1.0);
    });
  });

  describe('calculateSimilarity', () => {
    it('should detect exact email match', () => {
      const contact1: Entity = {
        id: 'contact-12',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          email: 'john@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-13',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          email: 'john@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      expect(similarity.fieldScores.email).toBe(1.0);
      expect(similarity.overall).toBeGreaterThan(0.3); // Email weight is 35%
    });

    it('should detect exact phone match', () => {
      const contact1: Entity = {
        id: 'contact-14',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          phone: '555-123-4567',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-15',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          phone: '(555) 123-4567', // Different format, same number
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      expect(similarity.fieldScores.phone).toBe(1.0);
    });

    it('should use fuzzy matching for names', () => {
      const contact1: Entity = {
        id: 'contact-16',
        type: 'Contact',
        name: 'Roger Federer',
        properties: {
          first_name: 'Roger',
          last_name: 'Federer',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-17',
        type: 'Contact',
        name: 'Roger Fedrer',
        properties: {
          first_name: 'Roger',
          last_name: 'Fedrer', // Typo
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      expect(similarity.fieldScores.firstName).toBe(1.0); // Exact match
      expect(similarity.fieldScores.lastName).toBeGreaterThan(0.8); // High similarity
      expect(similarity.fieldScores.lastName).toBeLessThan(1.0); // Not exact
    });

    it('should handle missing fields gracefully', () => {
      const contact1: Entity = {
        id: 'contact-18',
        type: 'Contact',
        name: 'John',
        properties: {
          first_name: 'John',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-19',
        type: 'Contact',
        name: 'Jane Doe',
        properties: {
          first_name: 'Jane',
          last_name: 'Doe',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      expect(similarity.overall).toBeGreaterThanOrEqual(0);
      expect(similarity.overall).toBeLessThanOrEqual(1);
    });

    it('should calculate weighted overall score', () => {
      const contact1: Entity = {
        id: 'contact-20',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '555-123-4567',
          company: 'Acme Inc.',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-21',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          phone: '555-123-4567',
          company: 'Acme Corp',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);
      const weights = strategy.getFieldWeights();

      // Overall should be weighted average
      const expectedOverall =
        weights.email * 1.0 + // Exact email
        weights.phone * 1.0 + // Exact phone
        weights.firstName * 1.0 + // Exact first name
        weights.lastName * 1.0 + // Exact last name
        weights.company * similarity.fieldScores.company; // Fuzzy company

      expect(similarity.overall).toBeCloseTo(expectedOverall, 2);
    });

    it('should return 0 similarity for completely different contacts', () => {
      const contact1: Entity = {
        id: 'contact-22',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-23',
        type: 'Contact',
        name: 'Jane Smith',
        properties: {
          first_name: 'Jane',
          last_name: 'Smith',
          email: 'jane@different.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      expect(similarity.overall).toBeLessThan(0.5);
    });

    it('should be case-insensitive for email comparison', () => {
      const contact1: Entity = {
        id: 'contact-24',
        type: 'Contact',
        name: 'Test',
        properties: {
          email: 'TEST@EXAMPLE.COM',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-25',
        type: 'Contact',
        name: 'Test',
        properties: {
          email: 'test@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      expect(similarity.fieldScores.email).toBe(1.0);
    });

    it('should normalize phone before comparison', () => {
      const contact1: Entity = {
        id: 'contact-26',
        type: 'Contact',
        name: 'Test',
        properties: {
          phone: '+1 (555) 123-4567',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-27',
        type: 'Contact',
        name: 'Test',
        properties: {
          // CHANGED (2025-11-10): Must include country code to match
          phone: '+1-555-123-4567',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      // Both normalize to '15551234567'
      expect(similarity.fieldScores.phone).toBe(1.0);
    });

    it('should include field scores in result', () => {
      const contact1: Entity = {
        id: 'contact-28',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-29',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      expect(similarity.fieldScores).toHaveProperty('email');
      expect(similarity.fieldScores).toHaveProperty('firstName');
      expect(similarity.fieldScores).toHaveProperty('lastName');
    });
  });

  describe('Edge cases', () => {
    it('should handle null properties gracefully', () => {
      const contact: Entity = {
        id: 'contact-30',
        type: 'Contact',
        name: 'Test',
        properties: null as any,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields).toBeDefined();
      expect(Object.keys(normalized.normalizedFields).length).toBe(0);
    });

    it('should handle undefined properties gracefully', () => {
      const contact: Entity = {
        id: 'contact-31',
        type: 'Contact',
        name: 'Test',
        properties: undefined as any,
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields).toBeDefined();
    });

    it('should handle empty string fields', () => {
      const contact: Entity = {
        id: 'contact-32',
        type: 'Contact',
        name: 'Test',
        properties: {
          first_name: '',
          last_name: '',
          email: '',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields.firstName).toBe('');
      expect(normalized.normalizedFields.email).toBe('');
    });
  });
});
