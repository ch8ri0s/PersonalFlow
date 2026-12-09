// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactTextSearch Hook
 *
 * React hook for performing debounced text search on contacts.
 * Uses the backend `kg:search:contacts` channel: full-text search across
 * name, email, company, job title, and notes fields, plus (Story 90.4) a
 * deterministic phone match in any formatting. No model is involved.
 *
 * Story 3.1: Text Search for Contacts
 * - AC #1: Results within 100ms, search across multiple fields
 * - AC #2: Fuzzy matching with highlighted characters
 * - AC #3: Company name search and highlighting
 * - AC #4: Empty results state support
 */

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { searchClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

/**
 * Search result from the backend with entity data and score
 */
export interface SearchResultEntity {
  entity: {
    id: string;
    type: string;
    name: string;
    properties: Record<string, any>;
  };
  score?: number;
  similarity?: number;
  highlights?: string[];
}

/**
 * Highlight range as [startIndex, endIndex) for substring highlighting
 */
export type HighlightRange = [number, number];

/**
 * Map of field names to their highlight ranges
 */
export interface HighlightRanges {
  name?: HighlightRange[];
  company?: HighlightRange[];
  email?: HighlightRange[];
  jobTitle?: HighlightRange[];
  notes?: HighlightRange[];
}

/**
 * Extended search result with computed highlight ranges
 */
export interface ContactSearchResult extends SearchResultEntity {
  highlightRanges?: HighlightRanges;
  /** Indicates how this result was matched (e.g. 'semantic' for similarity-based results) */
  matchType?: 'semantic';
}

/**
 * Options for configuring the search hook
 */
export interface UseContactTextSearchOptions {
  /** Debounce delay in milliseconds (default: 100ms for AC #1) */
  debounceMs?: number;
  /** Minimum query length before searching (default: 1) */
  minQueryLength?: number;
  /** Maximum results to return (default: 50) */
  limit?: number;
}

/**
 * Return type for the useContactTextSearch hook
 */
export interface UseContactTextSearchReturn {
  /** Current search results with highlight ranges */
  results: ContactSearchResult[];
  /** Whether a search is currently in progress */
  isSearching: boolean;
  /** Current search query */
  searchQuery: string;
  /** Set the search query (triggers debounced search) */
  setSearchQuery: (query: string) => void;
  /** Error message if search failed */
  error: string | null;
  /** Whether a search has been performed (distinguishes empty results from initial state) */
  hasSearched: boolean;
  /** Clear search results and query */
  clearSearch: () => void;
}

/**
 * Compute highlight ranges for a query match in a text field
 * Uses case-insensitive fuzzy matching
 *
 * @param text The text to search in
 * @param query The search query
 * @returns Array of [start, end] ranges for highlighting
 */
function computeHighlightRanges(
  text: string | undefined,
  query: string
): HighlightRange[] {
  if (!text || !query) return [];

  const lowerText = text.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const ranges: HighlightRange[] = [];

  let index = 0;
  while ((index = lowerText.indexOf(lowerQuery, index)) !== -1) {
    ranges.push([index, index + query.length]);
    index += query.length;
  }

  return ranges;
}

/**
 * Compute all highlight ranges for a contact based on the search query
 */
function computeAllHighlightRanges(
  result: SearchResultEntity,
  query: string
): HighlightRanges {
  const { entity } = result;
  const props = entity.properties || {};

  return {
    name: computeHighlightRanges(entity.name, query),
    company: computeHighlightRanges(props.company, query),
    email: computeHighlightRanges(props.email || props.primary_email, query),
    jobTitle: computeHighlightRanges(props.job_title, query),
    notes: computeHighlightRanges(props.notes || props.bio, query),
  };
}

/**
 * Custom hook for debounced text search on contacts
 *
 * @example
 * ```tsx
 * const { results, isSearching, setSearchQuery, clearSearch } = useContactTextSearch();
 *
 * return (
 *   <input
 *     value={searchQuery}
 *     onChange={(e) => setSearchQuery(e.target.value)}
 *   />
 * );
 * ```
 */
export function useContactTextSearch(
  options: UseContactTextSearchOptions = {}
): UseContactTextSearchReturn {
  const { debounceMs = 100, minQueryLength = 1, limit = 50 } = options;

  const [searchQuery, setSearchQueryState] = useState('');
  const [results, setResults] = useState<ContactSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);

  // Ref to track the latest search query for race condition handling
  const latestQueryRef = useRef<string>('');
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /**
   * Perform the actual search via IPC
   */
  const performSearch = useCallback(
    async (query: string) => {
      if (!query || query.length < minQueryLength) {
        setResults([]);
        setIsSearching(false);
        return;
      }

      latestQueryRef.current = query;
      setIsSearching(true);
      setError(null);

      try {
        // Story 90.4: one deterministic channel (text ∪ phone in any
        // formatting, no model) for the table, the palette and the graph.
        const response = await searchClient.contacts({
          query,
          entityTypes: ['Contact', 'Company'],
          limit,
        });

        // Guard against stale responses (race condition)
        if (latestQueryRef.current !== query) {
          return;
        }

        if (response.success) {
          const resultsWithHighlights: ContactSearchResult[] = (
            response.data || []
          ).map((item: any) => {
            // kg:search:contacts returns { entity }[]; a bare Entity is
            // still accepted defensively.
            const result: SearchResultEntity = item.entity
              ? item
              : { entity: item };
            return {
              ...result,
              highlightRanges: computeAllHighlightRanges(result, query),
            };
          });

          setResults(resultsWithHighlights);
          setHasSearched(true);
        } else {
          setError(response.error || 'Search failed');
          setResults([]);
        }
      } catch (err) {
        // Guard against stale responses
        if (latestQueryRef.current !== query) {
          return;
        }

        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        setResults([]);
        logger.error('useContactTextSearch.performSearch failed', {
          query,
          error: message,
        });
      } finally {
        // Only update isSearching if this is still the current query
        if (latestQueryRef.current === query) {
          setIsSearching(false);
          setHasSearched(true);
        }
      }
    },
    [minQueryLength, limit]
  );

  /**
   * Set search query with debouncing
   */
  const setSearchQuery = useCallback(
    (query: string) => {
      setSearchQueryState(query);

      // Clear existing timer
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      // Don't search for empty or short queries
      if (!query || query.length < minQueryLength) {
        setResults([]);
        setIsSearching(false);
        return;
      }

      // Set up new debounced search
      debounceTimerRef.current = setTimeout(() => {
        performSearch(query);
      }, debounceMs);
    },
    [performSearch, debounceMs, minQueryLength]
  );

  /**
   * Clear search results and query
   */
  const clearSearch = useCallback(() => {
    setSearchQueryState('');
    setResults([]);
    setError(null);
    setHasSearched(false);
    latestQueryRef.current = '';

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  return useMemo(
    () => ({
      results,
      isSearching,
      searchQuery,
      setSearchQuery,
      error,
      hasSearched,
      clearSearch,
    }),
    [
      results,
      isSearching,
      searchQuery,
      setSearchQuery,
      error,
      hasSearched,
      clearSearch,
    ]
  );
}

export default useContactTextSearch;
