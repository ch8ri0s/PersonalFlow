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
  it('exports the documented unified caps', () => {
    expect(SANITIZE_MAX_CHARS).toBe(2_000);
    expect(VISIBLE_TEXT_MAX_CHARS).toBe(8_000);
    expect(VOYAGER_JSON_MAX_CHARS).toBe(12_000);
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
  });
});
