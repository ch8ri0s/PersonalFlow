// SPDX-License-Identifier: EUPL-1.2
/**
 * Deduplication Configuration Exports
 *
 * @module deduplication/config
 */

export {
  type ThresholdConfig,
  type ContactWeightsConfig,
  type CompanyWeightsConfig,
  type PerformanceConfig,
  type NormalizationConfig,
  type MergeConfig,
  type BlockingConfig,
  type SimilarityConfig,
  type ClusteringConfig,
  type FsFieldWeights,
  type FsEmbeddingField,
  type FellegiSunterConfig,
  type SurvivorshipConfig,
  type DeduplicationConfig,
  DEFAULT_DEDUP_CONFIG,
  validateWeightsSum,
  validateDeduplicationConfig,
  validateFellegiSunterWeights,
  validateFellegiSunterEmbedding,
  mergeWithDefaults,
  createFastConfig,
  createThoroughConfig,
} from './DeduplicationConfig';
