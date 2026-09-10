// SPDX-License-Identifier: EUPL-1.2
/**
 * Deduplication configuration validators.
 *
 * @module deduplication/config/validators
 */
import { isMergeSource } from '../../../../../types/merge-source';
import type {
  DeduplicationConfig,
  FellegiSunterConfig,
  FsEmbeddingField,
} from './types';

/**
 * Validates that weights sum to 1.0 (with tolerance for floating point)
 *
 * @param weights - Object containing weight values
 * @param tolerance - Acceptable deviation from 1.0
 * @returns True if weights sum to approximately 1.0
 */
export function validateWeightsSum(
  weights: Record<string, number>,
  tolerance: number = 0.01
): boolean {
  const sum = Object.values(weights).reduce((acc, val) => acc + val, 0);
  return Math.abs(sum - 1.0) <= tolerance;
}

/**
 * Validates the complete deduplication configuration
 *
 * @param config - Configuration to validate
 * @returns Array of validation errors (empty if valid)
 */
export function validateDeduplicationConfig(
  config: DeduplicationConfig
): string[] {
  const errors: string[] = [];

  // Validate thresholds
  const { autoMerge, reviewThreshold } = config.thresholds;
  if (autoMerge < 0 || autoMerge > 1) {
    errors.push('autoMerge threshold must be between 0 and 1');
  }
  if (reviewThreshold < 0 || reviewThreshold > 1) {
    errors.push('reviewThreshold must be between 0 and 1');
  }
  if (autoMerge <= reviewThreshold) {
    errors.push('autoMerge must be greater than reviewThreshold');
  }

  // Validate contact weights
  if (!validateWeightsSum(config.contactWeights)) {
    errors.push('contactWeights must sum to 1.0');
  }

  // Validate company weights
  if (!validateWeightsSum(config.companyWeights)) {
    errors.push('companyWeights must sum to 1.0');
  }

  // Validate performance settings
  if (config.performance.batchSize < 1) {
    errors.push('batchSize must be at least 1');
  }
  if (config.performance.maxConcurrency < 1) {
    errors.push('maxConcurrency must be at least 1');
  }

  errors.push(...validateFellegiSunterWeights(config.fellegiSunter));

  // Validate survivorship config, when present
  if (config.survivorship) {
    const { sourcePriority } = config.survivorship;
    if (sourcePriority.length === 0) {
      errors.push('survivorship.sourcePriority must not be empty');
    }
    // Every entry must be a real MergeSource — a typo (e.g. 'apple' instead of
    // 'apple_contacts') otherwise silently sorts that source last. (Story 52.5
    // review)
    for (const source of sourcePriority) {
      if (!isMergeSource(source)) {
        errors.push(
          `survivorship.sourcePriority contains an invalid MergeSource: '${source}'`
        );
      }
    }
  }

  return errors;
}

/**
 * Validates Fellegi-Sunter per-field m/u weights.
 *
 * Unlike `contactWeights`/`companyWeights`, these are independent
 * probabilities in `(0, 1)` — they must NOT sum to 1.0, so this is kept as
 * a separate validation path from `validateWeightsSum`.
 *
 * @param fellegiSunter - Fellegi-Sunter configuration to validate
 * @returns Array of validation errors (empty if valid)
 */
export function validateFellegiSunterWeights(
  fellegiSunter: FellegiSunterConfig
): string[] {
  const errors: string[] = [];

  for (const [field, weights] of Object.entries(fellegiSunter.fields)) {
    const { m, u } = weights;
    if (m <= 0 || m >= 1) {
      errors.push(`fellegiSunter.fields.${field}.m must be between 0 and 1`);
    }
    if (u <= 0 || u >= 1) {
      errors.push(`fellegiSunter.fields.${field}.u must be between 0 and 1`);
    }
    if (m <= u) {
      errors.push(
        `fellegiSunter.fields.${field}.m must be greater than its u (agreement must be more likely under a true match)`
      );
    }
  }

  errors.push(...validateFellegiSunterEmbedding(fellegiSunter.embedding));

  return errors;
}

/**
 * Validates the optional Fellegi-Sunter embedding field config, when present.
 * Follows the same m/u rules as `validateFellegiSunterWeights`, plus a
 * `cosineThreshold` range check.
 *
 * @param embedding - Embedding config to validate (may be undefined)
 * @returns Array of validation errors (empty if valid or absent)
 */
export function validateFellegiSunterEmbedding(
  embedding: FsEmbeddingField | undefined
): string[] {
  const errors: string[] = [];
  if (!embedding) return errors;

  const { m, u, cosineThreshold } = embedding;
  if (m <= 0 || m >= 1) {
    errors.push('fellegiSunter.embedding.m must be between 0 and 1');
  }
  if (u <= 0 || u >= 1) {
    errors.push('fellegiSunter.embedding.u must be between 0 and 1');
  }
  if (m <= u) {
    errors.push(
      'fellegiSunter.embedding.m must be greater than its u (agreement must be more likely under a true match)'
    );
  }
  if (cosineThreshold < 0 || cosineThreshold > 1) {
    errors.push(
      'fellegiSunter.embedding.cosineThreshold must be between 0 and 1'
    );
  }

  return errors;
}

/**
 * Merges partial config with defaults
 *
 * @param partial - Partial configuration to merge
 * @returns Complete configuration with defaults
 */
