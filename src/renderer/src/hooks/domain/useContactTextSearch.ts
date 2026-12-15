// SPDX-License-Identifier: EUPL-1.2
/**
 * useContactTextSearch Hook
 *
 * React hook for performing debounced text search on contacts.
 * Uses the backend `kg:search:contacts` channel: full-text search across
 * name, company, job title, and notes fields (accent- and case-insensitive),
 * plus a deterministic email match on any part of an address (Story 90.3)
 * and a phone match in any formatting (Story 90.4). No model is involved.
 *
 * Story 90.3: results are capped at `limit`; the hook asks for one more row
 * so it can tell the UI that more results exist (`hasMore`).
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
  /**
   * Maximum results to return (default: 50, the box's cap — Story 90.3).
   * At most 99, so one more row can still be asked for to set `hasMore`.
   */
  limit?: number;
  /**
   * Entity types searched (default: contacts and companies). The contacts
   * table passes `['Contact']`, so the cap and `hasMore` count what it lists.
   */
  entityTypes?: readonly string[];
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
  /** More contacts match than the `limit` shown (Story 90.3) */
  hasMore: boolean;
  /**
   * Re-run the current query now (no debounce), e.g. after a merge or bulk
   * delete changed which contacts match. No-op when no query is active.
   */
  refresh: () => void;
}

/** `kg:search:contacts` accepts at most this many rows per call. */
const CONTACT_SEARCH_MAX_ROWS = 100;

const DEFAULT_ENTITY_TYPES: readonly string[] = ['Contact', 'Company'];

const COMBINING_MARKS = /\p{M}/gu;

/**
 * Case- and accent-insensitive form of `text` that keeps every index:
 * each character is folded on its own and kept as-is when folding would
 * change its length, so a range found in the fold is a range of `text`.
 */
function foldForHighlight(text: string): string {
  let out = '';
  for (const char of text) {
    const folded = char
      .normalize('NFD')
      .replaceAll(COMBINING_MARKS, '')
      .toLowerCase();
    out += folded.length === char.length ? folded : char;
  }
  return out;
}

/**
 * Compute highlight ranges for a query match in a text field.
 * Case- and accent-insensitive, like the search itself ("zoe" marks "Zoé").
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

  const lowerText = foldForHighlight(text);
  const lowerQuery = foldForHighlight(query);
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
  const {
    debounceMs = 100,
    minQueryLength = 1,
    limit: requestedLimit = 50,
    entityTypes = DEFAULT_ENTITY_TYPES,
  } = options;
  // Leave room for the one extra row that tells whether more results exist.
  const limit = Math.min(requestedLimit, CONTACT_SEARCH_MAX_ROWS - 1);
  // A caller's inline array must not re-create the search callback.
  const entityTypesKey = entityTypes.join(',');

  const [searchQuery, setSearchQueryState] = useState('');
  const [results, setResults] = useState<ContactSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [hasMore, setHasMore] = useState(false);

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
        setHasMore(false);
        setIsSearching(false);
        return;
      }

      latestQueryRef.current = query;
      setIsSearching(true);
      setError(null);

      try {
        // Story 90.4: one deterministic channel (text ∪ phone in any
        // formatting, no model) for the table, the palette and the graph.
        // One row past the cap tells whether more results exist.
        const response = await searchClient.contacts({
          query,
          entityTypes: entityTypesKey.split(','),
          limit: limit + 1,
        });

        // Guard against stale responses (race condition)
        if (latestQueryRef.current !== query) {
          return;
        }

        if (response.success) {
          const rows = response.data || [];
          const resultsWithHighlights: ContactSearchResult[] = rows
            .slice(0, limit)
            .map((item: any) => {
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
          setHasMore(rows.length > limit);
          setHasSearched(true);
        } else {
          setError(response.error || 'Search failed');
          setResults([]);
          setHasMore(false);
        }
      } catch (err) {
        // Guard against stale responses
        if (latestQueryRef.current !== query) {
          return;
        }

        const message = err instanceof Error ? err.message : 'Unknown error';
        setError(message);
        setResults([]);
        setHasMore(false);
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
    [minQueryLength, limit, entityTypesKey]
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
        setHasMore(false);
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
    setHasMore(false);
    latestQueryRef.current = '';

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
  }, []);

  const refresh = useCallback(() => {
    const query = latestQueryRef.current;
    if (query) void performSearch(query);
  }, [performSearch]);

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
      hasMore,
      refresh,
    }),
    [
      results,
      isSearching,
      searchQuery,
      setSearchQuery,
      error,
      hasSearched,
      clearSearch,
      hasMore,
      refresh,
    ]
  );
}

export default useContactTextSearch;
