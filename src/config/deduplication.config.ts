// SPDX-License-Identifier: EUPL-1.2
/**
 * Vector / LLM tri-state decision thresholds for DuplicateDecisionEngine and
 * `contact:getDeduplicationConfig` IPC.
 *
 * NOT the KG pipeline SoT. Canonical auto-merge / review thresholds (0.93 /
 * 0.65) live in
 * `src/services/kg/workflows/deduplication/config/` (DEFAULT_DEDUP_CONFIG).
 * Do not copy magic numbers between these files without an explicit migration.
 *
 * @module DeduplicationConfig
 * @description Tri-state bands for the older vector+LLM decision path:
 * - HIGH CONFIDENCE (>= upperThreshold): Direct match, no LLM verification needed
 * - BORDERLINE (lowerThreshold to upperThreshold): LLM verification for accuracy
 * - LOW CONFIDENCE (< lowerThreshold): No duplicate detected
 */

import { logger } from '../utils/logger';

export interface DeduplicationConfig {
  // ============================================================================
  // CORE DEDUPLICATION THRESHOLDS
  // ============================================================================

  /**
   * Minimum confidence (%) to show the merge/duplicate screen
   * When a potential duplicate reaches this threshold, user is prompted
   * @default 85
   */
  duplicateThreshold: number;

  /**
   * Minimum confidence (%) for automatic merging without user confirmation
   * Only exact or near-exact matches should auto-merge
   * @default 99.5
   */
  autoMergeThreshold: number;

  // ============================================================================
  // VECTOR-BASED DEDUPLICATION (PRIMARY METHOD)
  // ============================================================================

  vector: {
    /**
     * Enable/disable vector-based deduplication
     * @default true
     */
    enabled: boolean;

    /**
     * Upper threshold for vector similarity (0-1 scale)
     * Matches above this are considered duplicates without LLM verification
     * @default 0.85 (85%)
     */
    similarityThreshold: number;

    /**
     * Lower threshold for LLM verification (0-1 scale)
     * Matches between this and similarityThreshold trigger LLM verification
     * This creates the "borderline" zone for uncertain matches
     * @default 0.70 (70%)
     */
    llmVerificationThreshold: number;

    /**
     * Number of similar contacts to retrieve from vector search
     * @default 10
     */
    topK: number;

    /**
     * Enable LLM verification for borderline cases
     * When true, uses AI to verify uncertain matches (70-85% similarity)
     * @default true
     */
    useLLMVerification: boolean;

    /**
     * Index all existing contacts on service startup
     * @default true
     */
    indexAllContacts: boolean;
  };

  // ============================================================================
  // FUZZY STRING MATCHING (FALLBACK METHOD)
  // ============================================================================

  fuzzy: {
    /**
     * Enable/disable fuzzy string matching as fallback
     * @default true
     */
    enabled: boolean;

    /**
     * Minimum confidence (%) for fuzzy string matching
     * @default 80
     */
    confidenceThreshold: number;

    /**
     * Weights for different fields in fuzzy matching
     */
    fieldWeights: {
      firstName: number; // Weight for first name similarity
      lastName: number; // Weight for last name similarity
      email: number; // Weight for email similarity
      phone: number; // Weight for phone similarity
      company: number; // Weight for company similarity
      fullNameBonus: number; // Bonus for identical full names
    };
  };

  // ============================================================================
  // LLM CONFIGURATION FOR DEDUPLICATION
  // ============================================================================

  llm: {
    /**
     * Temperature for LLM deduplication decisions (0-1)
     * Lower = more deterministic, Higher = more creative
     * @default 0.3
     */
    deduplicationTemperature: number;

    /**
     * Maximum tokens for LLM deduplication response
     * @default 300
     */
    deduplicationMaxTokens: number;

    /**
     * Temperature for general AI operations
     * @default 0.7
     */
    defaultTemperature: number;

    /**
     * Maximum tokens for general AI operations
     * @default 1000
     */
    defaultMaxTokens: number;
  };

  // ============================================================================
  // STRATEGY CONFIGURATION
  // ============================================================================

