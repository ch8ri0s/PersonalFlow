/**
 * Contact Deduplication Strategy Tests (TDD)
 *
 * Tests for contact-specific deduplication strategy implementation
 * These tests are written BEFORE implementation to follow TDD methodology
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { ContactDeduplicationStrategy } from '../../../../../../src/services/kg/workflows/deduplication/ContactDeduplicationStrategy';
import type { Entity } from '../../../../../../src/types/kg';
import { calculateFullNameSimilarity } from '../../../../../../src/services/kg/workflows/deduplication/scoring/contactNameSimilarity';
import { phoneticSimilarity } from '../../../../../../src/services/kg/workflows/deduplication/scoring/phoneticMatching';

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
          emails: [
            { value: 'JOHN.DOE@EXAMPLE.COM', isPrimary: true, type: 'work' },
          ],
          phones: [
            { value: '(555) 123-4567', isPrimary: true, type: 'mobile' },
          ],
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
          emails: [{ value: 'TEST@EXAMPLE.COM', isPrimary: true }],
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
          phones: [{ value: '+1 (555) 123-4567', isPrimary: true }],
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
          emails: [{ value: 'john@example.com', isPrimary: true }],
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
          phones: [{ value: '555-123-4567', isPrimary: true }],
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
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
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
          emails: [{ value: 'john@example.com', isPrimary: true }],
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
          emails: [{ value: 'john@example.com', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      expect(similarity.fieldScores.email).toBe(1.0);
      expect(similarity.overall).toBeGreaterThan(0.3); // Email weight is 35%
    });

    // Regression guard for the "Bob/Robert Smith share
    // bob.smith@acme.com" bug caught by E2E seedDuplicates. Without
    // the email-exact-match boost, two contacts with identical email
    // but a first-name mismatch (Bob vs Robert) scored ~0.79 — below
    // the 0.85 default threshold — so the duplicate-detection
    // pipeline never clustered them. See
    // tests/e2e/duplicates/duplicate-detection.spec.ts and the
    // "Apply email-exact-match bonus" block in
    // ContactDeduplicationStrategy.calculateSimilarity.
    it('should cluster identical-email contacts with nickname/full-name first-name mismatch', () => {
      const bob: Entity = {
        id: 'contact-bob',
        type: 'Contact',
        name: 'Bob Smith',
        properties: {
          first_name: 'Bob',
          last_name: 'Smith',
          email: 'bob.smith@acme.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const robert: Entity = {
        id: 'contact-robert',
        type: 'Contact',
        name: 'Robert Smith',
        properties: {
          first_name: 'Robert',
          last_name: 'Smith',
          email: 'bob.smith@acme.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(bob, robert);

      expect(similarity.fieldScores.email).toBe(1.0);
      expect(similarity.fieldScores.lastName).toBe(1.0);
      // With the email-exact-match boost (email match + last-name
      // corroboration), overall must clear the default 0.85 threshold.
      expect(similarity.overall).toBeGreaterThanOrEqual(0.85);
    });

    // Inverse guard: email match alone, with NO corroborating name
    // signal, must NOT trigger the boost. This protects against
    // over-clustering unrelated people who happen to share a generic
    // inbox ("info@acme.com", "support@...", etc.).
    it('should NOT cluster identical-email contacts with completely different last names', () => {
      const alice: Entity = {
        id: 'contact-alice-support',
        type: 'Contact',
        name: 'Alice Zhang',
        properties: {
          first_name: 'Alice',
          last_name: 'Zhang',
          email: 'support@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const bob: Entity = {
        id: 'contact-bob-support',
        type: 'Contact',
        name: 'Bob Kowalski',
        properties: {
          first_name: 'Bob',
          last_name: 'Kowalski',
          email: 'support@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(alice, bob);

      expect(similarity.fieldScores.email).toBe(1.0);
      // Overall should stay below threshold despite email match,
      // because lastName similarity is low AND fullName similarity
      // is low (neither corroborating clause holds).
      expect(similarity.overall).toBeLessThan(0.85);
    });

    // Regression guard for the "Olivier Schaer × 2" production bug:
    // a user imported 2325 Apple contacts, two of which had the exact
    // same first+last name but different emails (personal vs. work).
    // Find Duplicates returned 0 candidates because the 0.35-weight
    // email field scored 0.0 (different) and dragged the weighted
    // average below 0.85 even with perfect first+last name match.
    // See ContactDeduplicationStrategy.calculateSimilarity, the
    // "Same-full-name + different-emails bonus" block.
    it('should cluster identical-name contacts with different emails (personal+work case)', () => {
      const olivier1: Entity = {
        id: 'contact-olivier-personal',
        type: 'Contact',
        name: 'Olivier Schaer',
        properties: {
          first_name: 'Olivier',
          last_name: 'Schaer',
          email: 'olivier@personalflow.ai',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const olivier2: Entity = {
        id: 'contact-olivier-work',
        type: 'Contact',
        name: 'Olivier Schaer',
        properties: {
          first_name: 'Olivier',
          last_name: 'Schaer',
          email: 'olivier@schaer.id',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(olivier1, olivier2);

      expect(similarity.fieldScores.email).toBe(0); // Emails differ
      expect(similarity.fieldScores.firstName).toBe(1);
      expect(similarity.fieldScores.lastName).toBe(1);
      // The new bonus surfaces this pair just above threshold (0.87)
      // for manual review. Without it, overall ~ 0.68 → silently dropped.
      expect(similarity.overall).toBeGreaterThanOrEqual(0.85);
    });

    // Inverse guard: when emails match perfectly the existing
    // email-exact bonus (0.95) still wins. The new same-full-name
    // bonus must not regress that high-confidence path.
    it('should keep email-exact-match high-confidence score when both bonuses could apply', () => {
      const a: Entity = {
        id: 'contact-a',
        type: 'Contact',
        name: 'Olivier Schaer',
        properties: {
          first_name: 'Olivier',
          last_name: 'Schaer',
          email: 'olivier@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const b: Entity = {
        id: 'contact-b',
        type: 'Contact',
        name: 'Olivier Schaer',
        properties: {
          first_name: 'Olivier',
          last_name: 'Schaer',
          email: 'olivier@example.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(a, b);
      expect(similarity.fieldScores.email).toBe(1);
      // Email-exact bonus boosts to ~0.95; new bonus only sets 0.87.
      // Since we use Math.max, 0.95 must survive.
      expect(similarity.overall).toBeGreaterThanOrEqual(0.95);
    });

    // Inverse guard: fuzzy (not exact) full-name match + different
    // emails must NOT trigger the new bonus. Only fullNameScore === 1.0
    // qualifies — "Olivier Schaer" vs "Oliver Schaer" stays on the
    // standard scoring path.
    it('should NOT cluster fuzzy-name (typo) contacts with different emails', () => {
      const olivier: Entity = {
        id: 'contact-olivier-typo-1',
        type: 'Contact',
        name: 'Olivier Schaer',
        properties: {
          first_name: 'Olivier',
          last_name: 'Schaer',
          email: 'olivier@a.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const oliver: Entity = {
        id: 'contact-olivier-typo-2',
        type: 'Contact',
        name: 'Oliver Schaer',
        properties: {
          first_name: 'Oliver', // missing 'i' — fuzzy, not exact
          last_name: 'Schaer',
          email: 'oliver@b.com',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(olivier, oliver);
      expect(similarity.fieldScores.email).toBe(0);
      // fuzzy first_name match (Olivier vs Oliver) means fullNameScore
      // is high but not 1.0; new bonus does not apply, score stays
      // below threshold.
      expect(similarity.overall).toBeLessThan(0.85);
    });

    it('should detect exact phone match', () => {
      const contact1: Entity = {
        id: 'contact-14',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          phones: [{ value: '555-123-4567', isPrimary: true }],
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
          phones: [{ value: '(555) 123-4567', isPrimary: true }], // Different format, same number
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
      // Federer vs Fedrer: 1 char deletion in 7 chars = ~0.79 similarity
      expect(similarity.fieldScores.lastName).toBeGreaterThan(0.75); // Good similarity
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
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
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
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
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
          emails: [{ value: 'john@example.com', isPrimary: true }],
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
          emails: [{ value: 'jane@different.com', isPrimary: true }],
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
          emails: [{ value: 'TEST@EXAMPLE.COM', isPrimary: true }],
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
          emails: [{ value: 'test@example.com', isPrimary: true }],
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
          phones: [{ value: '+1 (555) 123-4567', isPrimary: true }],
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
          phones: [{ value: '+1-555-123-4567', isPrimary: true }],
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
          emails: [{ value: 'john@example.com', isPrimary: true }],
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
          emails: [{ value: 'john@example.com', isPrimary: true }],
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

  describe('Database schema compatibility', () => {
    it('should extract email from database schema format (address field)', () => {
      const contact: Entity = {
        id: 'contact-db-1',
        type: 'Contact',
        name: 'Test User',
        properties: {
          first_name: 'Test',
          last_name: 'User',
          // Database schema uses 'address' not 'value'
          emails: [
            { address: 'test@example.com', is_primary: true, type: 'work' },
          ],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields.email).toBe('test@example.com');
    });

    it('should extract phone from database schema format (number field)', () => {
      const contact: Entity = {
        id: 'contact-db-2',
        type: 'Contact',
        name: 'Test User',
        properties: {
          first_name: 'Test',
          last_name: 'User',
          // Database schema uses 'number' not 'value'
          phones: [
            { number: '+33142505060', is_primary: true, type: 'mobile' },
          ],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields.phone).toBe('33142505060');
    });

    it('should handle is_primary (snake_case) for email selection', () => {
      const contact: Entity = {
        id: 'contact-db-3',
        type: 'Contact',
        name: 'Test User',
        properties: {
          emails: [
            {
              address: 'secondary@example.com',
              is_primary: false,
              type: 'personal',
            },
            { address: 'primary@example.com', is_primary: true, type: 'work' },
          ],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields.email).toBe('primary@example.com');
    });

    it('should handle is_primary (snake_case) for phone selection', () => {
      const contact: Entity = {
        id: 'contact-db-4',
        type: 'Contact',
        name: 'Test User',
        properties: {
          phones: [
            { number: '+1234567890', is_primary: false, type: 'home' },
            { number: '+0987654321', is_primary: true, type: 'mobile' },
          ],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      expect(normalized.normalizedFields.phone).toBe('0987654321');
    });

    it('should generate email blocking keys from database schema', () => {
      const contact: Entity = {
        id: 'contact-db-5',
        type: 'Contact',
        name: 'Test User',
        properties: {
          emails: [
            { address: 'user@company.com', is_primary: true, type: 'work' },
          ],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(contact);

      expect(keys).toContain('email_domain:company.com');
    });

    it('should generate phone blocking keys from database schema', () => {
      const contact: Entity = {
        id: 'contact-db-6',
        type: 'Contact',
        name: 'Test User',
        properties: {
          phones: [
            { number: '+1-416-555-1234', is_primary: true, type: 'mobile' },
          ],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const keys = strategy.getBlockingKeys(contact);

      expect(keys).toContain('phone_area:416');
    });

    it('should calculate similarity between contacts with database schema format', () => {
      const contact1: Entity = {
        id: 'contact-db-7',
        type: 'Contact',
        name: 'Roger Federer',
        properties: {
          first_name: 'Roger',
          last_name: 'Federer',
          emails: [
            { address: 'roger@rolex.com', is_primary: true, type: 'work' },
          ],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-db-8',
        type: 'Contact',
        name: 'Roger Fedrer',
        properties: {
          first_name: 'Roger',
          last_name: 'Fedrer', // Typo - should be detected as similar
          emails: [
            { address: 'roger@rolex.com', is_primary: true, type: 'work' },
          ],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      // Email match (35%) + first name match (20%) + partial last name match
      // Federer vs Fedrer has 1 character difference in 7 chars, so ~0.79 similarity
      expect(similarity.overall).toBeGreaterThan(0.7);
      expect(similarity.fieldScores.email).toBe(1.0);
      expect(similarity.fieldScores.firstName).toBe(1.0);
      expect(similarity.fieldScores.lastName).toBeGreaterThan(0.75);
    });

    it('should detect duplicates with mixed schema formats', () => {
      // Legacy format (value, isPrimary)
      const legacyContact: Entity = {
        id: 'contact-legacy',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [{ value: 'john@example.com', isPrimary: true }],
          phones: [{ value: '555-123-4567', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // Database format (address/number, is_primary)
      const dbContact: Entity = {
        id: 'contact-db',
        type: 'Contact',
        name: 'John Doe',
        properties: {
          first_name: 'John',
          last_name: 'Doe',
          emails: [
            { address: 'john@example.com', is_primary: true, type: 'work' },
          ],
          phones: [
            { number: '555-123-4567', is_primary: true, type: 'mobile' },
          ],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(legacyContact, dbContact);

      // All fields should match
      expect(similarity.overall).toBeCloseTo(1.0, 1);
      expect(similarity.fieldScores.email).toBe(1.0);
      expect(similarity.fieldScores.phone).toBe(1.0);
      expect(similarity.fieldScores.firstName).toBe(1.0);
      expect(similarity.fieldScores.lastName).toBe(1.0);
    });
  });

  describe('NameNormalizer integration', () => {
    it('should strip accents from first name during normalization', () => {
      const contact: Entity = {
        id: 'contact-name-1',
        type: 'Contact',
        name: 'José García',
        properties: {
          first_name: 'José',
          last_name: 'García',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      // NameNormalizer should strip accents via NFD decomposition
      expect(normalized.normalizedFields.firstName).toBe('jose');
      expect(normalized.normalizedFields.lastName).toBe('garcia');
    });

    it('should strip titles from names during normalization', () => {
      const contact: Entity = {
        id: 'contact-name-2',
        type: 'Contact',
        name: 'Dr. Smith',
        properties: {
          first_name: 'Dr. John',
          last_name: 'Smith Jr.',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      // NameNormalizer should strip Dr. prefix and Jr. suffix
      expect(normalized.normalizedFields.firstName).toBe('john');
      expect(normalized.normalizedFields.lastName).toBe('smith');
    });

    it('should match accented and non-accented names as duplicates', () => {
      const contact1: Entity = {
        id: 'contact-name-3',
        type: 'Contact',
        name: 'José García',
        properties: {
          first_name: 'José',
          last_name: 'García',
          emails: [{ value: 'jose@example.com', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-name-4',
        type: 'Contact',
        name: 'Jose Garcia',
        properties: {
          first_name: 'Jose',
          last_name: 'Garcia',
          emails: [{ value: 'jose@example.com', isPrimary: true }],
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      // After normalization, both should be 'jose' and 'garcia'
      expect(similarity.fieldScores.firstName).toBe(1.0);
      expect(similarity.fieldScores.lastName).toBe(1.0);
    });

    it('should match titled and untitled names as duplicates', () => {
      const contact1: Entity = {
        id: 'contact-name-5',
        type: 'Contact',
        name: 'Prof. Dr. Hans Müller',
        properties: {
          first_name: 'Prof. Dr. Hans',
          last_name: 'Müller',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const contact2: Entity = {
        id: 'contact-name-6',
        type: 'Contact',
        name: 'Hans Mueller',
        properties: {
          first_name: 'Hans',
          last_name: 'Mueller',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const similarity = strategy.calculateSimilarity(contact1, contact2);

      // After normalization: 'hans' vs 'hans' = exact match
      expect(similarity.fieldScores.firstName).toBe(1.0);
      // 'muller' vs 'mueller' — close but not identical (6 vs 7 chars)
      // Jaro-Winkler gives ~0.96 for this pair which exceeds 0.75
      expect(similarity.fieldScores.lastName).toBeGreaterThan(0.75);
    });

    it('should handle Nordic characters in names', () => {
      const contact: Entity = {
        id: 'contact-name-7',
        type: 'Contact',
        name: 'Björk Guðmundsdóttir',
        properties: {
          first_name: 'Björk',
          last_name: 'Guðmundsdóttir',
        },
        is_current: 1,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      const normalized = strategy.normalizeEntity(contact);

      // NameNormalizer NFD should strip accents
      expect(normalized.normalizedFields.firstName).toBe('bjork');
      expect(normalized.normalizedFields.lastName).toBe('gudmundsdottir');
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
          emails: [{ value: '', isPrimary: true }],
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

/**
 * Relocated from ContactDeduplicationStrategy.regression.test.ts.
 * That file was a 14th ADR-009 facade-piercing test outside the shrinking
 * allowlist; this file is already on it, so the assertions live here
 * instead of growing the allowlist. No assertion changed.
 */
