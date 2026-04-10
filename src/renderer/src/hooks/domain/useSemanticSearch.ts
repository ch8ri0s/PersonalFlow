// SPDX-License-Identifier: EUPL-1.2
/**
 * useSemanticSearch - Hook for semantic search across Knowledge Graph
 *
 * Story 3.2: Semantic Search Across Knowledge Graph
 *
 * Provides natural language search using vector embeddings with:
 * - Automatic fallback to text search when embeddings unavailable
 * - Relevance scoring for results
 * - Debounced search to prevent excessive API calls
 * - Performance monitoring
 */

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { logger } from '../../utils/logger';
import { searchClient } from '../../ipc/clients';

/**
 * Entity types supported by semantic search
 */
type EntityType = 'Contact' | 'Company' | 'Email' | 'Phone' | 'Observation';

/**
 * Raw search result item from IPC response
 */
interface IPCSearchResultItem {
  entity: {
    id: string;
    type: string;
    name: string;
    properties: Record<string, unknown>;
  };
  similarity?: number;
  score?: number;
  relations?: Array<{
    id: string;
    relation_type: string;
    from_entity_id: string;
    to_entity_id: string;
  }>;
}

/**
 * Search result from semantic search
 */
export interface SemanticSearchResult {
  /** The matched entity */
  entity: {
    id: string;
    type: string;
    name: string;
    properties: Record<string, unknown>;
  };
  /** Similarity score (0-1) from vector search */
  similarity?: number;
  /** Score (0-100) for display */
  score?: number;
  /** Whether this result came from fallback text search */
  isFallback?: boolean;
  /** Related entities if requested */
  relations?: Array<{
    id: string;
    relation_type: string;
    from_entity_id: string;
    to_entity_id: string;
  }>;
}

/**
 * Search options for semantic search
 */
export interface SemanticSearchOptions {
  /** Entity types to search (default: all) */
  entityTypes?: EntityType[];
  /** Maximum results to return */
  limit?: number;
  /** Similarity threshold (0-1, default: 0.7) */
  threshold?: number;
  /** Debounce delay in ms (default: 300ms for semantic search) */
  debounceMs?: number;
  /** Minimum query length before searching */
  minQueryLength?: number;
}

/**
 * Return type for useSemanticSearch hook
 */
export interface UseSemanticSearchReturn {
  /** Current search results */
  results: SemanticSearchResult[];
  /** Whether search is in progress */
  isSearching: boolean;
  /** Error message if search failed */
  error: string | null;
  /** Whether some results are from fallback text search */
  hasFallbackResults: boolean;
  /** Whether embeddings are available for semantic search */
  embeddingsAvailable: boolean;
  /** Total results count */
  totalResults: number;
  /** Search performance in ms */
  searchDurationMs: number | null;
  /** Execute search with given query */
  search: (query: string) => void;
  /** Clear search results */
  clearResults: () => void;
}

/**
 * Default options for semantic search
 */
const DEFAULT_OPTIONS: Required<SemanticSearchOptions> = {
  entityTypes: [],
  limit: 20,
  threshold: 0.7,
  debounceMs: 300, // Longer debounce for semantic search (more expensive)
  minQueryLength: 3, // Semantic search needs meaningful queries
};

/**
 * Hook for semantic search across the Knowledge Graph
 */
