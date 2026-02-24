// SPDX-License-Identifier: EUPL-1.2
/**
 * Embedding Module Exports
 *
 * Provides utilities for entity embedding generation:
 * - Text building for different entity types
 * - Change detection for re-embedding triggers
 */

export {
  buildEmbeddingText,
  normalizeText,
  hasEmbeddableContent,
  getKeyFieldsForType,
  extractKeyFieldValues,
  EMBEDDING_KEY_FIELDS,
} from './text-builder';

export {
  detectEmbeddingChange,
  hasExistingEmbedding,
  getEmbeddingStatus,
  calculateEmbeddingPriority,
  sortEntitiesByPriority,
  type ChangeDetectionResult,
} from './change-detector';
