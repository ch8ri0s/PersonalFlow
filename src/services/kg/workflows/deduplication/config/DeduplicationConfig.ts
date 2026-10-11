// SPDX-License-Identifier: EUPL-1.2
/**
 * Centralized Deduplication Configuration
 *
 * Public entry for deep imports of `./DeduplicationConfig`.
 * Implementation is split across types / defaults / validators / merge.
 *
 * @module deduplication/config
 * @see FR-039: System MUST NOT have magic numbers in code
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
