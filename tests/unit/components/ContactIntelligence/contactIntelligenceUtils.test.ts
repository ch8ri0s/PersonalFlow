// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for Contact Intelligence pure utility functions.
 *
 * These are formatting / similarity / masking helpers with well-defined
 * branch boundaries. Each test pins a boundary or masking rule a future
 * refactor would silently break.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  getConfidenceColor,
  formatLastContact,
  formatRelevanceScore,
  getFrequencyBadge,
  getRelevanceBadge,
  truncateText,
  getAvatarColor,
  getInitials,
  sanitizeContactForDisplay,
  formatPhoneNumber,
  calculateSimilarity,
  debounce,
  deepClone,
  isEmpty,
  safeStringify,
  safeParse,
} from '../../../../src/renderer/src/components/ContactIntelligence/utils/contactIntelligenceUtils';

const DAY_MS = 1000 * 60 * 60 * 24;

describe('contactIntelligenceUtils', () => {
  describe('getConfidenceColor', () => {
    it('maps confidence to the correct tailwind class at each threshold', () => {
      expect(getConfidenceColor(0.8)).toBe('text-success-600');
      expect(getConfidenceColor(0.6)).toBe('text-warning-600');
      expect(getConfidenceColor(0.4)).toBe('text-orange-600');
      // just below the lowest band falls through to the error color
      expect(getConfidenceColor(0.39)).toBe('text-error-600');
    });
  });

  describe('formatLastContact', () => {
    it('returns "Never" for a falsy date', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      expect(formatLastContact(undefined as any)).toBe('Never');
    });

    it('bucketises relative dates into day/week/month/year phrases', () => {
      const now = Date.now();
      expect(formatLastContact(new Date(now))).toBe('Today');
      expect(formatLastContact(new Date(now - DAY_MS))).toBe('Yesterday');
      expect(formatLastContact(new Date(now - 3 * DAY_MS))).toBe('3 days ago');
      expect(formatLastContact(new Date(now - 10 * DAY_MS))).toBe(
        '1 weeks ago'
      );
      expect(formatLastContact(new Date(now - 45 * DAY_MS))).toBe(
        '1 months ago'
      );
      expect(formatLastContact(new Date(now - 400 * DAY_MS))).toBe(
        '1 years ago'
      );
    });

    it('accepts an ISO string as well as a Date', () => {
      const iso = new Date(Date.now() - 3 * DAY_MS).toISOString();
      expect(formatLastContact(iso)).toBe('3 days ago');
    });
  });

  describe('formatRelevanceScore', () => {
    it('rounds a 0..1 score to a whole percentage', () => {
      expect(formatRelevanceScore(0.5)).toBe('50%');
      expect(formatRelevanceScore(1)).toBe('100%');
    });

    it('clamps falsy / negative scores to 0%', () => {
      expect(formatRelevanceScore(0)).toBe('0%');
      expect(formatRelevanceScore(-0.2)).toBe('0%');
    });
  });

  describe('getFrequencyBadge', () => {
    it('assigns a variant per frequency band', () => {
      expect(getFrequencyBadge(20)).toEqual({
        variant: 'success',
        text: 'Very High',
      });
      expect(getFrequencyBadge(10)).toEqual({ variant: 'info', text: 'High' });
      expect(getFrequencyBadge(5)).toEqual({
        variant: 'warning',
        text: 'Medium',
      });
      expect(getFrequencyBadge(2)).toEqual({ variant: 'default', text: 'Low' });
      expect(getFrequencyBadge(1)).toEqual({
        variant: 'danger',
        text: 'Very Low',
      });
    });
  });

  describe('getRelevanceBadge', () => {
    it('prefers relationship-type badge over score', () => {
      const badge = getRelevanceBadge(0.9, 'colleague');
      expect(badge.text).toBe('Colleague');
      expect(badge.variant).toBe('success');
    });

    it('is case-insensitive and honours synonyms (customer -> Client)', () => {
      expect(getRelevanceBadge(undefined, 'CUSTOMER').text).toBe('Client');
    });

    it('falls back to a score-based badge for an unknown relationship type', () => {
      const badge = getRelevanceBadge(0.9, 'acquaintance');
      expect(badge.text).toBe('High');
      expect(badge.tooltip).toContain('90%');
    });

    it('returns an Unknown default when neither type nor score resolve', () => {
      expect(getRelevanceBadge().text).toBe('Unknown');
      // score below the lowest score band and no known type
      expect(getRelevanceBadge(0.1).text).toBe('Unknown');
    });
  });

  describe('truncateText', () => {
    it('leaves short text untouched and truncates long text with an ellipsis', () => {
      expect(truncateText('hello', 50)).toBe('hello');
      expect(truncateText('abcdef', 3)).toBe('abc...');
      expect(truncateText('')).toBe('');
    });
  });

  describe('getAvatarColor', () => {
    it('is deterministic for the same identifier', () => {
      expect(getAvatarColor('alice@example.com')).toBe(
        getAvatarColor('alice@example.com')
      );
    });

    it('returns the default gray for an empty identifier', () => {
      expect(getAvatarColor('')).toBe('#6B7280');
    });

    it('produces a valid hex color from the palette', () => {
      expect(getAvatarColor('bob')).toMatch(/^#[0-9A-F]{6}$/i);
    });
  });

  describe('getInitials', () => {
    it('derives initials from first+last name', () => {
      expect(getInitials('John Doe')).toBe('JD');
    });

    it('uses the first two chars of a single-word name', () => {
      expect(getInitials('John')).toBe('JO');
    });

    it('falls back to the email local-part when no name given', () => {
      expect(getInitials('', 'jdoe@example.com')).toBe('JD');
    });

    it('returns "??" when nothing is available', () => {
      expect(getInitials('')).toBe('??');
    });
  });

  describe('sanitizeContactForDisplay', () => {
    it('returns null for a null contact', () => {
      expect(sanitizeContactForDisplay(null)).toBeNull();
    });

    it('masks email and phone while preserving non-sensitive fields', () => {
      const result = sanitizeContactForDisplay({
        email: 'johnny@acme.com',
        phone: '5551234567',
        first_name: 'Johnny',
        company: 'Acme',
      });
      expect(result.email).toBe('joh***@acme.com');
      expect(result.phone).toBe('***-***-4567');
      expect(result.first_name).toBe('Johnny');
      expect(result.company).toBe('Acme');
    });
  });

  describe('formatPhoneNumber', () => {
    it('formats a 10-digit US number', () => {
      expect(formatPhoneNumber('5551234567')).toBe('(555) 123-4567');
    });

    it('formats an 11-digit number with country code', () => {
      expect(formatPhoneNumber('15551234567')).toBe('+1 (555) 123-4567');
    });

    it('returns the original string when it cannot be formatted', () => {
      expect(formatPhoneNumber('12345')).toBe('12345');
      expect(formatPhoneNumber('')).toBe('');
    });
  });

  describe('calculateSimilarity', () => {
    it('returns 1 for identical strings and 0 when either is empty', () => {
      expect(calculateSimilarity('acme', 'acme')).toBe(1);
      expect(calculateSimilarity('', 'acme')).toBe(0);
    });

    it('computes a fractional Levenshtein-based ratio', () => {
      // kitten -> sitting: edit distance 3 over length 7
      expect(calculateSimilarity('kitten', 'sitting')).toBeCloseTo(4 / 7, 5);
    });
  });

  describe('debounce', () => {
    afterEach(() => vi.useRealTimers());

    it('invokes the wrapped fn only once with the latest args after the wait', () => {
      vi.useFakeTimers();
      const spy = vi.fn();
      const debounced = debounce(spy, 200);
      debounced('a');
      debounced('b');
      debounced('c');
      expect(spy).not.toHaveBeenCalled();
      vi.advanceTimersByTime(200);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith('c');
    });
  });

  describe('deepClone', () => {
    it('produces an independent deep copy including Dates', () => {
      const src = { a: 1, nested: { b: [1, 2] }, when: new Date(0) };
      const clone = deepClone(src);
      clone.nested.b.push(3);
      expect(src.nested.b).toEqual([1, 2]);
      expect(clone.when.getTime()).toBe(0);
      expect(clone.when).not.toBe(src.when);
    });
  });

  describe('isEmpty', () => {
    it('treats nullish, blank strings and empty containers as empty', () => {
      expect(isEmpty(null)).toBe(true);
      expect(isEmpty(undefined)).toBe(true);
      expect(isEmpty('   ')).toBe(true);
      expect(isEmpty([])).toBe(true);
      expect(isEmpty({})).toBe(true);
    });

    it('treats populated values as non-empty', () => {
      expect(isEmpty('x')).toBe(false);
      expect(isEmpty([1])).toBe(false);
      expect(isEmpty({ a: 1 })).toBe(false);
    });
  });

  describe('safeStringify / safeParse', () => {
    it('falls back gracefully on circular structures and bad JSON', () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const circular: any = {};
      circular.self = circular;
      expect(safeStringify(circular)).toBe('[Unable to stringify object]');

      expect(safeParse('not json', { fallback: true })).toEqual({
        fallback: true,
      });
      expect(safeParse('{"a":1}')).toEqual({ a: 1 });
    });
  });
});
