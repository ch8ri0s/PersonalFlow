import { describe, it, expect, beforeEach } from 'vitest';
import {
  DeduplicationConfigLoader,
  getDeduplicationConfig,
} from '../../../src/config/deduplication.config';

describe('Deduplication Config', () => {
  beforeEach(() => {
    // Reset to ensure clean state
    DeduplicationConfigLoader.reset();
  });

  it('should support configuration overrides', () => {
    DeduplicationConfigLoader.setConfig({
      duplicateThreshold: 90,
      vector: {
        llmVerificationThreshold: 0.65,
      },
    });

    const config = getDeduplicationConfig();

    expect(config.duplicateThreshold).toBe(90);
    expect(config.autoMergeThreshold).toBe(99.5); // Unchanged
    expect(config.vector.llmVerificationThreshold).toBe(0.65); // Override
    expect(config.vector.similarityThreshold).toBe(0.85); // Default
  });
});
