/**
 * Centralized configuration for contact deduplication
 * All threshold values and settings in one place for easy tuning
 */

export interface DeduplicationConfig {
  // Core thresholds
  duplicateThreshold: number;        // Minimum confidence to show merge screen
  autoMergeThreshold: number;        // Minimum confidence for automatic merging
  
  // Vector-based deduplication
  vector: {
    enabled: boolean;
    similarityThreshold: number;     // Vector similarity for duplicate detection (0-1)
    llmVerificationThreshold: number; // Minimum similarity to consider for LLM verification
    topK: number;                    // Number of similar contacts to examine
    useLLMVerification: boolean;     // Use LLM for borderline cases
    indexAllContacts: boolean;       // Index existing contacts on startup
  };
  
  // Fuzzy string matching (fallback)
  fuzzy: {
    enabled: boolean;
    confidenceThreshold: number;     // Minimum confidence for fuzzy matching
  };
  
  // Strategy preferences
  strategy: {
    preferVector: boolean;           // Use vector-based when available
    allowFallback: boolean;          // Fall back to fuzzy matching if vector fails
  };
}

/**
 * Default deduplication configuration
 * Optimized for catching typos like "Roger Fedrer" vs "Roger Federer"
 */
export const DEFAULT_DEDUPLICATION_CONFIG: DeduplicationConfig = {
  // Core decision thresholds
  duplicateThreshold: 85,           // Show merge screen at 85%+
  autoMergeThreshold: 99.5,         // Auto-merge only at 99.5%+ (very high confidence)
  
  // Vector-based detection
  vector: {
    enabled: true,
    similarityThreshold: 0.85,      // 85% vector similarity = duplicate
    llmVerificationThreshold: 0.70, // Check candidates with 70%+ similarity (lowered to catch typos)
    topK: 10,                       // Examine top 10 similar contacts
    useLLMVerification: true,       // Use LLM for 70-85% range
    indexAllContacts: true          // Index all contacts on startup
  },
  
  // Fuzzy string matching
  fuzzy: {
    enabled: true,
    confidenceThreshold: 80         // 80%+ fuzzy match = potential duplicate
  },
  
  // Strategy configuration
  strategy: {
    preferVector: true,             // Try vector-based first
    allowFallback: true             // Fall back to fuzzy if vector doesn't find matches
  }
};

/**
 * Configuration loader with environment override support
 */
export class DeduplicationConfigLoader {
  private static instance: DeduplicationConfig | null = null;
  
  /**
   * Get the current deduplication configuration
   */
  static getConfig(): DeduplicationConfig {
    if (!this.instance) {
      this.instance = this.loadConfig();
    }
    return this.instance;
  }
  
  /**
   * Load configuration with environment variable overrides
   */
  private static loadConfig(): DeduplicationConfig {
    const config = { ...DEFAULT_DEDUPLICATION_CONFIG };
    
    // BUG FIX: Safe parsing of environment variables with validation
    if (process.env.DEDUP_DUPLICATE_THRESHOLD) {
      const parsed = parseInt(process.env.DEDUP_DUPLICATE_THRESHOLD, 10);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
        config.duplicateThreshold = parsed;
      } else {
        console.warn(`Invalid DEDUP_DUPLICATE_THRESHOLD: ${process.env.DEDUP_DUPLICATE_THRESHOLD}, using default: ${config.duplicateThreshold}`);
      }
    }
    
    if (process.env.DEDUP_AUTO_MERGE_THRESHOLD) {
      const parsed = parseInt(process.env.DEDUP_AUTO_MERGE_THRESHOLD, 10);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
        config.autoMergeThreshold = parsed;
      } else {
        console.warn(`Invalid DEDUP_AUTO_MERGE_THRESHOLD: ${process.env.DEDUP_AUTO_MERGE_THRESHOLD}, using default: ${config.autoMergeThreshold}`);
      }
    }
    
    if (process.env.DEDUP_VECTOR_LLM_THRESHOLD) {
      const parsed = parseFloat(process.env.DEDUP_VECTOR_LLM_THRESHOLD);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
        config.vector.llmVerificationThreshold = parsed;
      } else {
        console.warn(`Invalid DEDUP_VECTOR_LLM_THRESHOLD: ${process.env.DEDUP_VECTOR_LLM_THRESHOLD}, using default: ${config.vector.llmVerificationThreshold}`);
      }
    }
    
    if (process.env.DEDUP_VECTOR_SIMILARITY_THRESHOLD) {
      const parsed = parseFloat(process.env.DEDUP_VECTOR_SIMILARITY_THRESHOLD);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
        config.vector.similarityThreshold = parsed;
      } else {
        console.warn(`Invalid DEDUP_VECTOR_SIMILARITY_THRESHOLD: ${process.env.DEDUP_VECTOR_SIMILARITY_THRESHOLD}, using default: ${config.vector.similarityThreshold}`);
      }
    }
    
    return config;
  }
  
  /**
   * Reset configuration (for testing)
   */
  static reset(): void {
    this.instance = null;
  }
  
  /**
   * Override configuration (for testing)
   */
  static setConfig(config: Partial<DeduplicationConfig>): void {
    this.instance = {
      ...DEFAULT_DEDUPLICATION_CONFIG,
      ...config,
      vector: {
        ...DEFAULT_DEDUPLICATION_CONFIG.vector,
        ...config.vector
      },
      fuzzy: {
        ...DEFAULT_DEDUPLICATION_CONFIG.fuzzy,
        ...config.fuzzy
      },
      strategy: {
        ...DEFAULT_DEDUPLICATION_CONFIG.strategy,
        ...config.strategy
      }
    };
  }
}

// Export convenience function
export const getDeduplicationConfig = () => DeduplicationConfigLoader.getConfig();