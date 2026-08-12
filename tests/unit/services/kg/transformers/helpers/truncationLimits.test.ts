// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 51.5 (AC4/AC6): unified boundary-aware truncation.
 */
import { describe, it, expect } from 'vitest';
import {
  SANITIZE_MAX_CHARS,
  VOYAGER_JSON_MAX_CHARS,
  VISIBLE_TEXT_MAX_CHARS,
  TRUNCATION_MARKER,
  truncateAtBoundary,
  truncateJsonAtBoundary,
} from '../../../../../../src/services/kg/transformers/helpers/truncationLimits';

describe('truncationLimits (Story 51.5)', () => {
  // The wide caps' VALUES are no longer pinned here as bare literals — their
  // behavioral effect (the 8000/12000 caps, not the 2000 default, are the ones
  // actually plumbed into the LinkedIn extractor) is pinned by the cap-plumbing
  // test in LinkedInProfileLLMExtractor.test.ts. Their ORDERING remains a cheap
  // structural invariant worth guarding.
  it('orders the caps default < visible-text < voyager-json', () => {
    expect(SANITIZE_MAX_CHARS).toBeLessThan(VISIBLE_TEXT_MAX_CHARS);
    expect(VISIBLE_TEXT_MAX_CHARS).toBeLessThan(VOYAGER_JSON_MAX_CHARS);
  });

  describe('truncateAtBoundary (prose)', () => {
    it('returns short text untouched — no marker', () => {
      expect(truncateAtBoundary('hello world.', 100)).toBe('hello world.');
    });

    it('cuts at the last sentence boundary within the cap', () => {
      const text =
        'First sentence. Second sentence. Third one that overflows the limit here.';
      const result = truncateAtBoundary(text, 40);
      expect(result).toBe(
        `First sentence. Second sentence.${TRUNCATION_MARKER}`
      );
    });

    it('falls back to the last whitespace boundary when no sentence end fits', () => {
      const text = 'wordone wordtwo wordthree wordfour';
      const result = truncateAtBoundary(text, 20);
      expect(result).toBe(`wordone wordtwo${TRUNCATION_MARKER}`);
      // never mid-word
      expect(result).not.toContain('wordth');
    });

    it('hard-cuts only when there is no boundary at all', () => {
      const text = 'x'.repeat(50);
      const result = truncateAtBoundary(text, 10);
      expect(result).toBe('x'.repeat(10) + TRUNCATION_MARKER);
    });

    it('never slices a word in half when boundaries exist', () => {
      const text =
        'The quick brown fox jumps over the lazy dog repeatedly today';
      const result = truncateAtBoundary(text, 30);
      const body = result.replace(TRUNCATION_MARKER, '');
      // Every emitted word must be a full word of the source
      for (const w of body.split(/\s+/).filter(Boolean)) {
        expect(text.split(/\s+/)).toContain(w);
      }
    });
  });

  describe('truncateJsonAtBoundary', () => {
    it('returns short JSON untouched', () => {
      const json = '{"a":1}';
      expect(truncateJsonAtBoundary(json, 100)).toBe(json);
    });

    it('cuts at a structural boundary, never mid-token', () => {
      const json = JSON.stringify({
        first_name: 'Sarah',
        last_name: 'Chen',
        headline: 'Head of Partnerships at Stripe in San Francisco',
      });
      const result = truncateJsonAtBoundary(json, 40);
      const body = result.replace(TRUNCATION_MARKER, '');
      // The cut point is a structural char, not the middle of a string value
      expect([',', '{', '}', ']', '"'].some((c) => body.endsWith(c))).toBe(
        true
      );
      expect(body.length).toBeLessThanOrEqual(40);
    });

    // Property assertion across several JSON inputs and EVERY cut length: the
    // emitted body is always a verbatim prefix of the source that ENDS on a
    // JSON structural character — i.e. the truncation never slices a token
    // (string value, number, key) in half.
    //
    // NOTE (deviation from the raw review recommendation): the recommendation
    // phrased this as "the body never contains an odd number of unescaped
    // double-quotes". That property is FALSE for the shipped function — a cut
    // that lands right after a value's OPENING quote (`{"a":"`) legitimately
    // ends on a structural `"` and leaves an odd quote count, yet splits no
    // token (the whole value is cleanly dropped). The prefix + structural-char
    // invariant below is the true, regression-catching form: a regression to a
    // blind `substring(0, N)` hard cut would end mid-token on a non-structural
    // char and fail it. Verified against the source before pinning.
    it('never splits a token: body is a prefix ending on a structural char, for every cut length', () => {
      const JSON_STRUCTURAL = new Set([',', '{', '}', '[', ']', '"']);
      const inputs = [
        JSON.stringify({
          first_name: 'Sarah',
          last_name: 'Chen',
          headline: 'Head of Partnerships at Stripe in San Francisco',
        }),
        JSON.stringify({
          about: 'Engineering leader, mentor, and conference speaker',
          skills: ['Robotics', 'Machine Learning', 'Systems'],
          years: 12,
        }),
        JSON.stringify({
          experiences: [
            { company: 'Acme Corp', title: 'Senior Engineer' },
            { company: 'Globex', title: 'Staff Engineer' },
          ],
        }),
      ];

      for (const json of inputs) {
        // Cover every cut length that actually truncates (max < length).
        for (let max = 8; max < json.length; max++) {
          const out = truncateJsonAtBoundary(json, max);
          expect(out.endsWith(TRUNCATION_MARKER)).toBe(true);
          const body = out.slice(0, out.length - TRUNCATION_MARKER.length);
          // (1) verbatim prefix of the source — no rewriting of content.
          expect(json.startsWith(body)).toBe(true);
          // (2) ends on a JSON structural char — never mid-token.
          expect(body.length).toBeGreaterThan(0);
          expect(JSON_STRUCTURAL.has(body[body.length - 1])).toBe(true);
        }
      }
    });
  });
});
