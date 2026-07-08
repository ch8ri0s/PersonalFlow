/**
 * DeduplicationConfig — Fellegi-Sunter section Unit Tests (Story 52.3, Phase A)
 *
 * Verifies the `fellegiSunter` config section: present in DEFAULT_DEDUP_CONFIG,
 * deep-merges via `mergeWithDefaults`, and validates independently of the
 * `contactWeights`/`companyWeights` sum-to-1.0 rule.
 */
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_DEDUP_CONFIG,
  mergeWithDefaults,
  validateDeduplicationConfig,
  validateFellegiSunterWeights,
  validateFellegiSunterEmbedding,
} from '../../../../../../../src/services/kg/workflows/deduplication/config';

describe('DeduplicationConfig — fellegiSunter', () => {
  it('is present on DEFAULT_DEDUP_CONFIG with all five fields', () => {
    const { fellegiSunter } = DEFAULT_DEDUP_CONFIG;

    expect(fellegiSunter).toBeDefined();
    expect(Object.keys(fellegiSunter.fields).sort()).toEqual(
      ['company', 'email', 'linkedin_url', 'name', 'phone'].sort()
    );
  });

  it('has m/u probabilities in (0,1) that do NOT need to sum to 1.0', () => {
    const { fields } = DEFAULT_DEDUP_CONFIG.fellegiSunter;
    const sumOfMs = Object.values(fields).reduce((sum, w) => sum + w.m, 0);

    // Sanity: five fields' m values summed is nowhere near 1.0 — proving
    // these are independent probabilities, not a weight distribution.
    expect(sumOfMs).toBeGreaterThan(1.0);

    for (const weights of Object.values(fields)) {
      expect(weights.m).toBeGreaterThan(0);
      expect(weights.m).toBeLessThan(1);
      expect(weights.u).toBeGreaterThan(0);
      expect(weights.u).toBeLessThan(1);
      // Agreement must be more likely under a true match than by chance.
      expect(weights.m).toBeGreaterThan(weights.u);
    }
  });

  it('reuses the existing thresholds (no second threshold default)', () => {
    expect(DEFAULT_DEDUP_CONFIG.thresholds.autoMerge).toBe(0.93);
    expect(DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold).toBe(0.65);
  });

  describe('embedding (Story 52.4, Phase 1 — ACTUALLY executed, not the removed decoy)', () => {
    it('is present on DEFAULT_DEDUP_CONFIG, enabled by default', () => {
      const { embedding } = DEFAULT_DEDUP_CONFIG.fellegiSunter;
      expect(embedding).toBeDefined();
      expect(embedding?.enabled).toBe(true);
      expect(embedding?.m).toBe(0.9);
      expect(embedding?.u).toBe(0.05);
      expect(embedding?.cosineThreshold).toBe(0.85);
    });

    it('merges an embedding override, keeping unspecified top-level sections at default', () => {
      const merged = mergeWithDefaults({
        fellegiSunter: {
          fields: DEFAULT_DEDUP_CONFIG.fellegiSunter.fields,
          embedding: {
            enabled: true,
            m: 0.9,
            u: 0.05,
            cosineThreshold: 0.9, // Overridden from the 0.85 default
          },
        },
      });

      expect(merged.fellegiSunter.embedding?.cosineThreshold).toBe(0.9);
      expect(merged.fellegiSunter.embedding?.enabled).toBe(true);
      // Untouched sections fall back to defaults.
      expect(merged.thresholds).toEqual(DEFAULT_DEDUP_CONFIG.thresholds);
    });

    it('falls back to the default embedding config when no override is given', () => {
      const merged = mergeWithDefaults({
        fellegiSunter: { fields: DEFAULT_DEDUP_CONFIG.fellegiSunter.fields },
      });
      expect(merged.fellegiSunter.embedding).toEqual(
        DEFAULT_DEDUP_CONFIG.fellegiSunter.embedding
      );
    });

    it('validateFellegiSunterEmbedding returns no errors for the default', () => {
      expect(
        validateFellegiSunterEmbedding(
          DEFAULT_DEDUP_CONFIG.fellegiSunter.embedding
        )
      ).toEqual([]);
    });

    it('validateFellegiSunterEmbedding returns [] when embedding is undefined', () => {
      expect(validateFellegiSunterEmbedding(undefined)).toEqual([]);
    });

    it('validateFellegiSunterEmbedding flags an out-of-range cosineThreshold', () => {
      const errors = validateFellegiSunterEmbedding({
        enabled: true,
        m: 0.9,
        u: 0.05,
        cosineThreshold: 1.5,
      });
      expect(
        errors.some((e) =>
          e.includes('fellegiSunter.embedding.cosineThreshold')
        )
      ).toBe(true);
    });

    it('validateFellegiSunterEmbedding flags m <= u', () => {
      const errors = validateFellegiSunterEmbedding({
        enabled: true,
        m: 0.05,
        u: 0.5,
        cosineThreshold: 0.85,
      });
      expect(errors.some((e) => e.includes('fellegiSunter.embedding.m'))).toBe(
        true
      );
    });
  });

  describe('mergeWithDefaults', () => {
    it('merges a partial fellegiSunter override, keeping unspecified fields at default', () => {
      const merged = mergeWithDefaults({
        fellegiSunter: {
          fields: {
            email: { m: 0.99, u: 0.0001 },
          } as (typeof DEFAULT_DEDUP_CONFIG)['fellegiSunter']['fields'],
        },
      });

      expect(merged.fellegiSunter.fields.email).toEqual({
        m: 0.99,
        u: 0.0001,
      });
      // Untouched fields fall back to defaults.
      expect(merged.fellegiSunter.fields.phone).toEqual(
        DEFAULT_DEDUP_CONFIG.fellegiSunter.fields.phone
      );
      expect(merged.fellegiSunter.fields.name).toEqual(
        DEFAULT_DEDUP_CONFIG.fellegiSunter.fields.name
      );
    });

    it('falls back entirely to defaults when no fellegiSunter override is given', () => {
      const merged = mergeWithDefaults({});
      expect(merged.fellegiSunter).toEqual(DEFAULT_DEDUP_CONFIG.fellegiSunter);
    });
  });

  describe('validateFellegiSunterWeights', () => {
    it('returns no errors for the default config', () => {
      expect(
        validateFellegiSunterWeights(DEFAULT_DEDUP_CONFIG.fellegiSunter)
      ).toEqual([]);
    });

    it('flags an m outside (0,1)', () => {
      const errors = validateFellegiSunterWeights({
        fields: {
          ...DEFAULT_DEDUP_CONFIG.fellegiSunter.fields,
          email: { m: 1.5, u: 0.001 },
        },
      });
      expect(
        errors.some((e) => e.includes('fellegiSunter.fields.email.m'))
      ).toBe(true);
    });

    it('flags m <= u as an error', () => {
      const errors = validateFellegiSunterWeights({
        fields: {
          ...DEFAULT_DEDUP_CONFIG.fellegiSunter.fields,
          company: { m: 0.05, u: 0.5 },
        },
      });
      expect(
        errors.some((e) => e.includes('fellegiSunter.fields.company.m'))
      ).toBe(true);
    });

    it('is included in the full validateDeduplicationConfig pass', () => {
      const invalidConfig = {
        ...DEFAULT_DEDUP_CONFIG,
        fellegiSunter: {
          fields: {
            ...DEFAULT_DEDUP_CONFIG.fellegiSunter.fields,
            phone: { m: 0.01, u: 0.5 },
          },
        },
      };
      const errors = validateDeduplicationConfig(invalidConfig);
      expect(errors.some((e) => e.includes('fellegiSunter.fields.phone'))).toBe(
        true
      );
    });
  });
});
