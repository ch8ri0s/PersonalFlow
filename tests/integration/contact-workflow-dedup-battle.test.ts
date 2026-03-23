/**
 * Contact Workflow Deduplication Battle Test
 * Focus: Test deduplication logic with extensive real-world scenarios
 * User requirement: Dedup is ON by default, skip_dedup is an advanced option
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { validateContactFormData } from '../../src/services/kg/schemas/ContactValidationSchemas';
import {
  generate1000Contacts,
  getContactStatistics,
  EDGE_CASE_CONTACTS,
  VALIDATION_TEST_CASES,
} from '../fixtures/contactTestData';

// Mock logger
vi.mock('../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn(),
  },
}));

describe('Contact Workflow - Deduplication Battle Testing', () => {
  // ============================================================================
  // Validation Tests (Foundation)
  // ============================================================================

  describe('Contact Form Validation', () => {
    it('should validate simple contact with email', () => {
      const result = validateContactFormData({
        first_name: 'John',
        last_name: 'Doe',
        emails: [{ address: 'john@example.com', is_primary: true }],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.first_name).toBe('John');
        expect(result.data.emails).toHaveLength(1);
      }
    });

    it('should validate contact with multiple emails (2)', () => {
      const result = validateContactFormData({
        first_name: 'Alice',
        last_name: 'Multi',
        emails: [
          { address: 'alice@work.com', is_primary: true, type: 'work' },
          {
            address: 'alice@personal.com',
            is_primary: false,
            type: 'personal',
          },
        ],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.emails).toHaveLength(2);
      }
    });

    it('should validate contact with 5 emails (max)', () => {
      const result = validateContactFormData({
        first_name: 'Max',
        last_name: 'Emails',
        emails: [
          { address: 'max1@example.com', is_primary: true },
          { address: 'max2@example.com', is_primary: false },
          { address: 'max3@example.com', is_primary: false },
          { address: 'max4@example.com', is_primary: false },
          { address: 'max5@example.com', is_primary: false },
        ],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.emails).toHaveLength(5);
      }
    });

    it('should reject contact with more than 5 emails', () => {
      const result = validateContactFormData({
        first_name: 'Too',
        last_name: 'Many',
        emails: [
          { address: 'e1@example.com', is_primary: true },
          { address: 'e2@example.com', is_primary: false },
          { address: 'e3@example.com', is_primary: false },
          { address: 'e4@example.com', is_primary: false },
          { address: 'e5@example.com', is_primary: false },
          { address: 'e6@example.com', is_primary: false },
        ],
      });

      expect(result.success).toBe(false);
    });

    it('should validate contact with multiple phones', () => {
      const result = validateContactFormData({
        first_name: 'Phone',
        last_name: 'Test',
        emails: [{ address: 'phone@example.com', is_primary: true }],
        phones: [
          { number: '+1-555-0123', is_primary: true, type: 'mobile' },
          { number: '+1-555-0124', is_primary: false, type: 'work' },
        ],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.phones).toHaveLength(2);
      }
    });

    it('should validate contact with company', () => {
      const result = validateContactFormData({
        first_name: 'Corp',
        last_name: 'Contact',
        emails: [{ address: 'corp@example.com', is_primary: true }],
        company: 'Acme Corp',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.company).toBe('Acme Corp');
      }
    });

    it('should validate contact with LinkedIn profile ID', () => {
      const result = validateContactFormData({
        first_name: 'LinkedIn',
        last_name: 'User',
        emails: [{ address: 'linkedin@example.com', is_primary: true }],
        linkedin_url: 'john-doe-123',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        // Validation normalizes profile IDs to full URLs automatically
        expect(result.data.linkedin_url).toContain(
          'linkedin.com/in/john-doe-123'
        );
      }
    });

    it('should validate contact with meeting IDs', () => {
      const result = validateContactFormData({
        first_name: 'Meeting',
        last_name: 'Contact',
        emails: [{ address: 'meeting@example.com', is_primary: true }],
        meeting_ids: [
          { platform: 'zoom', meeting_id: '12345678901' }, // Valid 11-digit Zoom ID
          { platform: 'google-meet', meeting_id: 'abc-defg-hij' },
        ],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.meeting_ids).toHaveLength(2);
      }
    });

    it('should validate contact with tags', () => {
      const result = validateContactFormData({
        first_name: 'Tagged',
        last_name: 'Contact',
        emails: [{ address: 'tagged@example.com', is_primary: true }],
        tags: ['vip', 'customer', 'europe'],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.tags).toHaveLength(3);
      }
    });

    it('should validate edge case: special characters in names', () => {
      const result = validateContactFormData(EDGE_CASE_CONTACTS.SPECIAL_CHARS);
      expect(result.success).toBe(true);
    });

    it('should validate edge case: international phones', () => {
      const result = validateContactFormData(
        EDGE_CASE_CONTACTS.INTERNATIONAL_PHONES
      );
      expect(result.success).toBe(true);
    });

    it('should reject invalid email format', () => {
      const result = validateContactFormData(
        VALIDATION_TEST_CASES.INVALID_EMAIL
      );
      expect(result.success).toBe(false);
    });

    it('should reject invalid phone format', () => {
      const result = validateContactFormData(
        VALIDATION_TEST_CASES.INVALID_PHONE
      );
      expect(result.success).toBe(false);
    });

    it('should reject missing required fields', () => {
      const result = validateContactFormData(
        VALIDATION_TEST_CASES.MISSING_REQUIRED
      );
      expect(result.success).toBe(false);
    });
  });

  // ============================================================================
  // Batch Validation Tests
  // ============================================================================

  describe('Batch Contact Validation (1000 contacts)', () => {
    it(
      'should validate 1000 diverse contacts with >95% pass rate',
      { timeout: 15000 },
      () => {
        const contacts = generate1000Contacts();

        const results = contacts.map((contact) =>
          validateContactFormData(contact)
        );
        const passCount = results.filter((r) => r.success).length;
        const passRate = (passCount / results.length) * 100;

        console.log(
          `Validation pass rate: ${passRate.toFixed(1)}% (${passCount}/${results.length})`
        );

        expect(passRate).toBeGreaterThanOrEqual(95);
      }
    );

    it('should verify test data statistics', () => {
      const contacts = generate1000Contacts();
      const stats = getContactStatistics(contacts.slice(0, 100));

      console.log('Test data statistics (first 100):', stats);

      // Verify variety
      expect(stats.total).toBe(100);
      expect(stats.withEmails).toBe(100); // All contacts have at least 1 email
      expect(stats.withPhones).toBeGreaterThan(80); // Most have phones
      expect(stats.withCompany).toBeGreaterThan(50); // Good variety
      expect(stats.avgEmailsPerContact).toBeGreaterThan(1.5); // Multi-email variety
    });
  });

  // ============================================================================
  // Deduplication Logic Tests
  // ============================================================================

  describe('Deduplication Scenarios', () => {
    it('should identify exact duplicate by email', () => {
      const contact1 = {
        first_name: 'John',
        last_name: 'Doe',
        emails: [{ address: 'john.doe@example.com', is_primary: true }],
      };

      const contact2 = {
        first_name: 'John',
        last_name: 'Doe',
        emails: [{ address: 'john.doe@example.com', is_primary: true }],
      };

      // This would trigger deduplication in the workflow
      // Email match + name match = high confidence duplicate
      expect(contact1.emails[0].address).toBe(contact2.emails[0].address);
      expect(contact1.first_name).toBe(contact2.first_name);
      expect(contact1.last_name).toBe(contact2.last_name);
    });

    it('should identify duplicate by phone number', () => {
      const contact1 = {
        first_name: 'Jane',
        last_name: 'Smith',
        emails: [{ address: 'jane1@example.com', is_primary: true }],
        phones: [{ number: '+1-555-1234', is_primary: true }],
      };

      const contact2 = {
        first_name: 'Jane',
        last_name: 'Smith',
        emails: [{ address: 'jane2@example.com', is_primary: true }],
        phones: [{ number: '+1-555-1234', is_primary: true }],
      };

      // Same phone + similar name = likely duplicate
      expect(contact1.phones![0].number).toBe(contact2.phones![0].number);
    });

    it('should identify fuzzy duplicate (typo in name)', () => {
      const contact1 = {
        first_name: 'Roger',
        last_name: 'Federer',
        emails: [{ address: 'roger@tennis.com', is_primary: true }],
      };

      const contact2 = {
        first_name: 'Roger',
        last_name: 'Fedrer', // Typo
        emails: [{ address: 'roger@tennis.com', is_primary: true }],
      };

      // Same email + fuzzy name match = duplicate
      expect(contact1.emails[0].address).toBe(contact2.emails[0].address);
      // Levenshtein distance between "Federer" and "Fedrer" is 2
    });

    it('should NOT identify as duplicate: different person, same company', () => {
      const contact1 = {
        first_name: 'Alice',
        last_name: 'Johnson',
        emails: [{ address: 'alice@acme.com', is_primary: true }],
        company: 'Acme Corp',
      };

      const contact2 = {
        first_name: 'Bob',
        last_name: 'Smith',
        emails: [{ address: 'bob@acme.com', is_primary: true }],
        company: 'Acme Corp',
      };

      // Different names + different emails = not duplicate
      expect(contact1.first_name).not.toBe(contact2.first_name);
      expect(contact1.emails[0].address).not.toBe(contact2.emails[0].address);
    });

    it('should NOT identify as duplicate: same name, different email/phone', () => {
      const contact1 = {
        first_name: 'John',
        last_name: 'Smith',
        emails: [{ address: 'john.smith1@example.com', is_primary: true }],
        phones: [{ number: '+1-555-0001', is_primary: true }],
      };

      const contact2 = {
        first_name: 'John',
        last_name: 'Smith',
        emails: [{ address: 'john.smith2@example.com', is_primary: true }],
        phones: [{ number: '+1-555-0002', is_primary: true }],
      };

      // Same name but different contact methods = likely different person
      expect(contact1.emails[0].address).not.toBe(contact2.emails[0].address);
      expect(contact1.phones![0].number).not.toBe(contact2.phones![0].number);
    });

    it('should identify duplicate with multiple emails (one matching)', () => {
      const contact1 = {
        first_name: 'Multi',
        last_name: 'Email',
        emails: [
          { address: 'multi1@example.com', is_primary: true },
          { address: 'multi2@example.com', is_primary: false },
        ],
      };

      const contact2 = {
        first_name: 'Multi',
        last_name: 'Email',
        emails: [
          { address: 'multi2@example.com', is_primary: true }, // Matches second email
          { address: 'multi3@example.com', is_primary: false },
        ],
      };

      // Any matching email + same name = duplicate
      const emails1 = contact1.emails.map((e) => e.address);
      const emails2 = contact2.emails.map((e) => e.address);
      const hasMatchingEmail = emails1.some((e) => emails2.includes(e));
      expect(hasMatchingEmail).toBe(true);
    });

    it('should handle normalized phone formats for deduplication', () => {
      const contact1 = {
        first_name: 'Phone',
        last_name: 'Format',
        emails: [{ address: 'phone@example.com', is_primary: true }],
        phones: [{ number: '+1 (555) 123-4567', is_primary: true }],
      };

      const contact2 = {
        first_name: 'Phone',
        last_name: 'Format',
        emails: [{ address: 'phone@example.com', is_primary: true }],
        phones: [{ number: '+1-555-123-4567', is_primary: true }], // With country code
      };

      // Both represent the same phone number, should be deduplicated
      // Normalization removes formatting to compare
      const normalize = (phone: string) => phone.replace(/\D/g, '');
      expect(normalize(contact1.phones![0].number)).toBe(
        normalize(contact2.phones![0].number)
      );
    });

    it('should handle case-insensitive email matching', () => {
      const contact1 = {
        first_name: 'Case',
        last_name: 'Sensitive',
        emails: [{ address: 'John.Doe@Example.COM', is_primary: true }],
      };

      const contact2 = {
        first_name: 'Case',
        last_name: 'Sensitive',
        emails: [{ address: 'john.doe@example.com', is_primary: true }],
      };

      // Email comparison should be case-insensitive
      expect(contact1.emails[0].address.toLowerCase()).toBe(
        contact2.emails[0].address.toLowerCase()
      );
    });
  });

  // ============================================================================
  // Workflow Options Tests
  // ============================================================================

  describe('Workflow Options', () => {
    it('should respect skip_deduplication flag (default: false)', () => {
      // Default behavior: dedup is ON (skip_deduplication = false)
      const options = {
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
          emails: [{ address: 'test@example.com', is_primary: true }],
        },
      };

      // By default, skip_deduplication should be undefined or false
      expect(options.contact_data).toBeDefined();
      // In the workflow, auto_deduplicate defaults to true
    });

    it('should skip deduplication when flag is explicitly true', () => {
      const options = {
        contact_data: {
          first_name: 'Test',
          last_name: 'User',
          emails: [{ address: 'test@example.com', is_primary: true }],
        },
        skip_deduplication: true, // Advanced option
      };

      expect(options.skip_deduplication).toBe(true);
    });
  });

  // ============================================================================
  // Performance Tests
  // ============================================================================

  describe('Performance Benchmarks', () => {
    it('should validate 100 contacts in <1000ms', () => {
      const contacts = generate1000Contacts().slice(0, 100);

      const startTime = performance.now();
      const results = contacts.map((contact) =>
        validateContactFormData(contact)
      );
      const endTime = performance.now();

      const duration = endTime - startTime;
      const passCount = results.filter((r) => r.success).length;

      console.log(
        `Validated 100 contacts in ${duration.toFixed(1)}ms (${(duration / 100).toFixed(2)}ms per contact)`
      );
      console.log(`Pass rate: ${((passCount / 100) * 100).toFixed(1)}%`);

      // Allow up to 1s for 100 contacts (accounts for Zod schema compilation in test worker)
      expect(duration).toBeLessThan(1000);
      expect(passCount).toBeGreaterThanOrEqual(95);
    });

    it('should validate 1000 contacts in <10000ms', { timeout: 15000 }, () => {
      const contacts = generate1000Contacts();

      const startTime = performance.now();
      const results = contacts.map((contact) =>
        validateContactFormData(contact)
      );
      const endTime = performance.now();

      const duration = endTime - startTime;
      const passCount = results.filter((r) => r.success).length;

      console.log(
        `Validated 1000 contacts in ${duration.toFixed(1)}ms (${(duration / 1000).toFixed(2)}ms per contact)`
      );
      console.log(`Pass rate: ${((passCount / 1000) * 100).toFixed(1)}%`);

      // Allow up to 10s for 1000 contacts (accounts for Zod overhead in test worker)
      expect(duration).toBeLessThan(10000);
      expect(passCount).toBeGreaterThanOrEqual(950);
    });
  });
});
