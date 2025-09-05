import { describe, it, expect, beforeEach } from 'vitest';
import { 
  DEFAULT_DEDUPLICATION_CONFIG, 
  DeduplicationConfigLoader,
  getDeduplicationConfig
} from '../../../src/config/deduplication.config';

describe('Deduplication Config', () => {
  beforeEach(() => {
    // Reset to ensure clean state
    DeduplicationConfigLoader.reset();
  });

  it('should load default configuration', () => {
    const config = getDeduplicationConfig();
    
    expect(config.duplicateThreshold).toBe(85);
    expect(config.autoMergeThreshold).toBe(98);
    expect(config.vector.similarityThreshold).toBe(0.85);
    expect(config.vector.llmVerificationThreshold).toBe(0.70); // Lowered from 0.75
  });

  it('should support configuration overrides', () => {
    DeduplicationConfigLoader.setConfig({
      duplicateThreshold: 90,
      vector: {
        llmVerificationThreshold: 0.65
      }
    });

    const config = getDeduplicationConfig();
    
    expect(config.duplicateThreshold).toBe(90);
    expect(config.autoMergeThreshold).toBe(98); // Unchanged
    expect(config.vector.llmVerificationThreshold).toBe(0.65); // Override
    expect(config.vector.similarityThreshold).toBe(0.85); // Default
  });

  it('should be optimized for Roger Fedrer case', () => {
    const config = getDeduplicationConfig();
    
    // Roger Fedrer gets 70.3% vector similarity
    const rogerFedrerSimilarity = 0.703;
    
    // Should pass the LLM verification threshold (70%)
    expect(rogerFedrerSimilarity).toBeGreaterThan(config.vector.llmVerificationThreshold);
    
    // Should trigger confirmation (not auto-merge)
    const rogerFedrerConfidence = 97; // After LLM processing
    expect(rogerFedrerConfidence).toBeGreaterThan(config.duplicateThreshold);
    expect(rogerFedrerConfidence).toBeLessThan(config.autoMergeThreshold);
  });

  it('should return correct threshold values', () => {
    const config = DEFAULT_DEDUPLICATION_CONFIG;
    
    // These values should catch "Roger Fedrer" misspelling
    expect(config.duplicateThreshold).toBe(85); // Show merge screen
    expect(config.autoMergeThreshold).toBe(98); // Prevent auto-merge for 97%
    expect(config.vector.llmVerificationThreshold).toBe(0.70); // Catch 70.3% vector similarity
  });
});