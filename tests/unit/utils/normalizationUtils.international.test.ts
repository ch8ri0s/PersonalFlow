/**
 * Phone Normalization - International Edge Cases
 *
 * Tests for proper handling of international phone numbers.
 * Current implementation incorrectly strips country codes from non-US numbers.
 *
 * **Critical Bug**: Line 43 in normalizationUtils.ts strips +1 country code
 * from ALL 11-digit numbers, which breaks Canadian and Caribbean numbers.
 */

import { describe, it, expect } from 'vitest';
import { normalizePhone } from '../../../src/utils/normalizationUtils';

describe('normalizePhone - International Edge Cases', () => {
  describe('NANP (North American Numbering Plan)', () => {
    it('should preserve Canadian numbers with country code', () => {
      // Toronto area code 416
      expect(normalizePhone('+1 416 123-4567')).toBe('14161234567');
      // Vancouver area code 604
      expect(normalizePhone('+1 604 987-6543')).toBe('16049876543');
      // Montreal area code 514
      expect(normalizePhone('+1 514 555-1234')).toBe('15145551234');
    });

    it('should preserve Caribbean country codes', () => {
      // Jamaica +1876
      expect(normalizePhone('+1876 123-4567')).toBe('18761234567');
      // Bahamas +1242
      expect(normalizePhone('+1242 365-4321')).toBe('12423654321');
      // St. Vincent +1784
      expect(normalizePhone('+1784 456-7890')).toBe('17844567890');
      // Bermuda +1441
      expect(normalizePhone('+1441 234-5678')).toBe('14412345678');
    });

    it('should preserve US numbers with country code', () => {
      // New York 212
      expect(normalizePhone('+1 212 555-1234')).toBe('12125551234');
      // California 415
      expect(normalizePhone('+1 415 555-0000')).toBe('14155550000');
    });
  });

  describe('European numbers', () => {
    it('should preserve all European country codes', () => {
      // UK +44
      expect(normalizePhone('+44 20 7123 4567')).toBe('442071234567');
      // France +33
      expect(normalizePhone('+33 1 42 86 82 00')).toBe('33142868200');
      // Germany +49
      expect(normalizePhone('+49 30 12345678')).toBe('493012345678');
      // Switzerland +41
      expect(normalizePhone('+41 44 668 18 00')).toBe('41446681800');
      // Spain +34
      expect(normalizePhone('+34 91 123 45 67')).toBe('34911234567');
    });
  });

  describe('Asian numbers', () => {
    it('should preserve Asian country codes', () => {
      // China +86
      expect(normalizePhone('+86 10 1234 5678')).toBe('861012345678');
      // Japan +81
      expect(normalizePhone('+81 3 1234 5678')).toBe('81312345678');
      // India +91
      expect(normalizePhone('+91 22 1234 5678')).toBe('912212345678');
    });
  });

  describe('Configuration options', () => {
    it('should allow explicit country code stripping when configured', () => {
      const config = { stripCountryCode: true, countryCode: '1' };
      expect(normalizePhone('+1 416 123-4567', config)).toBe('4161234567');
    });

    it('should strip only the specified country code', () => {
      const config44 = { stripCountryCode: true, countryCode: '44' };
      expect(normalizePhone('+44 20 7123 4567', config44)).toBe('2071234567');

      const config49 = { stripCountryCode: true, countryCode: '49' };
      expect(normalizePhone('+49 30 12345678', config49)).toBe('3012345678');
    });

    it('should preserve country code by default (no config)', () => {
      // Default behavior: preserve all country codes
      expect(normalizePhone('+1 416 123-4567')).toBe('14161234567');
      expect(normalizePhone('+44 20 7123 4567')).toBe('442071234567');
    });

    it('should not strip if different country code is configured', () => {
      const config = { stripCountryCode: true, countryCode: '44' };
      // UK config, but US number - should not strip
      expect(normalizePhone('+1 416 123-4567', config)).toBe('14161234567');
    });
  });

  describe('Edge cases', () => {
    it('should handle 00 international prefix', () => {
      // 00 prefix is used instead of + in many countries
      expect(normalizePhone('0044 20 7123 4567')).toBe('442071234567');
      expect(normalizePhone('0033 1 42 86 82 00')).toBe('33142868200');
    });

    it('should handle numbers without country code', () => {
      // Local format
      expect(normalizePhone('555-123-4567')).toBe('5551234567');
      expect(normalizePhone('(416) 123-4567')).toBe('4161234567');
    });

    it('should handle empty and null inputs', () => {
      expect(normalizePhone('')).toBe('');
      expect(normalizePhone(null as any)).toBe('');
      expect(normalizePhone(undefined as any)).toBe('');
    });
  });

  describe('Consistency check', () => {
    it('should normalize same number in different formats to same result', () => {
      // All these are the same Canadian number
      const formats = [
        '+1 416 123-4567',
        '+14161234567',
        '1-416-123-4567',
        '1 (416) 123-4567',
        '001 416 123 4567', // With 00 prefix
      ];

      const results = formats.map(f => normalizePhone(f));
      const firstResult = results[0];

      results.forEach(result => {
        expect(result).toBe(firstResult);
      });

      expect(firstResult).toBe('14161234567');
    });
  });
});
