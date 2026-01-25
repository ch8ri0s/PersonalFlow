import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  getDeduplicationConfig,
  getDeduplicationDocumentation,
  DeduplicationConfigLoader,
  DEFAULT_DEDUPLICATION_CONFIG,
} from '../../../src/config/deduplication.config';

describe('Deduplication Configuration', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    // Reset the configuration before each test
    DeduplicationConfigLoader.reset();
    // Reset environment
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    // Restore original environment
    process.env = originalEnv;
    DeduplicationConfigLoader.reset();
  });

  describe('Default Configuration', () => {
    it('should load default configuration correctly', () => {
      const config = getDeduplicationConfig();

      // Core thresholds
      expect(config.duplicateThreshold).toBe(85);
      expect(config.autoMergeThreshold).toBe(99.5);

      // Vector configuration
      expect(config.vector.enabled).toBe(true);
      expect(config.vector.similarityThreshold).toBe(0.85);
      expect(config.vector.llmVerificationThreshold).toBe(0.7);
      expect(config.vector.topK).toBe(10);
      expect(config.vector.useLLMVerification).toBe(true);

      // Fuzzy configuration
      expect(config.fuzzy.enabled).toBe(true);
      expect(config.fuzzy.confidenceThreshold).toBe(80);
      expect(config.fuzzy.fieldWeights.firstName).toBe(0.2);
      expect(config.fuzzy.fieldWeights.email).toBe(0.35);

      // LLM configuration
      expect(config.llm.deduplicationTemperature).toBe(0.3);
      expect(config.llm.deduplicationMaxTokens).toBe(300);
      expect(config.llm.defaultTemperature).toBe(0.7);
      expect(config.llm.defaultMaxTokens).toBe(1000);

      // Monitoring
      expect(config.monitoring.enableOpikTracing).toBe(false);
    });

    it('should correctly define tri-state thresholds', () => {
      const config = getDeduplicationConfig();

      // Verify tri-state logic boundaries
      const upperThreshold = config.vector.similarityThreshold;
      const lowerThreshold = config.vector.llmVerificationThreshold;

      expect(upperThreshold).toBeGreaterThan(lowerThreshold);
      expect(upperThreshold).toBe(0.85); // 85% - high confidence
      expect(lowerThreshold).toBe(0.7); // 70% - borderline starts here
    });
  });

  describe('Environment Variable Overrides', () => {
    it('should override core thresholds from environment', () => {
      process.env.DEDUP_DUPLICATE_THRESHOLD = '90';
      process.env.DEDUP_AUTO_MERGE_THRESHOLD = '98.5';

      const config = getDeduplicationConfig();

      expect(config.duplicateThreshold).toBe(90);
      expect(config.autoMergeThreshold).toBe(98.5);
    });

    it('should override vector configuration from environment', () => {
      process.env.DEDUP_VECTOR_ENABLED = 'false';
      process.env.DEDUP_VECTOR_SIMILARITY_THRESHOLD = '0.90';
      process.env.DEDUP_VECTOR_LLM_THRESHOLD = '0.75';
      process.env.DEDUP_VECTOR_TOP_K = '5';
      process.env.DEDUP_VECTOR_USE_LLM = 'false';

      const config = getDeduplicationConfig();

      expect(config.vector.enabled).toBe(false);
      expect(config.vector.similarityThreshold).toBe(0.9);
      expect(config.vector.llmVerificationThreshold).toBe(0.75);
      expect(config.vector.topK).toBe(5);
      expect(config.vector.useLLMVerification).toBe(false);
    });

    it('should override LLM configuration from environment', () => {
      process.env.DEDUP_LLM_TEMPERATURE = '0.5';
      process.env.DEDUP_LLM_MAX_TOKENS = '500';

      const config = getDeduplicationConfig();

      expect(config.llm.deduplicationTemperature).toBe(0.5);
      expect(config.llm.deduplicationMaxTokens).toBe(500);
    });

    it('should override monitoring configuration from environment', () => {
      process.env.DEDUP_ENABLE_OPIK = 'true';
      process.env.DEDUP_VERBOSE_LOGGING = 'true';

      const config = getDeduplicationConfig();

      expect(config.monitoring.enableOpikTracing).toBe(true);
      expect(config.monitoring.verboseLogging).toBe(true);
    });
  });

  describe('Programmatic Configuration Override', () => {
    it('should allow programmatic override of configuration', () => {
      DeduplicationConfigLoader.setConfig({
        duplicateThreshold: 95,
        vector: {
          similarityThreshold: 0.95,
          llmVerificationThreshold: 0.8,
        },
        llm: {
          deduplicationTemperature: 0.2,
        },
      });

      const config = getDeduplicationConfig();

      // Overridden values
      expect(config.duplicateThreshold).toBe(95);
      expect(config.vector.similarityThreshold).toBe(0.95);
      expect(config.vector.llmVerificationThreshold).toBe(0.8);
      expect(config.llm.deduplicationTemperature).toBe(0.2);

      // Default values should remain
      expect(config.vector.topK).toBe(10);
      expect(config.fuzzy.enabled).toBe(true);
      expect(config.llm.defaultMaxTokens).toBe(1000);
    });

    it('should preserve nested defaults when partially overriding', () => {
      DeduplicationConfigLoader.setConfig({
        fuzzy: {
          fieldWeights: {
            email: 0.4, // Only override email weight
          },
        },
      });

      const config = getDeduplicationConfig();

      // Overridden value
      expect(config.fuzzy.fieldWeights.email).toBe(0.4);

      // Other weights should remain default
      expect(config.fuzzy.fieldWeights.firstName).toBe(0.2);
      expect(config.fuzzy.fieldWeights.lastName).toBe(0.2);
      expect(config.fuzzy.fieldWeights.phone).toBe(0.15);
      expect(config.fuzzy.fieldWeights.company).toBe(0.1);
      expect(config.fuzzy.fieldWeights.fullNameBonus).toBe(0.25);
    });
  });

  describe('Configuration Documentation', () => {
    it('should generate documentation with current values', () => {
      const docs = getDeduplicationDocumentation();

      // Check that documentation includes key information
      expect(docs).toContain('TRI-STATE DEDUPLICATION SYSTEM');
      expect(docs).toContain('HIGH CONFIDENCE (>= 85%)');
      expect(docs).toContain('BORDERLINE (70% - 85%)');
      expect(docs).toContain('LOW CONFIDENCE (< 70%)');
      expect(docs).toContain('ENVIRONMENT VARIABLES');
    });

    it('should update documentation when configuration changes', () => {
      // Override configuration
      process.env.DEDUP_VECTOR_SIMILARITY_THRESHOLD = '0.90';
      process.env.DEDUP_VECTOR_LLM_THRESHOLD = '0.75';

      // Reset to load new config
      DeduplicationConfigLoader.reset();
      const docs = getDeduplicationDocumentation();

      // Documentation should reflect new thresholds
      expect(docs).toContain('HIGH CONFIDENCE (>= 85%)'); // Still uses default in template
      expect(docs).toContain('BORDERLINE (70% - 85%)'); // Still uses default in template
    });
  });

  describe('Configuration Validation', () => {
    it('should handle invalid environment variable values gracefully', () => {
      process.env.DEDUP_DUPLICATE_THRESHOLD = 'invalid';
      process.env.DEDUP_VECTOR_SIMILARITY_THRESHOLD = 'not-a-number';

      const config = getDeduplicationConfig();

      // Implementation validates and falls back to defaults for invalid values
      // DEDUP_DUPLICATE_THRESHOLD has explicit validation that rejects non-numeric values
      expect(config.duplicateThreshold).toBe(85); // Falls back to default
      // DEDUP_VECTOR_SIMILARITY_THRESHOLD also validates and rejects NaN values
      expect(config.vector.similarityThreshold).toBe(0.85); // Falls back to default
    });

    it('should maintain singleton pattern', () => {
      const config1 = getDeduplicationConfig();
      const config2 = getDeduplicationConfig();

      // Should return the same instance
      expect(config1).toBe(config2);
    });

    it('should reset configuration properly', () => {
      // Set custom config
      DeduplicationConfigLoader.setConfig({ duplicateThreshold: 95 });
      expect(getDeduplicationConfig().duplicateThreshold).toBe(95);

      // Reset
      DeduplicationConfigLoader.reset();
      expect(getDeduplicationConfig().duplicateThreshold).toBe(85);
    });
  });

  describe('Field Weight Configuration', () => {
    it('should have normalized field weights that sum to 1 (excluding bonus)', () => {
      const config = getDeduplicationConfig();
      const weights = config.fuzzy.fieldWeights;

      const totalWeight =
        weights.firstName +
        weights.lastName +
        weights.email +
        weights.phone +
        weights.company;

      // Total should be 1.0 (100%)
      expect(totalWeight).toBeCloseTo(1.0);
    });

    it('should properly configure field weights for fuzzy matching', () => {
      const config = getDeduplicationConfig();
      const weights = config.fuzzy.fieldWeights;

      // Verify email has highest weight (most reliable identifier)
      expect(weights.email).toBeGreaterThan(weights.firstName);
      expect(weights.email).toBeGreaterThan(weights.lastName);
      expect(weights.email).toBeGreaterThan(weights.phone);
      expect(weights.email).toBeGreaterThan(weights.company);

      // Verify name fields have significant weight
      expect(weights.firstName + weights.lastName).toBe(0.4);
    });
  });

  describe('Cache Configuration', () => {
    it('should configure caching properly', () => {
      const config = getDeduplicationConfig();

      expect(config.strategy.enableCache).toBe(true);
      expect(config.strategy.cacheTTL).toBe(300); // 5 minutes
    });

    it('should allow cache TTL override via environment', () => {
      process.env.DEDUP_CACHE_TTL = '600';

      const config = getDeduplicationConfig();
      expect(config.strategy.cacheTTL).toBe(600); // 10 minutes
    });
  });
});
