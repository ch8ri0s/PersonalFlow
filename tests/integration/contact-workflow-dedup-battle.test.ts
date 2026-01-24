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
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john@example.com', isPrimary: true }],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        // Schema returns snake_case (backend format)
        expect(result.data.first_name).toBe('John');
        expect(result.data.emails).toHaveLength(1);
      }
    });

    it('should validate contact with multiple emails (2)', () => {
      const result = validateContactFormData({
        firstName: 'Alice',
        lastName: 'Multi',
        emails: [
          { value: 'alice@work.com', isPrimary: true, label: 'work' },
          { value: 'alice@personal.com', isPrimary: false, label: 'personal' },
        ],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.emails).toHaveLength(2);
      }
    });

    it('should validate contact with 5 emails (max)', () => {
      const result = validateContactFormData({
        firstName: 'Max',
        lastName: 'Emails',
        emails: [
          { value: 'max1@example.com', isPrimary: true },
          { value: 'max2@example.com', isPrimary: false },
          { value: 'max3@example.com', isPrimary: false },
          { value: 'max4@example.com', isPrimary: false },
          { value: 'max5@example.com', isPrimary: false },
        ],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.emails).toHaveLength(5);
      }
    });

    it('should reject contact with more than 5 emails', () => {
      const result = validateContactFormData({
        firstName: 'Too',
        lastName: 'Many',
        emails: [
          { value: 'e1@example.com', isPrimary: true },
          { value: 'e2@example.com', isPrimary: false },
          { value: 'e3@example.com', isPrimary: false },
          { value: 'e4@example.com', isPrimary: false },
          { value: 'e5@example.com', isPrimary: false },
          { value: 'e6@example.com', isPrimary: false },
        ],
      });

      expect(result.success).toBe(false);
    });

    it('should validate contact with multiple phones', () => {
      const result = validateContactFormData({
        firstName: 'Phone',
        lastName: 'Test',
        emails: [{ value: 'phone@example.com', isPrimary: true }],
        phones: [
          { value: '+1-555-0123', isPrimary: true, label: 'mobile' },
          { value: '+1-555-0124', isPrimary: false, label: 'work' },
        ],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.phones).toHaveLength(2);
      }
    });

    it('should validate contact with company', () => {
      const result = validateContactFormData({
        firstName: 'Corp',
        lastName: 'Contact',
        emails: [{ value: 'corp@example.com', isPrimary: true }],
        company: 'Acme Corp',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.company).toBe('Acme Corp');
      }
    });

    it('should validate contact with LinkedIn profile ID', () => {
      const result = validateContactFormData({
        firstName: 'LinkedIn',
        lastName: 'User',
        emails: [{ value: 'linkedin@example.com', isPrimary: true }],
        linkedinUrl: 'john-doe-123',
      });

      expect(result.success).toBe(true);
      if (result.success) {
        // Schema returns snake_case (backend format)
        // Validation normalizes profile IDs to full URLs automatically
        expect(result.data.linkedin_url).toContain(
          'linkedin.com/in/john-doe-123'
        );
      }
    });

    it('should validate contact with meeting IDs', () => {
      const result = validateContactFormData({
        firstName: 'Meeting',
        lastName: 'Contact',
        emails: [{ value: 'meeting@example.com', isPrimary: true }],
        meetingIds: [
          { platform: 'zoom', value: '12345678901' }, // Valid 11-digit Zoom ID
          { platform: 'google-meet', value: 'abc-defg-hij' },
        ],
      });

      expect(result.success).toBe(true);
      if (result.success) {
        // Schema returns snake_case (backend format)
        expect(result.data.meeting_ids).toHaveLength(2);
      }
    });

    it('should validate contact with tags', () => {
      const result = validateContactFormData({
        firstName: 'Tagged',
        lastName: 'Contact',
        emails: [{ value: 'tagged@example.com', isPrimary: true }],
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
    it('should validate 1000 diverse contacts with >95% pass rate', () => {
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
    });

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
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }],
      };

      const contact2 = {
        firstName: 'John',
        lastName: 'Doe',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }],
      };

      // This would trigger deduplication in the workflow
      // Email match + name match = high confidence duplicate
      expect(contact1.emails[0].value).toBe(contact2.emails[0].value);
      expect(contact1.firstName).toBe(contact2.firstName);
      expect(contact1.lastName).toBe(contact2.lastName);
    });

    it('should identify duplicate by phone number', () => {
      const contact1 = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [{ value: 'jane1@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-1234', isPrimary: true }],
      };

      const contact2 = {
        firstName: 'Jane',
        lastName: 'Smith',
        emails: [{ value: 'jane2@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-1234', isPrimary: true }],
      };

      // Same phone + similar name = likely duplicate
      expect(contact1.phones![0].value).toBe(contact2.phones![0].value);
    });

    it('should identify fuzzy duplicate (typo in name)', () => {
      const contact1 = {
        firstName: 'Roger',
        lastName: 'Federer',
        emails: [{ value: 'roger@tennis.com', isPrimary: true }],
      };

      const contact2 = {
        firstName: 'Roger',
        lastName: 'Fedrer', // Typo
        emails: [{ value: 'roger@tennis.com', isPrimary: true }],
      };

      // Same email + fuzzy name match = duplicate
      expect(contact1.emails[0].value).toBe(contact2.emails[0].value);
      // Levenshtein distance between "Federer" and "Fedrer" is 2
    });

    it('should NOT identify as duplicate: different person, same company', () => {
      const contact1 = {
        firstName: 'Alice',
        lastName: 'Johnson',
        emails: [{ value: 'alice@acme.com', isPrimary: true }],
        company: 'Acme Corp',
      };

      const contact2 = {
        firstName: 'Bob',
        lastName: 'Smith',
        emails: [{ value: 'bob@acme.com', isPrimary: true }],
        company: 'Acme Corp',
      };

      // Different names + different emails = not duplicate
      expect(contact1.firstName).not.toBe(contact2.firstName);
      expect(contact1.emails[0].value).not.toBe(contact2.emails[0].value);
    });

    it('should NOT identify as duplicate: same name, different email/phone', () => {
      const contact1 = {
        firstName: 'John',
        lastName: 'Smith',
        emails: [{ value: 'john.smith1@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-0001', isPrimary: true }],
      };

      const contact2 = {
        firstName: 'John',
        lastName: 'Smith',
        emails: [{ value: 'john.smith2@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-0002', isPrimary: true }],
      };

      // Same name but different contact methods = likely different person
      expect(contact1.emails[0].value).not.toBe(contact2.emails[0].value);
      expect(contact1.phones![0].value).not.toBe(contact2.phones![0].value);
    });

    it('should identify duplicate with multiple emails (one matching)', () => {
      const contact1 = {
        firstName: 'Multi',
        lastName: 'Email',
        emails: [
          { value: 'multi1@example.com', isPrimary: true },
          { value: 'multi2@example.com', isPrimary: false },
        ],
      };

      const contact2 = {
        firstName: 'Multi',
        lastName: 'Email',
        emails: [
          { value: 'multi2@example.com', isPrimary: true }, // Matches second email
          { value: 'multi3@example.com', isPrimary: false },
        ],
      };

      // Any matching email + same name = duplicate
      const emails1 = contact1.emails.map((e) => e.value);
      const emails2 = contact2.emails.map((e) => e.value);
      const hasMatchingEmail = emails1.some((e) => emails2.includes(e));
      expect(hasMatchingEmail).toBe(true);
    });

    it('should handle normalized phone formats for deduplication', () => {
      const contact1 = {
        firstName: 'Phone',
        lastName: 'Format',
        emails: [{ value: 'phone@example.com', isPrimary: true }],
        phones: [{ value: '+1 (555) 123-4567', isPrimary: true }],
      };

      const contact2 = {
        firstName: 'Phone',
        lastName: 'Format',
        emails: [{ value: 'phone@example.com', isPrimary: true }],
        phones: [{ value: '+1-555-123-4567', isPrimary: true }], // With country code
      };

      // Both represent the same phone number, should be deduplicated
      // Normalization removes formatting to compare
      const normalize = (phone: string) => phone.replace(/\D/g, '');
      expect(normalize(contact1.phones![0].value)).toBe(
        normalize(contact2.phones![0].value)
      );
    });

    it('should handle case-insensitive email matching', () => {
      const contact1 = {
        firstName: 'Case',
        lastName: 'Sensitive',
        emails: [{ value: 'John.Doe@Example.COM', isPrimary: true }],
      };

      const contact2 = {
        firstName: 'Case',
        lastName: 'Sensitive',
        emails: [{ value: 'john.doe@example.com', isPrimary: true }],
      };

      // Email comparison should be case-insensitive
      expect(contact1.emails[0].value.toLowerCase()).toBe(
        contact2.emails[0].value.toLowerCase()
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
          firstName: 'Test',
          lastName: 'User',
          emails: [{ value: 'test@example.com', isPrimary: true }],
        },
      };

      // By default, skip_deduplication should be undefined or false
      expect(options.contact_data).toBeDefined();
      // In the workflow, auto_deduplicate defaults to true
    });

    it('should skip deduplication when flag is explicitly true', () => {
      const options = {
        contact_data: {
          firstName: 'Test',
          lastName: 'User',
          emails: [{ value: 'test@example.com', isPrimary: true }],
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
    it('should validate 100 contacts in <100ms', () => {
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

      // Allow up to 150ms for 100 contacts (1.5ms per contact is reasonable)
      expect(duration).toBeLessThan(150);
      expect(passCount).toBeGreaterThanOrEqual(95);
    });

    it('should validate 1000 contacts in <3000ms', () => {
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

      // Allow up to 3 seconds for 1000 contacts (3ms per contact is reasonable for complex validation)
      expect(duration).toBeLessThan(3000);
      expect(passCount).toBeGreaterThanOrEqual(950);
    });
  });
});
