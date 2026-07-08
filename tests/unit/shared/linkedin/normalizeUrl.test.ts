// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  normalizeLinkedInUrl,
  normalizeLinkedInUrlOrNull,
} from '../../../../src/shared/linkedin/normalizeUrl';

describe('normalizeLinkedInUrl', () => {
  // AC1 — every formatting variant collapses to the identical canonical string.
  describe('AC1 — canonical form (all variants → linkedin.com/in/jane-doe)', () => {
    const variants = [
      'https://www.linkedin.com/in/Jane-Doe/?utm_source=x',
      'linkedin.com/in/jane-doe',
      'https://fr.linkedin.com/in/jane-doe/',
      'http://www.linkedin.com/in/jane-doe',
      'https://linkedin.com/in/jane-doe/#experience',
      'LINKEDIN.COM/IN/JANE-DOE',
    ];

    it.each(variants)('normalizes %s', (input) => {
      const result = normalizeLinkedInUrl(input);
      expect(result).toEqual({
        kind: 'profile',
        canonical: 'linkedin.com/in/jane-doe',
        slug: 'jane-doe',
      });
    });
  });

  // AC2 — query strings (incl. tracking) and fragments are stripped.
  describe('AC2 — query/fragment/tracking removed', () => {
    const tracked = [
      'https://www.linkedin.com/in/jane-doe?utm_source=x&utm_medium=y',
      'https://www.linkedin.com/in/jane-doe?trk=public_profile',
      'https://www.linkedin.com/in/jane-doe?originalSubdomain=fr',
      'https://www.linkedin.com/in/jane-doe?miniProfileUrn=urn%3Ali%3A123',
      'https://www.linkedin.com/in/jane-doe#experience',
    ];

    it.each(tracked)('strips noise from %s', (input) => {
      expect(normalizeLinkedInUrlOrNull(input)).toBe(
        'linkedin.com/in/jane-doe'
      );
    });
  });

  // AC3 — slug lowercased but otherwise byte-stable.
  describe('AC3 — slug preserved verbatim except case', () => {
    it('keeps the disambiguation hash-suffix (it is part of identity)', () => {
      expect(
        normalizeLinkedInUrlOrNull('linkedin.com/in/jane-doe-8a2b1c34')
      ).toBe('linkedin.com/in/jane-doe-8a2b1c34');
    });

    it('passes a Unicode slug through unchanged (aside from case)', () => {
      expect(normalizeLinkedInUrlOrNull('linkedin.com/in/王芳-123')).toBe(
        'linkedin.com/in/王芳-123'
      );
    });

    it('preserves percent-encoding (lowercased, not decoded)', () => {
      expect(
        normalizeLinkedInUrlOrNull('linkedin.com/in/%E7%8E%8B%E8%8A%B3-123')
      ).toBe('linkedin.com/in/%e7%8e%8b%e8%8a%b3-123');
    });

    it('preserves digits and hyphens', () => {
      expect(normalizeLinkedInUrlOrNull('linkedin.com/in/a1-b2-c3')).toBe(
        'linkedin.com/in/a1-b2-c3'
      );
    });
  });

  // AC4 — non-profile URLs return an explicit non-profile result, never a
  // canonical string that could be mistaken for an identity key.
  describe('AC4 — typed non-profile / invalid results', () => {
    const nonProfile: Array<[string, string]> = [
      ['linkedin.com/company/acme', 'company'],
      ['https://www.linkedin.com/school/eth-zurich/', 'school'],
      ['https://www.linkedin.com/posts/jane-doe_activity-123', 'post'],
      ['https://www.linkedin.com/pulse/some-article', 'post'],
      ['https://www.linkedin.com/feed/', 'other'],
      ['https://www.linkedin.com/in/', 'other'],
    ];

    it.each(nonProfile)('%s → non-profile:%s', (input, reason) => {
      const result = normalizeLinkedInUrl(input);
      expect(result.kind).toBe('non-profile');
      if (result.kind === 'non-profile') {
        expect(result.reason).toBe(reason);
      }
    });

    const invalid: Array<[string, string]> = [
      ['example.com/in/jane-doe', 'not-linkedin'],
      ['https://notlinkedin.com/in/jane-doe', 'not-linkedin'],
      ['', 'empty'],
      ['   ', 'empty'],
      ['jane-doe', 'not-linkedin'],
    ];

    it.each(invalid)('%s → invalid:%s', (input, reason) => {
      const result = normalizeLinkedInUrl(input);
      expect(result.kind).toBe('invalid');
      if (result.kind === 'invalid') {
        expect(result.reason).toBe(reason);
      }
    });
  });

  // AC5 — discriminated union + convenience wrapper.
  describe('AC5 — discriminated return shape + OrNull wrapper', () => {
    it('exposes canonical only on the profile branch', () => {
      const result = normalizeLinkedInUrl('linkedin.com/in/jane-doe');
      expect(result.kind).toBe('profile');
      if (result.kind === 'profile') {
        expect(result.canonical).toBe('linkedin.com/in/jane-doe');
        expect(result.slug).toBe('jane-doe');
      }
    });

    it.each([
      'linkedin.com/company/acme',
      'linkedin.com/feed/',
      'example.com/in/jane',
      '',
      '::::',
    ])('OrNull returns null for non-profile input %s', (input) => {
      expect(normalizeLinkedInUrlOrNull(input)).toBeNull();
    });
  });

  // AC6 — idempotent + total (never throws).
  describe('AC6 — idempotent + total', () => {
    const profiles = [
      'https://www.linkedin.com/in/Jane-Doe/?utm_source=x',
      'linkedin.com/in/王芳-123',
      'linkedin.com/in/jane-doe-8a2b1c34',
    ];

    it.each(profiles)('normalize(normalize(%s)) is stable', (input) => {
      const once = normalizeLinkedInUrl(input);
      expect(once.kind).toBe('profile');
      if (once.kind === 'profile') {
        const twice = normalizeLinkedInUrl(once.canonical);
        expect(twice).toEqual(once);
      }
    });

    it.each([
      '   ',
      '::::',
      'not a url at all',
      'https://',
      undefined as unknown as string,
      null as unknown as string,
      42 as unknown as string,
    ])('never throws on malformed input %s', (input) => {
      expect(() => normalizeLinkedInUrl(input)).not.toThrow();
      expect(normalizeLinkedInUrl(input).kind).toBe('invalid');
    });
  });

  // AC7 — whitespace and duplicate slashes tolerated.
  describe('AC7 — whitespace + duplicate slashes', () => {
    it('trims input and collapses duplicate path slashes', () => {
      expect(
        normalizeLinkedInUrlOrNull(
          '  https://www.linkedin.com//in//jane-doe/  '
        )
      ).toBe('linkedin.com/in/jane-doe');
    });
  });
});
