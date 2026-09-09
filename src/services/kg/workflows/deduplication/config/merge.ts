// SPDX-License-Identifier: EUPL-1.2
/**
 * Deduplication config merge helpers and presets.
 *
 * @module deduplication/config/merge
 */
import type {
  DeduplicationConfig,
  FsEmbeddingField,
  SurvivorshipConfig,
} from './types';
import { DEFAULT_DEDUP_CONFIG } from './defaults';

/**
 * Merges partial config with defaults
 *
 * @param partial - Partial configuration to merge
 * @returns Complete configuration with defaults
 */
export function mergeWithDefaults(
  partial: Partial<DeduplicationConfig>
): DeduplicationConfig {
  return {
    thresholds: { ...DEFAULT_DEDUP_CONFIG.thresholds, ...partial.thresholds },
    contactWeights: {
      ...DEFAULT_DEDUP_CONFIG.contactWeights,
      ...partial.contactWeights,
    },
    companyWeights: {
      ...DEFAULT_DEDUP_CONFIG.companyWeights,
      ...partial.companyWeights,
    },
    performance: {
      ...DEFAULT_DEDUP_CONFIG.performance,
      ...partial.performance,
    },
    normalization: {
      ...DEFAULT_DEDUP_CONFIG.normalization,
      ...partial.normalization,
    },
    merge: { ...DEFAULT_DEDUP_CONFIG.merge, ...partial.merge },
    blocking: { ...DEFAULT_DEDUP_CONFIG.blocking, ...partial.blocking },
    similarity: { ...DEFAULT_DEDUP_CONFIG.similarity, ...partial.similarity },
    clustering: { ...DEFAULT_DEDUP_CONFIG.clustering, ...partial.clustering },
    fellegiSunter: {
      fields: {
        ...DEFAULT_DEDUP_CONFIG.fellegiSunter.fields,
        ...partial.fellegiSunter?.fields,
      },
      embedding: {
        ...(DEFAULT_DEDUP_CONFIG.fellegiSunter.embedding as FsEmbeddingField),
        ...partial.fellegiSunter?.embedding,
      },
    },
    survivorship: {
      sourcePriority:
        partial.survivorship?.sourcePriority ??
        (DEFAULT_DEDUP_CONFIG.survivorship as SurvivorshipConfig)
          .sourcePriority,
      ...((DEFAULT_DEDUP_CONFIG.survivorship?.fieldStrategies ??
      partial.survivorship?.fieldStrategies)
        ? {
            fieldStrategies: {
              ...DEFAULT_DEDUP_CONFIG.survivorship?.fieldStrategies,
              ...partial.survivorship?.fieldStrategies,
            },
          }
        : {}),
    },
  };
}

/**
 * Creates a configuration optimized for speed (less thorough)
 *
 * Use for real-time duplicate checking during contact creation
 */
export function createFastConfig(): DeduplicationConfig {
  return mergeWithDefaults({
    performance: {
      batchSize: 50,
      maxBlockSize: 500,
      comparisonTimeout: 2000,
      useWorkers: false, // Overhead not worth it for small checks
      maxConcurrency: 2,
    },
    blocking: {
      contactKeys: ['email_domain', 'lastname_initial'],
      companyKeys: ['domain', 'name_prefix'],
      minSharedKeys: 1,
    },
  });
}

/**
 * Creates a configuration optimized for thoroughness (slower)
 *
 * Use for scheduled background deduplication scans
 */
export function createThoroughConfig(): DeduplicationConfig {
  return mergeWithDefaults({
    thresholds: {
      autoMerge: 0.95, // Higher bar for auto-merge (above default 0.93)
      reviewThreshold: 0.55, // Catch more for review
      noMatch: 0.55,
    },
    performance: {
      batchSize: 200,
      maxBlockSize: 2000,
      comparisonTimeout: 10000,
      useWorkers: true,
      maxConcurrency: 8,
    },
    blocking: {
      contactKeys: [
        'email_domain',
        'phone_area',
        'lastname_initial',
        'name_prefix',
        'phone_suffix',
        'soundex',
      ],
      companyKeys: ['domain', 'name_prefix', 'city_name', 'uid'],
      minSharedKeys: 1,
    },
  });
}
