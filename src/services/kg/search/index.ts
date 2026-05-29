// SPDX-License-Identifier: EUPL-1.2
/**
 * Search Services Export Module
 * Provides specialized search functionality for the Knowledge Graph
 */

export { FullTextSearchService } from './FullTextSearchService';
export { SemanticSearchService } from './SemanticSearchService';
// eslint-disable-next-line @typescript-eslint/no-deprecated -- intentional: barrel re-export during migration to DeduplicationService (Epic A3.1)
export { DuplicateSearchService } from './DuplicateSearchService';
export { NetworkSearchService } from './NetworkSearchService';
export { EntitySearchService } from './EntitySearchService';

// Re-export types for convenience
export type {
  SearchOptions,
  SemanticSearchOptions,
  SearchResult,
} from './SemanticSearchService';

export type { DuplicateSearchOptions } from './DuplicateSearchService';

export type { EntityNetwork } from './NetworkSearchService';

export type {
  CompanyDashboardOptions,
  CompanyDashboardItem,
} from './EntitySearchService';
