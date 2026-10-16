// SPDX-License-Identifier: EUPL-1.2
/**
 * Contact Intelligence Hooks
 *
 * Centralized export for all Contact Intelligence custom hooks
 * These hooks encapsulate the business logic for various CI features
 */

// Core functionality hooks
export { useContactEnhancement } from './useContactEnhancement';
export { useDuplicateDetection } from './useDuplicateDetection';
// Shared with the Duplicates page — a scan is global to the main process.
export { useDuplicateScanProgress } from '../../../hooks/domain/useDuplicateScanProgress';
export type { DuplicateScanProgress } from '../../../hooks/domain/useDuplicateScanProgress';
export { useGmailSuggestions } from './useGmailSuggestions';
export { useGmailStatus } from './useGmailStatus';
export { useBulkAdd } from './useBulkAdd';
export { useProfileGaps } from './useProfileGaps';
export type { UseProfileGapsResult } from './useProfileGaps';

// UI state management hooks
export { useContactModalState } from './useContactModalState';

// Utility hooks
export { useContactNameParsing } from './useContactNameParsing';
export { useContactIntelligenceAnalytics } from './useContactIntelligenceAnalytics';

// Type exports for hook consumers
export type {
  UseContactEnhancementReturn,
  UseDuplicateDetectionReturn,
  UseGmailSuggestionsReturn,
  UseContactModalStateReturn,
  UseContactNameParsingReturn,
  UseContactIntelligenceAnalyticsReturn,
} from '../types/contactIntelligenceTypes';