export function useSemanticSearch(
  options: SemanticSearchOptions = {}
): UseSemanticSearchReturn {
  // Merge options with defaults
  const mergedOptions = useMemo(
    () => ({ ...DEFAULT_OPTIONS, ...options }),
    [options]
  );

  // State
  const [results, setResults] = useState<SemanticSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasFallbackResults, setHasFallbackResults] = useState(false);
  const [embeddingsAvailable, setEmbeddingsAvailable] = useState(true);
  const [searchDurationMs, setSearchDurationMs] = useState<number | null>(null);

  // Refs for debouncing and cancellation
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const lastQueryRef = useRef<string>('');

  /**
   * Fallback to text search when semantic search fails
   * Note: Defined before executeSearch since it's called by executeSearch
   */
  const executeFallbackSearch = useCallback(
    async (query: string, startTime: number) => {
      try {
        logger.debug('Falling back to text search', { query });

        // Use full-text search as fallback
        const result = await searchClient.fullText({
          query,
          entityTypes: mergedOptions.entityTypes,
        });

        const duration = performance.now() - startTime;
        setSearchDurationMs(duration);

        if (result.success && result.data) {
          const fallbackResults: SemanticSearchResult[] = result.data.map(
            (item: IPCSearchResultItem) => ({
              entity:
                item.entity ||
                (item as unknown as SemanticSearchResult['entity']),
              similarity: undefined,
              score: item.score || 50, // Default score for text matches
              isFallback: true,
            })
          );

          setResults(fallbackResults);
          setHasFallbackResults(true);
          setEmbeddingsAvailable(false);

          logger.debug('Fallback text search completed', {
            query,
            resultCount: fallbackResults.length,
            durationMs: duration,
          });
        }
      } catch (fallbackErr) {
        logger.error('Fallback text search failed', fallbackErr as Error);
        // Keep original error
      }
    },
    [mergedOptions.entityTypes]
  );

  /**
   * Execute semantic search via IPC
   */
  const executeSearch = useCallback(
    async (query: string) => {
      // Skip if query too short
      if (query.length < mergedOptions.minQueryLength) {
        setResults([]);
        setError(null);
        setHasFallbackResults(false);
        return;
      }

      // Cancel any pending search
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      setIsSearching(true);
      setError(null);
      const startTime = performance.now();

      try {
        // Call semantic search IPC
        // Note: use_embeddings and include_relations are not in the schema
        // Backend always uses embeddings when available, relations are not returned
        const result = await searchClient.semantic({
          query,
          entity_types: mergedOptions.entityTypes,
          limit: mergedOptions.limit,
          threshold: mergedOptions.threshold,
        });

        // Check if search was cancelled
        if (abortControllerRef.current?.signal.aborted) {
          return;
        }

        const duration = performance.now() - startTime;
        setSearchDurationMs(duration);

        if (result.success && result.data && result.data.length > 0) {
          const searchResults: SemanticSearchResult[] = result.data.map(
            (item: IPCSearchResultItem) => ({
              entity: item.entity,
              similarity: item.similarity,
              score:
                item.score ?? (item.similarity ? item.similarity * 100 : 0),
              isFallback: !item.similarity || item.similarity === 0,
              relations: item.relations,
            })
          );

          setResults(searchResults);
          setEmbeddingsAvailable(true);

          // Check if any results are from fallback
          const hasFallback = searchResults.some((r) => r.isFallback);
          setHasFallbackResults(hasFallback);

          logger.debug('Semantic search completed', {
            query,
            resultCount: searchResults.length,
            durationMs: duration,
            hasFallback,
          });
        } else if (
          result.success &&
          (!result.data || result.data.length === 0)
        ) {
          // Empty results - try fallback to text search
          await executeFallbackSearch(query, startTime);
        } else {
          // Handle error
          setError(result.error || 'Search failed');
          setResults([]);

          // Check if error indicates embeddings unavailable
          if (
            result.error?.includes('embedding') ||
            result.error?.includes('not available')
          ) {
            setEmbeddingsAvailable(false);
            // Try fallback search
            await executeFallbackSearch(query, startTime);
          }
        }
      } catch (err) {
        // Check if aborted
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }

        const errorMessage =
          err instanceof Error ? err.message : 'Search failed';
        setError(errorMessage);
        setResults([]);

        logger.error('Semantic search failed', err as Error);

        // Try fallback on any error
        await executeFallbackSearch(query, startTime);
      } finally {
        setIsSearching(false);
      }
    },
    [mergedOptions, executeFallbackSearch]
  );

  /**
   * Debounced search function
   */
  const search = useCallback(
    (query: string) => {
      lastQueryRef.current = query;

      // Clear previous debounce timer
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }

      // If query is empty or too short, clear results immediately
      if (!query || query.length < mergedOptions.minQueryLength) {
        setResults([]);
        setError(null);
        setHasFallbackResults(false);
        setSearchDurationMs(null);
        return;
      }

      // Set up debounce
      debounceTimerRef.current = setTimeout(() => {
        executeSearch(query);
      }, mergedOptions.debounceMs);
    },
    [executeSearch, mergedOptions.debounceMs, mergedOptions.minQueryLength]
  );

  /**
   * Clear search results
   */
  const clearResults = useCallback(() => {
    // Cancel any pending operations
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    setResults([]);
    setError(null);
    setHasFallbackResults(false);
    setSearchDurationMs(null);
    lastQueryRef.current = '';
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return {
    results,
    isSearching,
    error,
    hasFallbackResults,
    embeddingsAvailable,
    totalResults: results.length,
    searchDurationMs,
    search,
    clearResults,
  };
}

export default useSemanticSearch;
