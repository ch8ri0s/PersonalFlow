/**
 * Tests for SuggestionScoringService
 * Story 5.7: Smart Gmail Contact Suggestion Intelligence
 */
import { describe, it, expect } from 'vitest';
import { SuggestionScoringService } from '../../../../../src/services/kg/integrations/SuggestionScoringService';

describe('SuggestionScoringService', () => {
  const scorer = new SuggestionScoringService();

  describe('computeFrequencyScore', () => {
    it('returns 0 for 0 occurrences', () => {
      expect(scorer.computeFrequencyScore(0)).toBe(0);
    });

    it('returns 0 for negative occurrences', () => {
      expect(scorer.computeFrequencyScore(-5)).toBe(0);
    });

    it('returns ~0.18 for 1 email', () => {
      const score = scorer.computeFrequencyScore(1);
      expect(score).toBeCloseTo(0.18, 1);
    });

    it('returns ~0.45 for 5 emails', () => {
      const score = scorer.computeFrequencyScore(5);
      expect(score).toBeCloseTo(0.45, 1);
    });

    it('returns ~0.61 for 10 emails', () => {
      const score = scorer.computeFrequencyScore(10);
      expect(score).toBeCloseTo(0.61, 1);
    });

    it('returns 1.0 for 50 emails', () => {
      const score = scorer.computeFrequencyScore(50);
      // log2(51) / log2(50) is slightly > 1 → clamped to 1.0
      expect(score).toBe(1.0);
    });

    it('returns 1.0 for 100 emails (clamped)', () => {
      expect(scorer.computeFrequencyScore(100)).toBe(1.0);
    });

    it('shows diminishing returns between 10 and 50', () => {
      const score10 = scorer.computeFrequencyScore(10);
      const score30 = scorer.computeFrequencyScore(30);
      const score50 = scorer.computeFrequencyScore(50);
      // Each increase should be progressively smaller
      const gain10to30 = score30 - score10;
      const gain30to50 = score50 - score30;
      expect(gain30to50).toBeLessThan(gain10to30);
    });
  });

  describe('computeRecencyScore', () => {
    it('returns 1.0 for today (0 days ago)', () => {
      const now = new Date().toISOString();
      expect(scorer.computeRecencyScore(now)).toBeCloseTo(1.0, 1);
    });

    it('returns ~0.79 for 30 days ago', () => {
      const date = new Date(Date.now() - 30 * 86400000).toISOString();
      expect(scorer.computeRecencyScore(date)).toBeCloseTo(0.79, 1);
    });

    it('returns ~0.50 for 90 days ago (half-life)', () => {
      const date = new Date(Date.now() - 90 * 86400000).toISOString();
      expect(scorer.computeRecencyScore(date)).toBeCloseTo(0.50, 1);
    });

    it('returns ~0.06 for 365 days ago', () => {
      const date = new Date(Date.now() - 365 * 86400000).toISOString();
      expect(scorer.computeRecencyScore(date)).toBeCloseTo(0.06, 1);
    });

    it('returns 1.0 for future dates (treated as today)', () => {
      const future = new Date(Date.now() + 86400000).toISOString();
      expect(scorer.computeRecencyScore(future)).toBe(1.0);
    });

    it('returns near-zero for very old dates (3 years ago)', () => {
      const old = new Date(Date.now() - 3 * 365 * 86400000).toISOString();
      expect(scorer.computeRecencyScore(old)).toBeLessThan(0.01);
    });
  });

  describe('computeScore (composite)', () => {
    const baseInput = {
      occurrence_count: 10,
      last_seen_at: new Date().toISOString(),
      first_seen_at: new Date(Date.now() - 30 * 86400000).toISOString(),
      has_company_kg_match: false,
      has_company_extracted: false,
    };

    it('computes composite as 50% frequency + 50% recency', () => {
      const result = scorer.computeScore(baseInput);
      const expectedFreq = scorer.computeFrequencyScore(10);
      const expectedRecency = scorer.computeRecencyScore(baseInput.last_seen_at);
      expect(result.frequency_score).toBeCloseTo(expectedFreq, 5);
      expect(result.recency_score).toBeCloseTo(expectedRecency, 1);
      expect(result.company_bonus).toBe(0);
      expect(result.composite_score).toBeCloseTo(
        expectedFreq * 0.5 + expectedRecency * 0.5,
        1
      );
    });

    it('adds +0.1 bonus for company KG match', () => {
      const result = scorer.computeScore({
        ...baseInput,
        has_company_kg_match: true,
      });
      expect(result.company_bonus).toBe(0.1);
    });

    it('adds +0.05 bonus for extracted company (no KG match)', () => {
      const result = scorer.computeScore({
        ...baseInput,
        has_company_extracted: true,
      });
      expect(result.company_bonus).toBe(0.05);
    });

    it('prefers KG match bonus over extraction bonus', () => {
      const result = scorer.computeScore({
        ...baseInput,
        has_company_kg_match: true,
        has_company_extracted: true,
      });
      // KG match takes precedence: +0.1, not +0.15
      expect(result.company_bonus).toBe(0.1);
    });

    it('clamps composite score to 1.0', () => {
      const result = scorer.computeScore({
        occurrence_count: 100,
        last_seen_at: new Date().toISOString(),
        first_seen_at: new Date().toISOString(),
        has_company_kg_match: true,
        has_company_extracted: true,
      });
      expect(result.composite_score).toBeLessThanOrEqual(1.0);
    });

    it('handles 0 occurrence_count gracefully', () => {
      const result = scorer.computeScore({
        ...baseInput,
        occurrence_count: 0,
      });
      expect(result.frequency_score).toBe(0);
      expect(result.composite_score).toBeGreaterThanOrEqual(0);
    });

    it('ranks frequent+recent contact higher than rare+old contact', () => {
      const frequentRecent = scorer.computeScore({
        occurrence_count: 20,
        last_seen_at: new Date().toISOString(),
        first_seen_at: new Date(Date.now() - 7 * 86400000).toISOString(),
        has_company_kg_match: false,
        has_company_extracted: false,
      });
      const rareOld = scorer.computeScore({
        occurrence_count: 1,
        last_seen_at: new Date(Date.now() - 3 * 365 * 86400000).toISOString(),
        first_seen_at: new Date(Date.now() - 3 * 365 * 86400000).toISOString(),
        has_company_kg_match: false,
        has_company_extracted: false,
      });
      expect(frequentRecent.composite_score).toBeGreaterThan(
        rareOld.composite_score * 3
      );
    });
  });
});
