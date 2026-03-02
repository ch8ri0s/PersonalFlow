// SPDX-License-Identifier: EUPL-1.2
/**
 * Deduplication Configuration
 *
 * Centralized configuration for the deduplication system.
 * Per-entity-type thresholds, weights, and settings.
 *
 * This file provides the default configuration that can be overridden
 * at runtime or through environment variables.
 */

import type { DeduplicationServiceConfig } from '../services/kg/workflows/deduplication/DeduplicationService';

/**
 * Contact deduplication field weights
 *
 * These weights determine the importance of each field when calculating
 * similarity scores for contacts.
 *
 * Rules:
 * - All weights must sum to 1.0
 * - Higher weight = more important for duplicate detection
 * - Adjust based on data quality and business requirements
 */
export const CONTACT_FIELD_WEIGHTS = {
  email: 0.35, // Email is strong indicator
  phone: 0.25, // Phone is strong indicator
  first_name: 0.15, // Names can vary (nicknames)
  last_name: 0.15, // Last names are more stable
  company: 0.1, // Company context helps
};

/**
 * Company deduplication field weights
 *
 * These weights determine the importance of each field when calculating
 * similarity scores for companies.
 */
export const COMPANY_FIELD_WEIGHTS = {
  domain: 0.5, // Domain is strongest indicator
  name: 0.4, // Company name (normalized)
  website: 0.1, // Full website URL
};

/**
 * Deduplication thresholds
 *
 * These thresholds determine when entities are considered duplicates.
 *
 * Threshold ranges:
 * - 1.0 = Exact match only
 * - 0.9-0.95 = Very high confidence (auto-merge safe)
 * - 0.8-0.89 = High confidence (manual review recommended)
 * - 0.7-0.79 = Medium confidence (likely duplicates)
 * - 0.5-0.69 = Low confidence (possible duplicates)
 * - < 0.5 = Very low confidence (probably not duplicates)
 */
export const DEDUPLICATION_THRESHOLDS = {
  /** Contact duplicate threshold */
  contact: 0.8,

  /** Company duplicate threshold (higher due to less data variance) */
  company: 0.85,

  /** Global fallback threshold */
  default: 0.8,
};

/**
 * Performance settings
 */
export const PERFORMANCE_SETTINGS = {
  /** Enable blocking optimization (reduces O(n²) to O(n×k)) */
  useBlocking: true,

  /** Maximum candidates to evaluate per entity */
  maxCandidates: 1000,

  /** Enable event emission for monitoring */
  enableEvents: true,
};

/**
 * Default deduplication service configuration
 *
 * This is the production configuration used by DeduplicationService.
 * Can be overridden when initializing the service.
 */
export const DEFAULT_DEDUPLICATION_CONFIG: DeduplicationServiceConfig = {
  entityConfigs: {
    Contact: {
      defaultThreshold: DEDUPLICATION_THRESHOLDS.contact,
      useBlocking: PERFORMANCE_SETTINGS.useBlocking,
      fieldWeights: CONTACT_FIELD_WEIGHTS,
      maxCandidates: PERFORMANCE_SETTINGS.maxCandidates,
    },
    Company: {
      defaultThreshold: DEDUPLICATION_THRESHOLDS.company,
      useBlocking: PERFORMANCE_SETTINGS.useBlocking,
      fieldWeights: COMPANY_FIELD_WEIGHTS,
      maxCandidates: PERFORMANCE_SETTINGS.maxCandidates,
    },
  },
  globalDefaultThreshold: DEDUPLICATION_THRESHOLDS.default,
  enableEvents: PERFORMANCE_SETTINGS.enableEvents,
};

/**
 * Environment-based configuration overrides
 *
 * Allows runtime configuration via environment variables:
 * - DEDUP_CONTACT_THRESHOLD=0.85
 * - DEDUP_COMPANY_THRESHOLD=0.90
 * - DEDUP_USE_BLOCKING=false
 * - DEDUP_MAX_CANDIDATES=500
 */
export function getDeduplicationConfig(): DeduplicationServiceConfig {
  const config = { ...DEFAULT_DEDUPLICATION_CONFIG };

  // Contact threshold override
  if (process.env.DEDUP_CONTACT_THRESHOLD) {
    const threshold = parseFloat(process.env.DEDUP_CONTACT_THRESHOLD);
    if (threshold >= 0 && threshold <= 1) {
      config.entityConfigs.Contact.defaultThreshold = threshold;
    }
  }

  // Company threshold override
  if (process.env.DEDUP_COMPANY_THRESHOLD) {
    const threshold = parseFloat(process.env.DEDUP_COMPANY_THRESHOLD);
    if (threshold >= 0 && threshold <= 1) {
      config.entityConfigs.Company.defaultThreshold = threshold;
    }
  }

  // Blocking override
  if (process.env.DEDUP_USE_BLOCKING !== undefined) {
    config.entityConfigs.Contact.useBlocking =
      process.env.DEDUP_USE_BLOCKING === 'true';
    config.entityConfigs.Company.useBlocking =
      process.env.DEDUP_USE_BLOCKING === 'true';
  }

  // Max candidates override
  if (process.env.DEDUP_MAX_CANDIDATES) {
    const maxCandidates = parseInt(process.env.DEDUP_MAX_CANDIDATES, 10);
    if (maxCandidates > 0) {
      config.entityConfigs.Contact.maxCandidates = maxCandidates;
      config.entityConfigs.Company.maxCandidates = maxCandidates;
    }
  }

  return config;
}

/**
 * Configuration presets for different use cases
 */
export const DEDUPLICATION_PRESETS = {
  /**
   * Strict preset - only very high confidence matches
   * Use for: Auto-merge scenarios, high-value data
   */
  strict: {
    contact: 0.95,
    company: 0.95,
  },

  /**
   * Standard preset - balanced approach (default)
   * Use for: General deduplication, manual review
   */
  standard: {
    contact: 0.8,
    company: 0.85,
  },

  /**
   * Lenient preset - catch more potential duplicates
   * Use for: Discovery, data cleanup, manual review
   */
  lenient: {
    contact: 0.7,
    company: 0.75,
  },

  /**
   * Aggressive preset - maximum duplicate detection
   * Use for: Data exploration, finding all possible matches
   */
  aggressive: {
    contact: 0.6,
    company: 0.65,
  },
};

/**
 * Apply a preset to the configuration
 *
 * @param preset - Preset name
 * @returns Configuration with preset applied
 */
export function applyPreset(
  preset: keyof typeof DEDUPLICATION_PRESETS
): DeduplicationServiceConfig {
  const config = { ...DEFAULT_DEDUPLICATION_CONFIG };
  // eslint-disable-next-line security/detect-object-injection
  const thresholds = DEDUPLICATION_PRESETS[preset];

  config.entityConfigs.Contact.defaultThreshold = thresholds.contact;
  config.entityConfigs.Company.defaultThreshold = thresholds.company;

  return config;
}
