// SPDX-License-Identifier: EUPL-1.2
/**
 * Deduplication Configuration Exports
 *
 * @module deduplication/config
 */

export type {
  ThresholdConfig,
  ContactWeightsConfig,
  CompanyWeightsConfig,
  PerformanceConfig,
  NormalizationConfig,
  MergeConfig,
  BlockingConfig,
  SimilarityConfig,
  ClusteringConfig,
  FsFieldWeights,
  FsEmbeddingField,
  FellegiSunterConfig,
  SurvivorshipConfig,
  DeduplicationConfig,
} from './types';

export { DEFAULT_DEDUP_CONFIG } from './defaults';

export {
  validateWeightsSum,
  validateDeduplicationConfig,
  validateFellegiSunterWeights,
  validateFellegiSunterEmbedding,
} from './validators';

export {
  mergeWithDefaults,
  createFastConfig,
  createThoroughConfig,
} from './merge';
