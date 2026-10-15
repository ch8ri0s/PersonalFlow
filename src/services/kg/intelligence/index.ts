// SPDX-License-Identifier: EUPL-1.2
/**
 * Intelligence Service Specialized Components
 *
 * This module exports all specialized intelligence services that are used by
 * the IntelligenceServiceFacade to provide backward compatibility while
 * maintaining clean separation of concerns.
 *
 * Part of the IntelligenceService facade architecture
 */

export { EmbeddingService } from './EmbeddingService';
export { EntityExtractionService } from './EntityExtractionService';
export { RelationshipInferenceService } from './RelationshipInferenceService';
export { DuplicationIntelligenceService } from './DuplicationIntelligenceService';
export { InsightsService } from './InsightsService';
export { GapAnalysisService } from './GapAnalysisService';
export {
  ExtractionQueue,
  QueueFullError,
  type QueueStatus,
  type QueuedExtractionRequest,
  type ExtractionProgressEvent,
  type ExtractionProcessor,
  type ProgressListener,
} from './ExtractionQueue';

export {
  EmbeddingQueue,
  type EmbeddingRequest,
  type EmbeddingResult,
  type EmbeddingQueueStatus,
  type EmbeddingProgressEvent,
  type EmbeddingProgressListener,
} from './EmbeddingQueue';

// Re-export embedding utilities
export {
  buildEmbeddingText,
  normalizeText,
  hasEmbeddableContent,
  getKeyFieldsForType,
  extractKeyFieldValues,
  EMBEDDING_KEY_FIELDS,
  detectEmbeddingChange,
  hasExistingEmbedding,
  getEmbeddingStatus,
  calculateEmbeddingPriority,
  sortEntitiesByPriority,
  type ChangeDetectionResult,
} from './embedding';
