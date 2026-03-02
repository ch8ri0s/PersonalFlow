// SPDX-License-Identifier: EUPL-1.2
/**
 * Similarity Calculator Module Exports
 *
 * @module deduplication/similarity
 */

export {
  type ISimilarityCalculator,
  type SimilarityResult,
  BaseSimilarityCalculator,
} from './SimilarityCalculator';

export {
  LevenshteinCalculator,
  type LevenshteinConfig,
} from './LevenshteinCalculator';

export {
  JaroWinklerCalculator,
  type JaroWinklerConfig,
} from './JaroWinklerCalculator';

export {
  ExactMatchCalculator,
  type ExactMatchConfig,
} from './ExactMatchCalculator';

export { PhoneticCalculator, type PhoneticConfig } from './PhoneticCalculator';
