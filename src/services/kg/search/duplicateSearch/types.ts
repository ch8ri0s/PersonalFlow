// SPDX-License-Identifier: EUPL-1.2
import type { Entity, EntityType } from '../../EntityService.types';

/**
 * Options for {@link DuplicateSearchService.findDuplicates}.
 *
 * Extracted from DuplicateSearchService to keep the service file under the
 * max-lines threshold. The original module re-exports these types so existing
 * importers (`./DuplicateSearchService`, `./search`) stay untouched.
 */
export interface DuplicateSearchOptions {
  entity_type: EntityType;
  properties: Record<string, any>;
  similarity_threshold?: number;
  max_results?: number;
}

/**
 * A single duplicate-search hit: the matched entity plus optional scoring and
 * highlight metadata.
 */
export interface SearchResult<T = Entity> {
  entity: T;
  score?: number;
  similarity?: number;
  relations?: any[];
  highlights?: string[];
}
