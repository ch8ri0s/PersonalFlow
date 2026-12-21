// SPDX-License-Identifier: EUPL-1.2
/**
 * AI Hooks - Hooks for AI-powered features
 */

export {
  useExtractionStatus,
  type ExtractionQueueStatus,
  type ExtractionResult,
  type UseExtractionStatusReturn,
} from './useExtractionStatus';

export {
  useEmbeddingStatus,
  type EmbeddingQueueStatus,
  type EmbeddingResult,
  type UseEmbeddingStatusReturn,
} from './useEmbeddingStatus';

export { useAIStatus, AI_DEPENDENT_FEATURES } from './useAIStatus';

export {
  useLocalAIStatus,
  type UseLocalAIStatusReturn,
} from './useLocalAIStatus';

export {
  useLocalModelChoices,
  type LocalModelOption,
  type UseLocalModelChoicesReturn,
} from './useLocalModelChoices';

export {
  useSuggestions,
  type Suggestion,
  type SuggestionType,
  type SuggestionStatus,
  type ApprovalResult,
  type BulkOperationResult,
  type SuggestionCounts,
  type SuggestionQueryOptions,
} from './useSuggestions';