  strategy: {
    /**
     * Prefer vector-based deduplication when available
     * @default true
     */
    preferVector: boolean;

    /**
     * Allow fallback to fuzzy matching if vector search fails
     * @default true
     */
    allowFallback: boolean;

    /**
     * Cache deduplication results for performance
     * @default true
     */
    enableCache: boolean;

    /**
     * Cache TTL in seconds
     * @default 300 (5 minutes)
     */
    cacheTTL: number;
  };

  // ============================================================================
  // MONITORING & TELEMETRY
  // ============================================================================

  monitoring: {
    /**
     * Enable Opik tracing for LLM operations
     * @default false (privacy-first)
     */
    enableOpikTracing: boolean;

    /**
     * Log detailed deduplication decisions
     * @default false
     */
    verboseLogging: boolean;
  };
}

/**
 * Default deduplication configuration
 * Optimized for catching typos and near-duplicates like "Roger Fedrer" vs "Roger Federer"
 */
export const DEFAULT_DEDUPLICATION_CONFIG: DeduplicationConfig = {
  // Core decision thresholds
  duplicateThreshold: 85, // Show merge screen at 85%+
  autoMergeThreshold: 99.5, // Auto-merge only at 99.5%+ (very high confidence)

  // Vector-based detection (primary method)
  vector: {
    enabled: true,
    similarityThreshold: 0.85, // 85% vector similarity = high confidence duplicate
    llmVerificationThreshold: 0.7, // 70-85% = borderline, needs LLM verification
    topK: 10, // Examine top 10 similar contacts
    useLLMVerification: true, // Use LLM for borderline cases
    indexAllContacts: true, // Index all contacts on startup
  },

  // Fuzzy string matching (fallback method)
  fuzzy: {
    enabled: true,
    confidenceThreshold: 80, // 80%+ fuzzy match = potential duplicate
    fieldWeights: {
      firstName: 0.2, // 20% weight
      lastName: 0.2, // 20% weight
      email: 0.35, // 35% weight (most reliable identifier)
      phone: 0.15, // 15% weight
      company: 0.1, // 10% weight
      fullNameBonus: 0.25, // 25% bonus for exact full name match (not part of base 100%)
    },
  },

  // LLM configuration
  llm: {
    deduplicationTemperature: 0.3, // Low temperature for consistent decisions
    deduplicationMaxTokens: 300, // Enough for structured response
    defaultTemperature: 0.7, // Balanced for general use
    defaultMaxTokens: 1000, // Standard limit for most operations
  },

  // Strategy configuration
  strategy: {
    preferVector: true, // Try vector-based first
    allowFallback: true, // Fall back to fuzzy if vector fails
    enableCache: true, // Cache results for performance
    cacheTTL: 300, // 5 minute cache
  },

  // Monitoring & telemetry
  monitoring: {
    enableOpikTracing: false, // Privacy-first: disabled by default
    verboseLogging: false, // Minimal logging by default
  },
};

/**
 * Configuration loader with environment override support
 * Allows fine-tuning via environment variables without code changes
 */
export class DeduplicationConfigLoader {
  private static instance: DeduplicationConfig | null = null;

  /**
   * Get the current deduplication configuration
   * @returns {DeduplicationConfig} The active configuration
   */
  static getConfig(): DeduplicationConfig {
    if (!this.instance) {
      this.instance = this.loadConfig();
    }
    return this.instance;
  }

  /**
   * Load configuration with environment variable overrides
   * Environment variables take precedence over defaults
   */
  // eslint-disable-next-line complexity, sonarjs/cognitive-complexity -- Configuration loading requires checking many environment variables
  private static loadConfig(): DeduplicationConfig {
    const config = JSON.parse(JSON.stringify(DEFAULT_DEDUPLICATION_CONFIG));

    // ========== Core Thresholds ==========

    if (process.env.DEDUP_DUPLICATE_THRESHOLD) {
      const parsed = parseInt(process.env.DEDUP_DUPLICATE_THRESHOLD, 10);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 100) {
        config.duplicateThreshold = parsed;
      } else {
        logger.warn(
          `Invalid DEDUP_DUPLICATE_THRESHOLD: ${process.env.DEDUP_DUPLICATE_THRESHOLD}, using default: ${config.duplicateThreshold}`
        );
      }
    }

    if (process.env.DEDUP_AUTO_MERGE_THRESHOLD) {
      config.autoMergeThreshold = parseFloat(
        process.env.DEDUP_AUTO_MERGE_THRESHOLD
      );
    }

