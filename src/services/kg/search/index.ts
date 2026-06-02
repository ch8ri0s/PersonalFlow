// SPDX-License-Identifier: EUPL-1.2
/**
 * Search Services Export Module
 * Provides specialized search functionality for the Knowledge Graph
 */

export { FullTextSearchService } from './FullTextSearchService';
export { SemanticSearchService } from './SemanticSearchService';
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

export { HybridSearchService } from './HybridSearchService';
export type {
  HybridSearchOptions,
  HybridSearchResult,
} from '../SearchService.types';
