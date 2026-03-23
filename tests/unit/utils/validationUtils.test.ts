/**
 * Validation Utils Tests
 *
 * Tests for validation utility functions (email, phone, batch validation)
 * Feature: 001-csv-bulk-import
 */

import { describe, it, expect } from 'vitest';
import {
  validateEmail,
  normalizeEmail,
  validatePhone,
  isEmpty,
  isWhitespace,
  validateRequiredField,
  validateLength,
  sanitizeString,
  looksLikeEmail,
  looksLikePhone,
  extractEmailDomain,
  validateBatch,
  findDuplicates,
} from '../../../src/utils/validationUtils';

describe('validationUtils', () => {
  describe('validateEmail', () => {
    it('should validate correct email addresses', () => {
      const validEmails = [
        'test@example.com',
        'user.name@company.co.uk',
        'firstname+lastname@domain.com',
        'email@subdomain.example.com',
        'email@123.123.123.123',
        'email@example-one.com',
        '_test@example.com',
        'test.email.with.multiple.dots@example.com',
      ];

      validEmails.forEach(email => {
        expect(validateEmail(email)).toBe(true);
      });
    });

    it('should reject invalid email addresses', () => {
      const invalidEmails = [
        'plainaddress',
        '@no-local-part.com',
        'missing-domain@.com',
        'missing-tld@domain',
        'two@@example.com',
        'spaces in@example.com',
        'missing.tld@domain.',
        '',
        null,
        undefined,
      ];

      invalidEmails.forEach(email => {
        expect(validateEmail(email as any)).toBe(false);
      });
    });

    it('should handle edge cases', () => {
      expect(validateEmail('   test@example.com   ')).toBe(true); // Trimmed
      expect(validateEmail('TEST@EXAMPLE.COM')).toBe(true); // Case insensitive
    });
  });

  describe('normalizeEmail', () => {
    it('should convert to lowercase', () => {
      expect(normalizeEmail('TEST@EXAMPLE.COM')).toBe('test@example.com');
      expect(normalizeEmail('User@Example.Com')).toBe('user@example.com');
    });

    it('should trim whitespace', () => {
      expect(normalizeEmail('  test@example.com  ')).toBe('test@example.com');
    });

    it('should preserve email structure', () => {
      expect(normalizeEmail('user+tag@example.com')).toBe('user+tag@example.com');
      expect(normalizeEmail('user.name@example.com')).toBe('user.name@example.com');
    });
  });

  describe('validatePhone', () => {
    it('should validate US phone numbers', () => {
      const validPhones = [
        '+1 415-555-0123',
        '(415) 555-0123',
        '415.555.0123',
        '4155550123',
        '+14155550123',
        '1-415-555-0123',
      ];

      validPhones.forEach(phone => {
        const result = validatePhone(phone, 'US');
        expect(result.is_valid).toBe(true);
        expect(result.normalized).toBeDefined();
      });
    });

    it('should validate international phone numbers', () => {
      const testCases = [
        { phone: '+44 20 7946 0958', country: 'GB' as const },
        { phone: '+33 1 42 86 82 00', country: 'FR' as const },
        { phone: '+81 3-1234-5678', country: 'JP' as const },
        { phone: '+49 30 12345678', country: 'DE' as const },
      ];

      testCases.forEach(({ phone, country }) => {
        const result = validatePhone(phone, country);
        expect(result.is_valid).toBe(true);
      });
    });

    it('should reject invalid phone numbers', () => {
      const invalidPhones = [
        '123',
        'abc-def-ghij',
        '00000',
        '1234',
      ];

      invalidPhones.forEach(phone => {
        const result = validatePhone(phone, 'US');
        expect(result.is_valid).toBe(false);
      });
    });

    it('should normalize to E.164 format', () => {
      const result = validatePhone('(415) 555-0123', 'US');

      expect(result.is_valid).toBe(true);
      expect(result.normalized).toMatch(/^\+1\d{10}$/);
    });

    it('should handle empty/null phone numbers', () => {
      expect(validatePhone('', 'US').is_valid).toBe(false);
      expect(validatePhone(null as any, 'US').is_valid).toBe(false);
      expect(validatePhone(undefined as any, 'US').is_valid).toBe(false);
    });

    it('should provide country code', () => {
      const result = validatePhone('+14155550123', 'US');

      expect(result.country_code).toBe('US');
    });

    it('should provide display format', () => {
      const result = validatePhone('4155550123', 'US');

      expect(result.display).toBeDefined();
      expect(typeof result.display).toBe('string');
    });
  });

  describe('isEmpty', () => {
    it('should return true for empty values', () => {
      expect(isEmpty(null)).toBe(true);
      expect(isEmpty(undefined)).toBe(true);
      expect(isEmpty('')).toBe(true);
      expect(isEmpty('   ')).toBe(true);
      expect(isEmpty('\t\n')).toBe(true);
    });

    it('should return false for non-empty values', () => {
      expect(isEmpty('value')).toBe(false);
      expect(isEmpty('  value  ')).toBe(false);
      expect(isEmpty(0)).toBe(false);
      expect(isEmpty(false)).toBe(false);
      expect(isEmpty([])).toBe(false);
    });
  });

  describe('isWhitespace', () => {
    it('should return true for whitespace-only strings', () => {
      expect(isWhitespace('   ')).toBe(true);
      expect(isWhitespace('\t\n')).toBe(true);
      expect(isWhitespace('')).toBe(true);
    });

    it('should return false for strings with content', () => {
      expect(isWhitespace('value')).toBe(false);
      expect(isWhitespace('  value  ')).toBe(false);
    });

    it('should return false for non-strings', () => {
      expect(isWhitespace(null as any)).toBe(false);
      expect(isWhitespace(123 as any)).toBe(false);
    });
  });

  describe('validateRequiredField', () => {
    it('should validate non-empty values', () => {
      const result = validateRequiredField('value', 'fieldName');

      expect(result.valid).toBe(true);
      expect(result.error).toBeUndefined();
    });

    it('should reject empty values', () => {
      const result = validateRequiredField('', 'fieldName');

      expect(result.valid).toBe(false);
      expect(result.error).toContain('required');
    });

    it('should reject null/undefined', () => {
      expect(validateRequiredField(null, 'field').valid).toBe(false);
      expect(validateRequiredField(undefined, 'field').valid).toBe(false);
    });

    it('should include field name in error', () => {
      const result = validateRequiredField('', 'email');

      expect(result.error).toContain('email');
    });
  });

  describe('validateLength', () => {
    it('should validate strings within length limits', () => {
      const result = validateLength('hello', 'field', 2, 10);

      expect(result.valid).toBe(true);
    });

    it('should reject strings shorter than minimum', () => {
      const result = validateLength('ab', 'field', 3, 10);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('at least 3');
    });

    it('should reject strings longer than maximum', () => {
      const result = validateLength('verylongstring', 'field', 2, 5);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('at most 5');
    });

    it('should handle no minimum', () => {
      const result = validateLength('a', 'field', undefined, 10);

      expect(result.valid).toBe(true);
    });

    it('should handle no maximum', () => {
      const result = validateLength('verylongstring', 'field', 2);

      expect(result.valid).toBe(true);
    });

    it('should trim before checking length', () => {
      const result = validateLength('  ab  ', 'field', 2, 5);

      expect(result.valid).toBe(true);
    });

    it('should reject non-strings', () => {
      const result = validateLength(123 as any, 'field', 2, 5);

      expect(result.valid).toBe(false);
      expect(result.error).toContain('string');
    });
  });

  describe('sanitizeString', () => {
    it('should trim whitespace', () => {
      expect(sanitizeString('  value  ')).toBe('value');
    });

    it('should convert null/undefined to empty string', () => {
      expect(sanitizeString(null)).toBe('');
      expect(sanitizeString(undefined)).toBe('');
    });

    it('should convert non-strings to strings', () => {
      expect(sanitizeString(123)).toBe('123');
      expect(sanitizeString(true)).toBe('true');
    });

    it('should preserve string content', () => {
      expect(sanitizeString('hello world')).toBe('hello world');
    });
  });

  describe('looksLikeEmail', () => {
    it('should recognize email patterns', () => {
      expect(looksLikeEmail('test@example.com')).toBe(true);
      expect(looksLikeEmail('user@domain.co.uk')).toBe(true);
    });

    it('should reject non-email patterns', () => {
      expect(looksLikeEmail('notanemail')).toBe(false);
      expect(looksLikeEmail('@example.com')).toBe(false);
      expect(looksLikeEmail('user@')).toBe(false);
    });

    it('should be lenient (basic pattern match)', () => {
      // looksLikeEmail is less strict than validateEmail
      expect(looksLikeEmail('user@domain')).toBe(true);
    });
  });

  describe('looksLikePhone', () => {
    it('should recognize phone patterns (7+ digits)', () => {
      expect(looksLikePhone('1234567')).toBe(true);
      expect(looksLikePhone('(415) 555-0123')).toBe(true);
      expect(looksLikePhone('+1-415-555-0123')).toBe(true);
    });

    it('should reject strings with too few digits', () => {
      expect(looksLikePhone('123456')).toBe(false);
      expect(looksLikePhone('abc')).toBe(false);
    });

    it('should ignore non-digit characters', () => {
      expect(looksLikePhone('(123) 456-7890')).toBe(true);
    });
  });

  describe('extractEmailDomain', () => {
    it('should extract domain from email', () => {
      expect(extractEmailDomain('test@example.com')).toBe('example.com');
      expect(extractEmailDomain('user@subdomain.example.com')).toBe('subdomain.example.com');
    });

    it('should normalize email first', () => {
      expect(extractEmailDomain('TEST@EXAMPLE.COM')).toBe('example.com');
    });

    it('should return null for invalid emails', () => {
      expect(extractEmailDomain('notanemail')).toBeNull();
      expect(extractEmailDomain('@example.com')).toBeNull();
    });

    it('should handle edge cases', () => {
      expect(extractEmailDomain('user@')).toBeNull();
      expect(extractEmailDomain('')).toBeNull();
    });
  });

  describe('validateBatch', () => {
    it('should validate batch of rows', () => {
      const rows = [
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'Jane', email: 'jane@example.com' },
      ];

      const result = validateBatch(rows, ['first_name']);

      expect(result.valid).toBe(2);
      expect(result.invalid).toBe(0);
      expect(result.errors).toHaveLength(0);
    });

    it('should detect missing required fields', () => {
      const rows = [
        { first_name: 'John' },
        { email: 'jane@example.com' }, // Missing first_name
      ];

      const result = validateBatch(rows, ['first_name']);

      expect(result.valid).toBe(1);
      expect(result.invalid).toBe(1);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.errors[0]?.field).toBe('first_name');
    });

    it('should validate email format', () => {
      const rows = [
        { first_name: 'John', email: 'invalid-email' },
      ];

      const result = validateBatch(rows, ['first_name']);

      expect(result.valid).toBe(0);
      expect(result.invalid).toBe(1);
      expect(result.errors.some(e => e.field === 'email')).toBe(true);
    });

    it('should validate phone format', () => {
      const rows = [
        { first_name: 'John', phone: 'not-a-phone' },
      ];

      const result = validateBatch(rows, ['first_name']);

      expect(result.valid).toBe(0);
      expect(result.invalid).toBe(1);
      expect(result.errors.some(e => e.field === 'phone')).toBe(true);
    });

    it('should provide row numbers in errors', () => {
      const rows = [
        { email: 'invalid' },
      ];

      const result = validateBatch(rows, []);

      if (result.errors.length > 0) {
        expect(result.errors[0]?.row).toBe(1);
      }
    });

    it('should handle empty batch', () => {
      const result = validateBatch([], ['first_name']);

      expect(result.valid).toBe(0);
      expect(result.invalid).toBe(0);
      expect(result.errors).toHaveLength(0);
    });

    it('should validate multiple required fields', () => {
      const rows = [
        { first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
        { first_name: 'Jane' }, // Missing last_name and email
      ];

      const result = validateBatch(rows, ['first_name', 'last_name', 'email']);

      expect(result.valid).toBe(1);
      expect(result.invalid).toBe(1);
    });
  });

  describe('findDuplicates', () => {
    it('should find duplicate values', () => {
      const items = [
        { email: 'john@example.com', name: 'John' },
        { email: 'jane@example.com', name: 'Jane' },
        { email: 'john@example.com', name: 'John Doe' },
      ];

      const result = findDuplicates(items, item => item.email);

      expect(result.size).toBe(1);
      expect(result.get('john@example.com')?.length).toBe(2);
    });

    it('should return empty for no duplicates', () => {
      const items = [
        { email: 'john@example.com' },
        { email: 'jane@example.com' },
      ];

      const result = findDuplicates(items, item => item.email);

      expect(result.size).toBe(0);
    });

    it('should handle empty array', () => {
      const result = findDuplicates([], item => item.email);

      expect(result.size).toBe(0);
    });

    it('should ignore items with empty keys', () => {
      const items = [
        { email: 'john@example.com' },
        { email: '' },
        { email: null },
      ];

      const result = findDuplicates(items, item => item.email || '');

      expect(result.size).toBe(0);
    });

    it('should find multiple duplicate groups', () => {
      const items = [
        { email: 'john@example.com' },
        { email: 'john@example.com' },
        { email: 'jane@example.com' },
        { email: 'jane@example.com' },
      ];

      const result = findDuplicates(items, item => item.email);

      expect(result.size).toBe(2);
      expect(result.get('john@example.com')?.length).toBe(2);
      expect(result.get('jane@example.com')?.length).toBe(2);
    });

    it('should work with complex key extractors', () => {
      const items = [
        { firstName: 'John', lastName: 'Doe' },
        { firstName: 'Jane', lastName: 'Smith' },
        { firstName: 'John', lastName: 'Doe' },
      ];

      const result = findDuplicates(
        items,
        item => `${item.firstName}-${item.lastName}`
      );

      expect(result.size).toBe(1);
      expect(result.get('John-Doe')?.length).toBe(2);
    });
  });

  describe('Edge Cases', () => {
    it('should handle very long email addresses', () => {
      const longLocal = 'a'.repeat(64);
      const email = `${longLocal}@example.com`;

      expect(validateEmail(email)).toBe(true);
    });

    it('should handle international characters in emails', () => {
      const email = 'taro@日本.jp';

      // validator library may or may not support this
      const result = validateEmail(email);
      expect(typeof result).toBe('boolean');
    });

    it('should handle special phone formats', () => {
      const phones = [
        '011 44 20 7946 0958', // International prefix
        '+1 (415) 555-0123 ext 123', // Extension
      ];

      phones.forEach(phone => {
        const result = validatePhone(phone, 'US');
        // Should at least not crash
        expect(typeof result.is_valid).toBe('boolean');
      });
    });

    it('should sanitize unusual input types', () => {
      expect(sanitizeString([])).toBe('');
      expect(sanitizeString({})).toBe('[object Object]');
      expect(sanitizeString(false)).toBe('false');
    });

    it('should handle batch validation with null rows', () => {
      const rows = [
        { first_name: 'John' },
        null,
        undefined,
        { first_name: 'Jane' },
      ] as any[];

      const result = validateBatch(rows, ['first_name']);

      // Should handle gracefully without crashing
      expect(result.valid).toBeGreaterThanOrEqual(0);
    });
  });
});
