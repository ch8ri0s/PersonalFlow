/**
 * FellegiSunterMatcher Unit Tests (Story 52.3, Phase A)
 *
 * Verifies the explainable Fellegi-Sunter matcher: per-field weighted
 * agreement/disagreement/missing scoring, logistic normalization, and
 * band classification (auto/review/no_match) with the same-source and
 * keep-separate hard rules.
 *
 * @see docs/05-implementation/2026-07-08-fellegi-sunter-matcher-design.md
 */
import { describe, it, expect } from 'vitest';
import {
  FellegiSunterMatcher,
  type FsComparisonRecord,
} from '../../../../../../../src/services/kg/workflows/deduplication/scoring/FellegiSunterMatcher';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../../../src/services/kg/workflows/deduplication/config';

function record(
  overrides: Partial<FsComparisonRecord> = {}
): FsComparisonRecord {
  return {
    entityId: overrides.entityId ?? 'entity-a',
    email: null,
    phone: null,
    firstName: null,
    lastName: null,
    name: null,
    company: null,
    linkedinUrl: null,
    ...overrides,
  };
}

describe('FellegiSunterMatcher', () => {
  const matcher = new FellegiSunterMatcher();

  describe('computeFieldBreakdown', () => {
    it('sums field weights to totalScore', () => {
      const a = record({
        entityId: 'a',
        email: 'jane.doe@example.com',
        phone: '+41791234567',
        name: 'Jane Doe',
        company: 'Acme Inc.',
        linkedinUrl: 'https://linkedin.com/in/janedoe',
      });
      const b = record({
        entityId: 'b',
        email: 'jane.doe@example.com',
        phone: '+41791234567',
        name: 'Jane Doe',
        company: 'Acme Inc.',
        linkedinUrl: 'https://linkedin.com/in/janedoe',
      });

      const { fieldBreakdown, totalScore } = matcher.computeFieldBreakdown(
        a,
        b
      );
      const summed = fieldBreakdown.reduce((sum, f) => sum + f.weight, 0);

      expect(summed).toBeCloseTo(totalScore, 10);
      // 5 scalar fields + embedding (enabled by default, missing here since
      // neither record supplies an `embedding` vector).
      expect(fieldBreakdown).toHaveLength(6);
    });

    it('classifies agreement with a positive log2(m/u) weight', () => {
      const a = record({ email: 'match@example.com' });
      const b = record({ email: 'match@example.com' });

      const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
      const emailField = fieldBreakdown.find((f) => f.field === 'email')!;

      expect(emailField.agreement).toBe('agree');
      const { m, u } = DEFAULT_DEDUP_CONFIG.fellegiSunter.fields.email;
      expect(emailField.weight).toBeCloseTo(Math.log2(m / u), 10);
      expect(emailField.weight).toBeGreaterThan(0);
    });

    it('classifies disagreement with a negative log2((1-m)/(1-u)) weight', () => {
      const a = record({ email: 'one@example.com' });
      const b = record({ email: 'two@example.com' });

      const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
      const emailField = fieldBreakdown.find((f) => f.field === 'email')!;

      expect(emailField.agreement).toBe('disagree');
      const { m, u } = DEFAULT_DEDUP_CONFIG.fellegiSunter.fields.email;
      expect(emailField.weight).toBeCloseTo(Math.log2((1 - m) / (1 - u)), 10);
      expect(emailField.weight).toBeLessThan(0);
    });

    it('classifies a field as missing (weight 0) when either side is null/empty', () => {
      const a = record({ email: 'present@example.com' });
      const bNull = record({ email: null });
      const bEmpty = record({ email: '   ' });

      for (const b of [bNull, bEmpty]) {
        const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
        const emailField = fieldBreakdown.find((f) => f.field === 'email')!;
        expect(emailField.agreement).toBe('missing');
        expect(emailField.weight).toBe(0);
      }
    });

    it('uses DoubleMetaphone primary-code agreement for phonetically-similar names', () => {
      const a = record({ name: 'Catherine' });
      const b = record({ name: 'Katharine' });

      const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
      const nameField = fieldBreakdown.find((f) => f.field === 'name')!;

      expect(nameField.agreement).toBe('agree');
      expect(nameField.weight).toBeGreaterThan(0);
    });

    it('disagrees on phonetically-dissimilar names', () => {
      const a = record({ name: 'Robert Anderson' });
      const b = record({ name: 'Emily Fitzgerald' });

      const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
      const nameField = fieldBreakdown.find((f) => f.field === 'name')!;

      expect(nameField.agreement).toBe('disagree');
      expect(nameField.weight).toBeLessThan(0);
    });

    it('does not agree on two different non-Latin names that both yield an empty phonetic code (52.3 review)', () => {
      // DoubleMetaphone can't encode these; both codes are '' — they must not
      // be scored as a name match just because '' === ''.
      const a = record({ name: '田中太郎' });
      const b = record({ name: '山本花子' });

      const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
      const nameField = fieldBreakdown.find((f) => f.field === 'name')!;

      expect(nameField.agreement).not.toBe('agree');
    });

    it('builds the name field from firstName/lastName when name is absent', () => {
      const a = record({ firstName: 'John', lastName: 'Smith' });
      const b = record({ name: 'John Smith' });

      const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
      const nameField = fieldBreakdown.find((f) => f.field === 'name')!;

      expect(nameField.agreement).toBe('agree');
    });

    describe('embedding field (Story 52.4, Phase 1)', () => {
      it('agrees when both embeddings are present and cosine >= cosineThreshold', () => {
        const a = record({ embedding: [1, 0, 0] });
        const b = record({ embedding: [1, 0, 0] }); // identical -> cosine 1.0

        const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
        const embeddingField = fieldBreakdown.find(
          (f) => f.field === 'embedding'
        )!;

        expect(embeddingField.agreement).toBe('agree');
        expect(embeddingField.weight).toBeGreaterThan(0);
      });

      it('disagrees when cosine similarity is below cosineThreshold', () => {
        const a = record({ embedding: [1, 0, 0] });
        const b = record({ embedding: [0, 1, 0] }); // orthogonal -> cosine 0

        const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
        const embeddingField = fieldBreakdown.find(
          (f) => f.field === 'embedding'
        )!;

        expect(embeddingField.agreement).toBe('disagree');
        expect(embeddingField.weight).toBeLessThan(0);
      });

      it('is missing (weight 0) when either side lacks an embedding', () => {
        const a = record({ embedding: [1, 0, 0] });
        const b = record({ embedding: null });

        const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
        const embeddingField = fieldBreakdown.find(
          (f) => f.field === 'embedding'
        )!;

        expect(embeddingField.agreement).toBe('missing');
        expect(embeddingField.weight).toBe(0);
      });

      it('is missing when embeddings have mismatched lengths', () => {
        const a = record({ embedding: [1, 0, 0] });
        const b = record({ embedding: [1, 0] });

        const { fieldBreakdown } = matcher.computeFieldBreakdown(a, b);
        const embeddingField = fieldBreakdown.find(
          (f) => f.field === 'embedding'
        )!;

        expect(embeddingField.agreement).toBe('missing');
      });

      it('is entirely skipped (not added to breakdown) when config.fellegiSunter.embedding.enabled is false', () => {
        const disabledMatcher = new FellegiSunterMatcher({
          config: {
            ...DEFAULT_DEDUP_CONFIG,
            fellegiSunter: {
              ...DEFAULT_DEDUP_CONFIG.fellegiSunter,
              embedding: {
                ...DEFAULT_DEDUP_CONFIG.fellegiSunter.embedding!,
                enabled: false,
              },
            },
          },
        });
        const a = record({ embedding: [1, 0, 0] });
        const b = record({ embedding: [1, 0, 0] });

        const { fieldBreakdown } = disabledMatcher.computeFieldBreakdown(a, b);

        expect(
          fieldBreakdown.find((f) => f.field === 'embedding')
        ).toBeUndefined();
        expect(fieldBreakdown).toHaveLength(5);
      });
    });
  });

  describe('normalizeScore', () => {
    it('maps a total score of 0 to a normalized score of 0.5', () => {
      expect(matcher.normalizeScore(0)).toBeCloseTo(0.5, 10);
    });

    it('maps a large positive score close to 1', () => {
      expect(matcher.normalizeScore(20)).toBeGreaterThan(0.999);
    });

    it('maps a large negative score close to 0', () => {
      expect(matcher.normalizeScore(-20)).toBeLessThan(0.001);
    });
  });

  describe('classify', () => {
    const { autoMerge, reviewThreshold } = DEFAULT_DEDUP_CONFIG.thresholds;

    it('classifies exactly at autoMerge threshold as auto (not sameSource)', () => {
      expect(
        matcher.classify(autoMerge, { sameSource: false, keepSeparate: false })
      ).toBe('auto');
    });

    it('classifies exactly at reviewThreshold as review', () => {
      expect(
        matcher.classify(reviewThreshold, {
          sameSource: false,
          keepSeparate: false,
        })
      ).toBe('review');
    });

    it('classifies just below reviewThreshold as no_match', () => {
      expect(
        matcher.classify(reviewThreshold - 0.0001, {
          sameSource: false,
          keepSeparate: false,
        })
      ).toBe('no_match');
    });

    it('never auto-merges a same-source pair, even at/above autoMerge score', () => {
      expect(
        matcher.classify(autoMerge, { sameSource: true, keepSeparate: false })
      ).toBe('review');
      expect(
        matcher.classify(0.999, { sameSource: true, keepSeparate: false })
      ).toBe('review');
    });

    it('forces no_match when keepSeparate is true, regardless of score', () => {
      expect(
        matcher.classify(0.999, { sameSource: false, keepSeparate: true })
      ).toBe('no_match');
    });
  });

  describe('match', () => {
    it('produces an auto band for identical identity-key records', () => {
      const a = record({
        email: 'identical@example.com',
        phone: '+41791234567',
        linkedinUrl: 'https://linkedin.com/in/identical',
        name: 'Identical Person',
        company: 'Acme Inc.',
      });
      const b = record({ ...a, entityId: 'b' });

      const result = matcher.match(a, b, {
        sameSource: false,
        keepSeparate: false,
      });

      expect(result.normalizedScore).toBeGreaterThanOrEqual(
        DEFAULT_DEDUP_CONFIG.thresholds.autoMerge
      );
      expect(result.band).toBe('auto');
    });

    describe('auto-band evidence gate (Story 52.3 review)', () => {
      const opts = { sameSource: false, keepSeparate: false };

      it('does NOT auto-merge on a company match alone — downgrades to review', () => {
        const a = record({ company: 'Acme Inc.' });
        const b = record({ company: 'Acme Inc.', entityId: 'b' });
        const result = matcher.match(a, b, opts);
        // Raw score still clears the auto threshold, but the gate holds it back.
        expect(result.normalizedScore).toBeGreaterThanOrEqual(
          DEFAULT_DEDUP_CONFIG.thresholds.autoMerge
        );
        expect(result.band).toBe('review');
      });

      it('does NOT auto-merge on a name match alone — downgrades to review', () => {
        const a = record({ name: 'Jane Smith' });
        const b = record({ name: 'Jane Smith', entityId: 'b' });
        expect(matcher.match(a, b, opts).band).toBe('review');
      });

      it('still auto-merges on an identity-key (email) match alone', () => {
        const a = record({ email: 'jane@example.com' });
        const b = record({ email: 'jane@example.com', entityId: 'b' });
        expect(matcher.match(a, b, opts).band).toBe('auto');
      });

      it('auto-merges on two corroborating fields (name + company)', () => {
        const a = record({ name: 'Jane Smith', company: 'Acme Inc.' });
        const b = record({
          name: 'Jane Smith',
          company: 'Acme Inc.',
          entityId: 'b',
        });
        expect(matcher.match(a, b, opts).band).toBe('auto');
      });

      it('caps at review when an identity key actively disagrees (email agrees, phone conflicts)', () => {
        const a = record({ email: 'jane@example.com', phone: '+41791234567' });
        const b = record({
          email: 'jane@example.com',
          phone: '+41799999999',
          entityId: 'b',
        });
        expect(matcher.match(a, b, opts).band).toBe('review');
      });
    });

    it('downgrades a same-source high-score match to review, not auto', () => {
      const a = record({
        email: 'identical@example.com',
        phone: '+41791234567',
        linkedinUrl: 'https://linkedin.com/in/identical',
        name: 'Identical Person',
        company: 'Acme Inc.',
      });
      const b = record({ ...a, entityId: 'b' });

      const result = matcher.match(a, b, {
        sameSource: true,
        keepSeparate: false,
      });

      expect(result.normalizedScore).toBeGreaterThanOrEqual(
        DEFAULT_DEDUP_CONFIG.thresholds.autoMerge
      );
      expect(result.band).toBe('review');
      expect(result.sameSource).toBe(true);
    });

    it('forces no_match and flags keepSeparate for a hard-negative pair', () => {
      const a = record({
        email: 'identical@example.com',
        phone: '+41791234567',
        linkedinUrl: 'https://linkedin.com/in/identical',
        name: 'Identical Person',
        company: 'Acme Inc.',
      });
      const b = record({ ...a, entityId: 'b' });

      const result = matcher.match(a, b, {
        sameSource: false,
        keepSeparate: true,
      });

      expect(result.band).toBe('no_match');
      expect(result.keepSeparate).toBe(true);
      // Still fills a full breakdown even though the pair is never surfaced.
      expect(result.fieldBreakdown).toHaveLength(6);
    });

    it('produces a no_match band for completely dissimilar records', () => {
      const a = record({
        email: 'aaa@example.com',
        phone: '+41791111111',
        name: 'Alice Anderson',
        company: 'Alpha Corp',
      });
      const b = record({
        entityId: 'b',
        email: 'zzz@other.com',
        phone: '+41792222222',
        name: 'Zoe Zimmerman',
        company: 'Zeta LLC',
      });

      const result = matcher.match(a, b, {
        sameSource: false,
        keepSeparate: false,
      });

      expect(result.band).toBe('no_match');
    });
  });
});