    if (process.env.DEDUP_VECTOR_ENABLED !== undefined) {
      config.vector.enabled = process.env.DEDUP_VECTOR_ENABLED === 'true';
    }

    if (process.env.DEDUP_VECTOR_SIMILARITY_THRESHOLD) {
      const parsed = parseFloat(process.env.DEDUP_VECTOR_SIMILARITY_THRESHOLD);
      if (!isNaN(parsed) && parsed >= 0 && parsed <= 1) {
        config.vector.similarityThreshold = parsed;
      } else {
        logger.warn(
          `Invalid DEDUP_VECTOR_SIMILARITY_THRESHOLD: ${process.env.DEDUP_VECTOR_SIMILARITY_THRESHOLD}, using default: ${config.vector.similarityThreshold}`
        );
      }
    }

    if (process.env.DEDUP_VECTOR_LLM_THRESHOLD) {
      config.vector.llmVerificationThreshold = parseFloat(
        process.env.DEDUP_VECTOR_LLM_THRESHOLD
      );
    }

    if (process.env.DEDUP_VECTOR_TOP_K) {
      config.vector.topK = parseInt(process.env.DEDUP_VECTOR_TOP_K, 10);
    }

    if (process.env.DEDUP_VECTOR_USE_LLM !== undefined) {
      config.vector.useLLMVerification =
        process.env.DEDUP_VECTOR_USE_LLM === 'true';
    }

    // ========== Fuzzy Configuration ==========
    if (process.env.DEDUP_FUZZY_ENABLED !== undefined) {
      config.fuzzy.enabled = process.env.DEDUP_FUZZY_ENABLED === 'true';
    }

    if (process.env.DEDUP_FUZZY_THRESHOLD) {
      config.fuzzy.confidenceThreshold = parseInt(
        process.env.DEDUP_FUZZY_THRESHOLD,
        10
      );
    }

    // ========== LLM Configuration ==========
    if (process.env.DEDUP_LLM_TEMPERATURE) {
      config.llm.deduplicationTemperature = parseFloat(
        process.env.DEDUP_LLM_TEMPERATURE
      );
    }

    if (process.env.DEDUP_LLM_MAX_TOKENS) {
      config.llm.deduplicationMaxTokens = parseInt(
        process.env.DEDUP_LLM_MAX_TOKENS,
        10
      );
    }

    // ========== Strategy Configuration ==========
    if (process.env.DEDUP_PREFER_VECTOR !== undefined) {
      config.strategy.preferVector = process.env.DEDUP_PREFER_VECTOR === 'true';
    }

    if (process.env.DEDUP_ALLOW_FALLBACK !== undefined) {
      config.strategy.allowFallback =
        process.env.DEDUP_ALLOW_FALLBACK === 'true';
    }

    if (process.env.DEDUP_CACHE_TTL) {
      config.strategy.cacheTTL = parseInt(process.env.DEDUP_CACHE_TTL, 10);
    }

    // ========== Monitoring Configuration ==========
    if (process.env.DEDUP_ENABLE_OPIK !== undefined) {
      config.monitoring.enableOpikTracing =
        process.env.DEDUP_ENABLE_OPIK === 'true';
    }

