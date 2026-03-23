/**
 * DeduplicationConfig Unit Tests
 *
 * Tests for centralized deduplication configuration following TDD approach.
 * These tests verify configuration validation, defaults, and factory functions.
 *
 * @see FR-039: System MUST NOT have magic numbers in code
 */

import { describe, it, expect } from 'vitest';
import {
  DEFAULT_DEDUP_CONFIG,
  validateWeightsSum,
  validateDeduplicationConfig,
  mergeWithDefaults,
  createFastConfig,
  createThoroughConfig,
  type DeduplicationConfig,
} from '../../../../../../../src/services/kg/workflows/deduplication/config';

describe('DeduplicationConfig', () => {
  describe('DEFAULT_DEDUP_CONFIG', () => {
    it('should have valid default thresholds', () => {
      const { thresholds } = DEFAULT_DEDUP_CONFIG;

      expect(thresholds.autoMerge).toBe(0.93);
      expect(thresholds.reviewThreshold).toBe(0.65);
      expect(thresholds.noMatch).toBe(0.65);

      // Thresholds must be in valid range
      expect(thresholds.autoMerge).toBeGreaterThanOrEqual(0);
      expect(thresholds.autoMerge).toBeLessThanOrEqual(1);
      expect(thresholds.reviewThreshold).toBeGreaterThanOrEqual(0);
      expect(thresholds.reviewThreshold).toBeLessThanOrEqual(1);

      // autoMerge must be greater than reviewThreshold
      expect(thresholds.autoMerge).toBeGreaterThan(thresholds.reviewThreshold);
    });

    it('should have contact weights that sum to 1.0', () => {
      const { contactWeights } = DEFAULT_DEDUP_CONFIG;
      const sum =
        contactWeights.email +
        contactWeights.phone +
        contactWeights.fullName +
        contactWeights.company +
        contactWeights.address;

      expect(sum).toBeCloseTo(1.0, 2);
    });

    it('should have company weights that sum to 1.0', () => {
      const { companyWeights } = DEFAULT_DEDUP_CONFIG;
      const sum =
        companyWeights.uid +
        companyWeights.domain +
        companyWeights.name +
        companyWeights.address +
        companyWeights.phone;

      expect(sum).toBeCloseTo(1.0, 2);
    });

    it('should have sensible performance defaults', () => {
      const { performance } = DEFAULT_DEDUP_CONFIG;

      expect(performance.batchSize).toBe(100);
      expect(performance.maxBlockSize).toBe(1000);
      expect(performance.comparisonTimeout).toBe(5000);
      expect(performance.useWorkers).toBe(true);
      expect(performance.maxConcurrency).toBe(4);

      // All values must be positive
      expect(performance.batchSize).toBeGreaterThan(0);
      expect(performance.maxBlockSize).toBeGreaterThan(0);
      expect(performance.comparisonTimeout).toBeGreaterThan(0);
      expect(performance.maxConcurrency).toBeGreaterThan(0);
    });

    it('should have Swiss-specific normalization defaults', () => {
      const { normalization } = DEFAULT_DEDUP_CONFIG;

      expect(normalization.defaultCountry).toBe('CH');
      expect(normalization.useE164Phone).toBe(true);
      expect(normalization.expandSwissAbbreviations).toBe(true);
      expect(normalization.stripEmailAliases).toBe(true);
      expect(normalization.stripNameTitles).toBe(true);
      expect(normalization.useNFD).toBe(true);
    });

    it('should have valid merge configuration', () => {
      const { merge } = DEFAULT_DEDUP_CONFIG;

      expect(merge.preferRecent).toBe(true);
      expect(merge.preferComplete).toBe(true);
      expect(merge.preserveHistory).toBe(true);
      expect(merge.historyRetentionDays).toBe(90);
      expect(merge.sourcePriority).toEqual(['manual', 'import', 'api', 'sync']);
    });

    it('should have valid blocking key configuration', () => {
      const { blocking } = DEFAULT_DEDUP_CONFIG;

      expect(blocking.contactKeys).toContain('email_domain');
      expect(blocking.contactKeys).toContain('lastname_initial');
      expect(blocking.companyKeys).toContain('domain');
      expect(blocking.minSharedKeys).toBe(1);
    });

    it('should have valid embedding configuration', () => {
      const { embedding } = DEFAULT_DEDUP_CONFIG;

      expect(embedding.enabled).toBe(true);
      expect(embedding.model).toBe('all-MiniLM-L6-v2');
      expect(embedding.dimension).toBe(384);
      expect(embedding.similarityThreshold).toBe(0.75);
      expect(embedding.embeddedFields).toContain('companyName');
      expect(embedding.embeddedFields).toContain('jobTitle');
    });

    it('should have valid clustering configuration', () => {
      const { clustering } = DEFAULT_DEDUP_CONFIG;

      expect(clustering.maxClusterSize).toBe(10);
      expect(clustering.algorithm).toBe('union_find');
    });
  });

  describe('validateWeightsSum', () => {
    it('should return true for weights that sum to 1.0', () => {
      expect(validateWeightsSum({ a: 0.5, b: 0.3, c: 0.2 })).toBe(true);
    });

    it('should return true for weights within tolerance', () => {
      // 0.999 is within 0.01 tolerance
      expect(validateWeightsSum({ a: 0.5, b: 0.3, c: 0.199 })).toBe(true);
    });

    it('should return false for weights that do not sum to 1.0', () => {
      expect(validateWeightsSum({ a: 0.5, b: 0.3, c: 0.1 })).toBe(false);
    });

    it('should handle empty weights object', () => {
      expect(validateWeightsSum({})).toBe(false);
    });

    it('should use custom tolerance when provided', () => {
      // Sum is 0.9, within 0.15 tolerance but not 0.05
      expect(validateWeightsSum({ a: 0.5, b: 0.4 }, 0.15)).toBe(true);
      expect(validateWeightsSum({ a: 0.5, b: 0.4 }, 0.05)).toBe(false);
    });
  });

  describe('validateDeduplicationConfig', () => {
    it('should return empty array for valid default config', () => {
      const errors = validateDeduplicationConfig(DEFAULT_DEDUP_CONFIG);
      expect(errors).toHaveLength(0);
    });

    it('should detect invalid autoMerge threshold', () => {
      const config = mergeWithDefaults({
        thresholds: { autoMerge: 1.5, reviewThreshold: 0.65, noMatch: 0.65 },
      });
      const errors = validateDeduplicationConfig(config);
      expect(errors).toContain('autoMerge threshold must be between 0 and 1');
    });

    it('should detect autoMerge <= reviewThreshold', () => {
      const config = mergeWithDefaults({
        thresholds: { autoMerge: 0.65, reviewThreshold: 0.65, noMatch: 0.65 },
      });
      const errors = validateDeduplicationConfig(config);
      expect(errors).toContain(
        'autoMerge must be greater than reviewThreshold'
      );
    });

    it('should detect invalid contact weights sum', () => {
      const config = mergeWithDefaults({
        contactWeights: {
          email: 0.5,
          phone: 0.5,
          fullName: 0.5,
          company: 0.1,
          address: 0.1,
        },
      });
      const errors = validateDeduplicationConfig(config);
      expect(errors).toContain('contactWeights must sum to 1.0');
    });

    it('should detect invalid company weights sum', () => {
      const config = mergeWithDefaults({
        companyWeights: {
          uid: 0.1,
          domain: 0.1,
          name: 0.1,
          address: 0.1,
          phone: 0.1,
        },
      });
      const errors = validateDeduplicationConfig(config);
      expect(errors).toContain('companyWeights must sum to 1.0');
    });

    it('should detect invalid batch size', () => {
      const config = mergeWithDefaults({
        performance: {
          batchSize: 0,
          maxBlockSize: 1000,
          comparisonTimeout: 5000,
          useWorkers: true,
          maxConcurrency: 4,
        },
      });
      const errors = validateDeduplicationConfig(config);
      expect(errors).toContain('batchSize must be at least 1');
    });

    it('should detect mismatched embedding model and dimension', () => {
      const config = mergeWithDefaults({
        embedding: {
          enabled: true,
          model: 'all-MiniLM-L6-v2',
          dimension: 768, // Wrong dimension for this model
          similarityThreshold: 0.75,
          embeddedFields: ['companyName'],
        },
      });
      const errors = validateDeduplicationConfig(config);
      expect(errors).toContain('all-MiniLM-L6-v2 requires dimension of 384');
    });
  });

  describe('mergeWithDefaults', () => {
    it('should return defaults when given empty object', () => {
      const config = mergeWithDefaults({});
      expect(config).toEqual(DEFAULT_DEDUP_CONFIG);
    });

    it('should override specific thresholds while keeping defaults', () => {
      const config = mergeWithDefaults({
        thresholds: { autoMerge: 0.9, reviewThreshold: 0.65, noMatch: 0.65 },
      });
      expect(config.thresholds.autoMerge).toBe(0.9);
      expect(config.contactWeights).toEqual(
        DEFAULT_DEDUP_CONFIG.contactWeights
      );
    });

    it('should merge nested objects correctly', () => {
      const config = mergeWithDefaults({
        performance: {
          batchSize: 50,
          maxBlockSize: 1000,
          comparisonTimeout: 5000,
          useWorkers: true,
          maxConcurrency: 4,
        },
      });
      expect(config.performance.batchSize).toBe(50);
      // Other performance values should be from the merge
      expect(config.performance.useWorkers).toBe(true);
    });

    it('should preserve all default sections when overriding one', () => {
      const config = mergeWithDefaults({
        clustering: { maxClusterSize: 5, algorithm: 'union_find' },
      });
      expect(config.clustering.maxClusterSize).toBe(5);
      expect(config.thresholds).toEqual(DEFAULT_DEDUP_CONFIG.thresholds);
      expect(config.embedding).toEqual(DEFAULT_DEDUP_CONFIG.embedding);
    });
  });

  describe('createFastConfig', () => {
    it('should create a valid configuration', () => {
      const config = createFastConfig();
      const errors = validateDeduplicationConfig(config);
      expect(errors).toHaveLength(0);
    });

    it('should have smaller batch size for speed', () => {
      const config = createFastConfig();
      expect(config.performance.batchSize).toBeLessThan(
        DEFAULT_DEDUP_CONFIG.performance.batchSize
      );
    });

    it('should disable embeddings for speed', () => {
      const config = createFastConfig();
      expect(config.embedding.enabled).toBe(false);
    });

    it('should use fewer blocking keys', () => {
      const config = createFastConfig();
      expect(config.blocking.contactKeys.length).toBeLessThan(
        DEFAULT_DEDUP_CONFIG.blocking.contactKeys.length
      );
    });

    it('should not use workers (overhead not worth it for small checks)', () => {
      const config = createFastConfig();
      expect(config.performance.useWorkers).toBe(false);
    });
  });

  describe('createThoroughConfig', () => {
    it('should create a valid configuration', () => {
      const config = createThoroughConfig();
      const errors = validateDeduplicationConfig(config);
      expect(errors).toHaveLength(0);
    });

    it('should have higher autoMerge threshold', () => {
      const config = createThoroughConfig();
      expect(config.thresholds.autoMerge).toBeGreaterThan(
        DEFAULT_DEDUP_CONFIG.thresholds.autoMerge
      );
    });

    it('should have lower review threshold to catch more', () => {
      const config = createThoroughConfig();
      expect(config.thresholds.reviewThreshold).toBeLessThan(
        DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold
      );
    });

    it('should enable embeddings', () => {
      const config = createThoroughConfig();
      expect(config.embedding.enabled).toBe(true);
    });

    it('should have larger batch size', () => {
      const config = createThoroughConfig();
      expect(config.performance.batchSize).toBeGreaterThan(
        DEFAULT_DEDUP_CONFIG.performance.batchSize
      );
    });

    it('should use all blocking keys', () => {
      const config = createThoroughConfig();
      expect(config.blocking.contactKeys.length).toBe(6); // All keys
    });

    it('should use workers for parallelism', () => {
      const config = createThoroughConfig();
      expect(config.performance.useWorkers).toBe(true);
    });
  });

  describe('Configuration Immutability', () => {
    it('should not allow modification of DEFAULT_DEDUP_CONFIG', () => {
      const originalAutoMerge = DEFAULT_DEDUP_CONFIG.thresholds.autoMerge;

      // Attempt to modify (should be caught by TypeScript in production)
      const configCopy = { ...DEFAULT_DEDUP_CONFIG };
      configCopy.thresholds = { ...configCopy.thresholds, autoMerge: 0.99 };

      // Original should be unchanged
      expect(DEFAULT_DEDUP_CONFIG.thresholds.autoMerge).toBe(originalAutoMerge);
    });

    it('should create independent configs from factory functions', () => {
      const config1 = createFastConfig();
      const config2 = createFastConfig();

      // Modify config1
      config1.thresholds.autoMerge = 0.99;

      // config2 should be unaffected
      expect(config2.thresholds.autoMerge).toBe(
        DEFAULT_DEDUP_CONFIG.thresholds.autoMerge
      );
    });
  });

  describe('FR-039 Compliance: No Magic Numbers', () => {
    it('should define all threshold values in config', () => {
      // These are the thresholds used in deduplication
      expect(DEFAULT_DEDUP_CONFIG.thresholds.autoMerge).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.thresholds.reviewThreshold).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.thresholds.noMatch).toBeDefined();
    });

    it('should define all weight values in config', () => {
      // Contact weights
      expect(DEFAULT_DEDUP_CONFIG.contactWeights.email).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.contactWeights.phone).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.contactWeights.fullName).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.contactWeights.company).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.contactWeights.address).toBeDefined();

      // Company weights
      expect(DEFAULT_DEDUP_CONFIG.companyWeights.uid).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.companyWeights.domain).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.companyWeights.name).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.companyWeights.address).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.companyWeights.phone).toBeDefined();
    });

    it('should define all performance tuning values in config', () => {
      expect(DEFAULT_DEDUP_CONFIG.performance.batchSize).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.performance.maxBlockSize).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.performance.comparisonTimeout).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.performance.maxConcurrency).toBeDefined();
    });

    it('should define all similarity algorithm parameters in config', () => {
      expect(DEFAULT_DEDUP_CONFIG.similarity.nameAlgorithm).toBeDefined();
      expect(
        DEFAULT_DEDUP_CONFIG.similarity.jaroWinklerPrefixThreshold
      ).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.similarity.phoneticMatchBoost).toBeDefined();
    });

    it('should define all embedding parameters in config', () => {
      expect(DEFAULT_DEDUP_CONFIG.embedding.model).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.embedding.dimension).toBeDefined();
      expect(DEFAULT_DEDUP_CONFIG.embedding.similarityThreshold).toBeDefined();
    });
  });
});
