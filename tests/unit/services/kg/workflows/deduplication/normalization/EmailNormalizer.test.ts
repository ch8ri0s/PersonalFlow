/**
 * EmailNormalizer Unit Tests
 *
 * Tests for email address normalization for deduplication.
 *
 * @see FR-028: Contact normalization - emails
 */

import { describe, it, expect } from 'vitest';
import { EmailNormalizer } from '../../../../../../../src/services/kg/workflows/deduplication/normalization/EmailNormalizer';

describe('EmailNormalizer', () => {
  const normalizer = new EmailNormalizer();

  describe('Basic Normalization', () => {
    it('should lowercase email addresses', () => {
      expect(normalizer.normalize('John.Smith@Example.COM')).toBe(
        'john.smith@example.com'
      );
    });

    it('should trim whitespace', () => {
      expect(normalizer.normalize('  john@example.com  ')).toBe(
        'john@example.com'
      );
    });

    it('should handle empty string', () => {
      expect(normalizer.normalize('')).toBe('');
    });

    it('should handle null/undefined', () => {
      expect(normalizer.normalize(null as unknown as string)).toBe('');
      expect(normalizer.normalize(undefined as unknown as string)).toBe('');
    });
  });

  describe('Plus Alias Stripping (FR-028)', () => {
    it('should strip Gmail-style +aliases', () => {
      expect(normalizer.normalize('john+work@gmail.com')).toBe(
        'john@gmail.com'
      );
    });

    it('should handle multiple plus signs', () => {
      expect(normalizer.normalize('john+work+test@gmail.com')).toBe(
        'john@gmail.com'
      );
    });

    it('should strip aliases from any domain', () => {
      expect(normalizer.normalize('user+newsletter@company.ch')).toBe(
        'user@company.ch'
      );
    });

    it('should handle email with only + and no alias', () => {
      expect(normalizer.normalize('john+@example.com')).toBe(
        'john@example.com'
      );
    });

    it('should preserve + in domain part', () => {
      // This is unusual but should be preserved
      const result = normalizer.normalize('john@example+test.com');
      expect(result).toBe('john@example+test.com');
    });

    it('should be configurable to disable alias stripping', () => {
      const noStrip = new EmailNormalizer({ stripAliases: false });
      expect(noStrip.normalize('john+work@gmail.com')).toBe(
        'john+work@gmail.com'
      );
    });
  });

  describe('Domain Normalization', () => {
    it('should not modify standard domains', () => {
      expect(normalizer.normalize('john@gmail.com')).toBe('john@gmail.com');
    });

    it('should handle subdomains', () => {
      expect(normalizer.normalize('john@mail.company.ch')).toBe(
        'john@mail.company.ch'
      );
    });

    it('should handle Swiss TLDs', () => {
      expect(normalizer.normalize('info@company.ch')).toBe('info@company.ch');
      expect(normalizer.normalize('info@company.swiss')).toBe(
        'info@company.swiss'
      );
    });
  });

  describe('Gmail Dot Normalization', () => {
    it('should strip dots from Gmail local part', () => {
      const gmailNormalizer = new EmailNormalizer({ normalizeGmailDots: true });
      expect(gmailNormalizer.normalize('john.smith@gmail.com')).toBe(
        'johnsmith@gmail.com'
      );
    });

    it('should strip dots from Googlemail and canonicalize domain', () => {
      const gmailNormalizer = new EmailNormalizer({ normalizeGmailDots: true });
      expect(gmailNormalizer.normalize('john.smith@googlemail.com')).toBe(
        'johnsmith@gmail.com'
      );
    });

    it('should NOT strip dots from non-Gmail domains', () => {
      const gmailNormalizer = new EmailNormalizer({ normalizeGmailDots: true });
      expect(gmailNormalizer.normalize('john.smith@company.com')).toBe(
        'john.smith@company.com'
      );
    });

    it('should be disabled by default', () => {
      expect(normalizer.normalize('john.smith@gmail.com')).toBe(
        'john.smith@gmail.com'
      );
    });
  });

  describe('Comparison Operations', () => {
    it('should detect equal emails after normalization', () => {
      expect(normalizer.areEqual('John@Example.com', 'john@example.com')).toBe(
        true
      );
    });

    it('should detect +alias variants as equal', () => {
      expect(
        normalizer.areEqual('john+work@gmail.com', 'john+personal@gmail.com')
      ).toBe(true);
    });

    it('should detect different emails', () => {
      expect(normalizer.areEqual('john@example.com', 'jane@example.com')).toBe(
        false
      );
    });

    it('should handle case differences', () => {
      expect(normalizer.areEqual('JOHN@GMAIL.COM', 'john@gmail.com')).toBe(
        true
      );
    });
  });

  describe('Batch Normalization', () => {
    it('should normalize array of emails', () => {
      const emails = [
        'John@Example.com',
        'jane+work@gmail.com',
        '  admin@company.ch  ',
      ];

      const result = normalizer.normalizeAll(emails);

      expect(result).toEqual([
        'john@example.com',
        'jane@gmail.com',
        'admin@company.ch',
      ]);
    });

    it('should deduplicate normalized results', () => {
      const emails = [
        'john@example.com',
        'JOHN@example.com',
        'john+work@example.com',
      ];

      const result = normalizer.normalizeAllUnique(emails);

      expect(result).toEqual(['john@example.com']);
    });
  });

  describe('Validation', () => {
    it('should validate correct email format', () => {
      expect(normalizer.isValid('john@example.com')).toBe(true);
      expect(normalizer.isValid('john.smith+work@company.co.uk')).toBe(true);
    });

    it('should reject invalid email format', () => {
      expect(normalizer.isValid('notanemail')).toBe(false);
      expect(normalizer.isValid('@example.com')).toBe(false);
      expect(normalizer.isValid('john@')).toBe(false);
      expect(normalizer.isValid('john@.com')).toBe(false);
    });

    it('should reject empty values', () => {
      expect(normalizer.isValid('')).toBe(false);
      expect(normalizer.isValid('   ')).toBe(false);
    });
  });

  describe('Domain Extraction', () => {
    it('should extract domain from email', () => {
      expect(normalizer.extractDomain('john@example.com')).toBe('example.com');
    });

    it('should extract domain with subdomain', () => {
      expect(normalizer.extractDomain('john@mail.company.ch')).toBe(
        'mail.company.ch'
      );
    });

    it('should return empty for invalid email', () => {
      expect(normalizer.extractDomain('notanemail')).toBe('');
    });
  });

  describe('Local Part Extraction', () => {
    it('should extract local part from email', () => {
      expect(normalizer.extractLocalPart('john@example.com')).toBe('john');
    });

    it('should extract local part with dots', () => {
      expect(normalizer.extractLocalPart('john.smith@example.com')).toBe(
        'john.smith'
      );
    });

    it('should extract local part without alias', () => {
      expect(normalizer.extractLocalPart('john+work@example.com')).toBe('john');
    });

    it('should return empty for invalid email', () => {
      expect(normalizer.extractLocalPart('notanemail')).toBe('');
    });
  });

  describe('Domain Canonicalization', () => {
    it('should canonicalize googlemail.com to gmail.com', () => {
      expect(normalizer.normalize('john@googlemail.com')).toBe(
        'john@gmail.com'
      );
    });

    it('should canonicalize GOOGLEMAIL.COM to gmail.com (case-insensitive)', () => {
      expect(normalizer.normalize('john@GOOGLEMAIL.COM')).toBe(
        'john@gmail.com'
      );
    });

    it('should leave gmail.com unchanged', () => {
      expect(normalizer.normalize('john@gmail.com')).toBe('john@gmail.com');
    });

    it('should not canonicalize non-Google domains', () => {
      expect(normalizer.normalize('john@company.com')).toBe('john@company.com');
    });

    it('should combine alias stripping with domain canonicalization', () => {
      expect(normalizer.normalize('john+work@googlemail.com')).toBe(
        'john@gmail.com'
      );
    });

    it('should combine dot normalization with domain canonicalization', () => {
      const gmailNormalizer = new EmailNormalizer({ normalizeGmailDots: true });
      expect(gmailNormalizer.normalize('john.smith@googlemail.com')).toBe(
        'johnsmith@gmail.com'
      );
    });

    it('should make googlemail.com and gmail.com compare as equal', () => {
      expect(
        normalizer.areEqual('john@googlemail.com', 'john@gmail.com')
      ).toBe(true);
    });
  });
});
