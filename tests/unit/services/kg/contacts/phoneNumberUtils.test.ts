import { describe, test, expect, beforeEach } from 'vitest';
import {
  normalizePhoneToE164,
  formatPhoneForDisplay,
  detectCountryFromInput,
  getSystemDefaultCountry,
  _resetSystemDefaultCountryForTest,
} from '../../../../../src/services/kg/contacts/phoneNumberUtils';

describe('phoneNumberUtils', () => {
  beforeEach(() => {
    _resetSystemDefaultCountryForTest();
  });

  describe('normalizePhoneToE164', () => {
    test('parses an international-format Swiss number', () => {
      const r = normalizePhoneToE164('+41 77 435 39 34');
      expect(r).not.toBeNull();
      expect(r!.e164).toBe('+41774353934');
      expect(r!.country).toBe('CH');
      expect(r!.national).toContain('077 435 39 34');
      expect(r!.international).toBe('+41 77 435 39 34');
    });

    test('parses a national-format Swiss number when default country is CH', () => {
      const r = normalizePhoneToE164('077 435 39 34', 'CH');
      expect(r).not.toBeNull();
      expect(r!.e164).toBe('+41774353934');
      expect(r!.country).toBe('CH');
    });

    test('parses a French mobile with international prefix', () => {
      const r = normalizePhoneToE164('+33 6 12 34 56 78');
      expect(r).not.toBeNull();
      expect(r!.e164).toBe('+33612345678');
      expect(r!.country).toBe('FR');
    });

    test('parses a US number in free format', () => {
      // 415 is a valid San Francisco area code.
      const r = normalizePhoneToE164('(415) 555-2671', 'US');
      expect(r).not.toBeNull();
      expect(r!.e164).toBe('+14155552671');
      expect(r!.country).toBe('US');
    });

    test('returns null for empty / whitespace input', () => {
      expect(normalizePhoneToE164('')).toBeNull();
      expect(normalizePhoneToE164('   ')).toBeNull();
      expect(normalizePhoneToE164(null)).toBeNull();
      expect(normalizePhoneToE164(undefined)).toBeNull();
    });

    test('returns null for clearly invalid numbers', () => {
      expect(normalizePhoneToE164('not a phone', 'US')).toBeNull();
      expect(normalizePhoneToE164('123', 'US')).toBeNull();
    });

    test('idempotent on already-normalized E.164 input', () => {
      const first = normalizePhoneToE164('+41 77 435 39 34');
      expect(first).not.toBeNull();
      const second = normalizePhoneToE164(first!.e164);
      expect(second).not.toBeNull();
      expect(second!.e164).toBe(first!.e164);
      expect(second!.country).toBe(first!.country);
    });

    test('defaultCountry is a hint, + prefix overrides it', () => {
      // User's default region is US, but they type a French international number.
      const r = normalizePhoneToE164('+33 6 12 34 56 78', 'US');
      expect(r!.country).toBe('FR');
    });
  });

  describe('formatPhoneForDisplay', () => {
    test('national style', () => {
      expect(formatPhoneForDisplay('+41774353934', 'national')).toBe(
        '077 435 39 34'
      );
    });

    test('international style', () => {
      expect(formatPhoneForDisplay('+41774353934', 'international')).toBe(
        '+41 77 435 39 34'
      );
    });

    test('uri style for tel: links', () => {
      expect(formatPhoneForDisplay('+41774353934', 'uri')).toBe(
        'tel:+41774353934'
      );
    });

    test('returns raw input when unparseable (defensive for legacy rows)', () => {
      expect(formatPhoneForDisplay('not a phone')).toBe('not a phone');
      expect(formatPhoneForDisplay('')).toBe('');
      expect(formatPhoneForDisplay(null)).toBe('');
    });
  });

  describe('detectCountryFromInput', () => {
    test('returns default country for empty international prefix input', () => {
      expect(detectCountryFromInput('077', 'CH')).toBe('CH');
    });

    test('detects country when + prefix supplies one', () => {
      expect(detectCountryFromInput('+33 6 12 34 56', 'US')).toBe('FR');
    });

    test('returns null for empty input', () => {
      expect(detectCountryFromInput('')).toBeNull();
    });
  });

  describe('getSystemDefaultCountry', () => {
    test('returns a two-letter ISO code', () => {
      const code = getSystemDefaultCountry();
      expect(code).toMatch(/^[A-Z]{2}$/);
    });

    test('is cached between calls', () => {
      const first = getSystemDefaultCountry();
      const second = getSystemDefaultCountry();
      expect(first).toBe(second);
    });
  });
});