    if (process.env.DEDUP_VERBOSE_LOGGING !== undefined) {
      config.monitoring.verboseLogging =
        process.env.DEDUP_VERBOSE_LOGGING === 'true';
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
   * @param {Partial<DeduplicationConfig>} config - Configuration overrides
   */
  static setConfig(config: Partial<DeduplicationConfig>): void {
    this.instance = {
      ...DEFAULT_DEDUPLICATION_CONFIG,
      ...config,
      vector: {
        ...DEFAULT_DEDUPLICATION_CONFIG.vector,
        ...(config.vector || {}),
      },
      fuzzy: {
        ...DEFAULT_DEDUPLICATION_CONFIG.fuzzy,
        ...(config.fuzzy || {}),
        fieldWeights: {
          ...DEFAULT_DEDUPLICATION_CONFIG.fuzzy.fieldWeights,
          ...(config.fuzzy?.fieldWeights || {}),
        },
      },
      llm: {
        ...DEFAULT_DEDUPLICATION_CONFIG.llm,
        ...(config.llm || {}),
      },
      strategy: {
        ...DEFAULT_DEDUPLICATION_CONFIG.strategy,
        ...(config.strategy || {}),
      },
      monitoring: {
        ...DEFAULT_DEDUPLICATION_CONFIG.monitoring,
        ...(config.monitoring || {}),
      },
    };
  }

  /**
   * Get configuration documentation
   * @returns {string} Human-readable configuration documentation
   */
  static getDocumentation(): string {
    return `
DEDUPLICATION CONFIGURATION GUIDE
==================================

TRI-STATE DEDUPLICATION SYSTEM:
-------------------------------
1. HIGH CONFIDENCE (>= ${DEFAULT_DEDUPLICATION_CONFIG.vector.similarityThreshold * 100}%)
   - Direct match, no LLM verification needed
   - Immediately shows merge screen

2. BORDERLINE (${DEFAULT_DEDUPLICATION_CONFIG.vector.llmVerificationThreshold * 100}% - ${DEFAULT_DEDUPLICATION_CONFIG.vector.similarityThreshold * 100}%)
   - Uncertain match, requires LLM verification
   - AI analyzes for typos, nicknames, variations

3. LOW CONFIDENCE (< ${DEFAULT_DEDUPLICATION_CONFIG.vector.llmVerificationThreshold * 100}%)
   - No duplicate detected
   - Contact proceeds with creation

ENVIRONMENT VARIABLES:
----------------------
Core Thresholds:
  DEDUP_DUPLICATE_THRESHOLD        (default: ${DEFAULT_DEDUPLICATION_CONFIG.duplicateThreshold})
  DEDUP_AUTO_MERGE_THRESHOLD       (default: ${DEFAULT_DEDUPLICATION_CONFIG.autoMergeThreshold})

Vector Configuration:
  DEDUP_VECTOR_ENABLED             (default: ${DEFAULT_DEDUPLICATION_CONFIG.vector.enabled})
  DEDUP_VECTOR_SIMILARITY_THRESHOLD (default: ${DEFAULT_DEDUPLICATION_CONFIG.vector.similarityThreshold})
  DEDUP_VECTOR_LLM_THRESHOLD       (default: ${DEFAULT_DEDUPLICATION_CONFIG.vector.llmVerificationThreshold})
  DEDUP_VECTOR_TOP_K               (default: ${DEFAULT_DEDUPLICATION_CONFIG.vector.topK})
  DEDUP_VECTOR_USE_LLM             (default: ${DEFAULT_DEDUPLICATION_CONFIG.vector.useLLMVerification})

Fuzzy Matching:
  DEDUP_FUZZY_ENABLED              (default: ${DEFAULT_DEDUPLICATION_CONFIG.fuzzy.enabled})
  DEDUP_FUZZY_THRESHOLD            (default: ${DEFAULT_DEDUPLICATION_CONFIG.fuzzy.confidenceThreshold})

LLM Configuration:
  DEDUP_LLM_TEMPERATURE            (default: ${DEFAULT_DEDUPLICATION_CONFIG.llm.deduplicationTemperature})
  DEDUP_LLM_MAX_TOKENS             (default: ${DEFAULT_DEDUPLICATION_CONFIG.llm.deduplicationMaxTokens})

Strategy:
  DEDUP_PREFER_VECTOR              (default: ${DEFAULT_DEDUPLICATION_CONFIG.strategy.preferVector})
  DEDUP_ALLOW_FALLBACK             (default: ${DEFAULT_DEDUPLICATION_CONFIG.strategy.allowFallback})
  DEDUP_CACHE_TTL                  (default: ${DEFAULT_DEDUPLICATION_CONFIG.strategy.cacheTTL}s)

Monitoring:
  DEDUP_ENABLE_OPIK                (default: ${DEFAULT_DEDUPLICATION_CONFIG.monitoring.enableOpikTracing})
  DEDUP_VERBOSE_LOGGING            (default: ${DEFAULT_DEDUPLICATION_CONFIG.monitoring.verboseLogging})
`;
  }
}

// Export convenience function
export const getDeduplicationConfig = () =>
  DeduplicationConfigLoader.getConfig();

// Export documentation function
export const getDeduplicationDocumentation = () =>
  DeduplicationConfigLoader.getDocumentation();