describe('ContactDeduplicationStrategy regression coverage', () => {
  it('retains secondary email and phone values as dedupe keys', () => {
    const strategy = new ContactDeduplicationStrategy();
    const contact: Entity = {
      id: 'contact-multiple-methods',
      type: 'Contact',
      properties: {
        emails: [
          {
            address: 'primary@example.com',
            is_primary: true,
            type: 'work',
          },
          { value: 'PRIMARY@example.com', type: 'other' },
          { value: 'secondary@example.net', type: 'personal' },
        ],
        phones: [
          { number: '+1 202 555 0100', is_primary: true, type: 'work' },
          { value: '+1-202-555-0100', type: 'other' },
          { value: '+41 44 668 18 00', type: 'personal' },
        ],
      },
    };

    const normalized = strategy.normalizeEntity(contact);

    expect(normalized.dedupeKeys.email_keys).toHaveLength(2);
    expect(new Set(normalized.dedupeKeys.email_keys).size).toBe(2);
    expect(normalized.dedupeKeys.phone_keys).toHaveLength(2);
    expect(new Set(normalized.dedupeKeys.phone_keys).size).toBe(2);
  });

  it('uses aligned Double Metaphone primary and alternate matches', () => {
    expect(phoneticSimilarity('Smith', 'Smyth')).toBe(1);
    expect(phoneticSimilarity('Schmidt', 'Smith')).toBe(0.8);
    expect(phoneticSimilarity('Smith', 'Schmidt')).toBe(0.8);
  });

  it('recognizes a source that reverses first and last names', () => {
    expect(
      calculateFullNameSimilarity('Ada', 'Lovelace', 'Lovelace', 'Ada')
    ).toBe(1);
  });
});
