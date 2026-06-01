// SPDX-License-Identifier: EUPL-1.2
/**
 * useNetworkSearch — Network page search hook.
 *
 * Primary lane: hybrid (kg:search:hybrid). Fallback to fullText is added
 * in Tasks 7-9 of the Semantic Search Renderer Wiring slice. See contract
 * sketch §3.2 for the full API spec.
 *
 * IMPORTANT: Logs only METADATA (queryLength, resultCount, durationMs,
 * lane, fallbackUsed) — never the raw query string. Enforced by
 * tests/unit/architecture/no-pii-in-search-logs.test.ts.
 */
import { useEffect, useRef, useState } from 'react';
import { searchClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import type { EntityType } from '../../../../types/kg/entity.types';
import type { HybridSearchResult } from '../../../../services/kg/SearchService.types';

export type SearchLane = 'idle' | 'hybrid' | 'fullText';

export type SearchError =
  | { code: 'SERVICE_UNAVAILABLE'; message: string }
  | { code: 'TIMEOUT'; message: string }
  | { code: 'RATE_LIMIT'; message: string }
  | { code: 'VALIDATION'; message: string };

export interface UseNetworkSearchOptions {
  entityTypes?: EntityType[];
  debounceMs?: number;
  minQueryLength?: number;
  fallbackTimeoutMs?: number;
  topK?: number;
}

export interface UseNetworkSearchReturn {
  results: HybridSearchResult[];
  isSearching: boolean;
  lane: SearchLane;
  fallbackUsed: boolean;
  error: SearchError | null;
  query: string;
}

const DEFAULTS: Required<UseNetworkSearchOptions> = {
  entityTypes: ['Contact', 'Company'],
  debounceMs: 200,
  minQueryLength: 2,
  fallbackTimeoutMs: 500,
  topK: 10,
};

export function useNetworkSearch(
  rawQuery: string,
  options: UseNetworkSearchOptions = {}
): UseNetworkSearchReturn {
  const opts = { ...DEFAULTS, ...options };

  const [results, setResults] = useState<HybridSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [lane, setLane] = useState<SearchLane>('idle');
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [error, setError] = useState<SearchError | null>(null);
  const [debouncedQuery, setDebouncedQuery] = useState('');

  const abortControllerRef = useRef<AbortController | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Debounce raw → debounced
  useEffect(() => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => {
      setDebouncedQuery(rawQuery);
    }, opts.debounceMs);
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [rawQuery, opts.debounceMs]);

  // Search effect — happy path only (Scenario 1).
  // Tasks 7-9 add: SERVICE_UNAVAILABLE / RATE_LIMIT / TIMEOUT / dual-failure paths.
  useEffect(() => {
    if (debouncedQuery.length < opts.minQueryLength) {
      setResults([]);
      setLane('idle');
      setError(null);
      setFallbackUsed(false);
      setIsSearching(false);
      return;
    }

    // Cancel any in-flight request from a prior query
    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    setIsSearching(true);
    setError(null);
    const startTime = performance.now();

    void (async () => {
      try {
        const hybridResult = await searchClient.hybrid({
          query: debouncedQuery,
          entity_types: opts.entityTypes,
          top_k: opts.topK,
        });

        if (signal.aborted) return;

        if (hybridResult.success && hybridResult.data) {
          setResults(hybridResult.data as HybridSearchResult[]);
          setLane('hybrid');
          setFallbackUsed(false);
          logger.debug('useNetworkSearch hybrid ok', {
            queryLength: debouncedQuery.length,
            resultCount: hybridResult.data.length,
            durationMs: performance.now() - startTime,
            lane: 'hybrid',
            fallbackUsed: false,
          });
        } else if (
          hybridResult.code === 'SERVICE_UNAVAILABLE' ||
          hybridResult.code === 'RATE_LIMIT'
        ) {
          // Demote to fullText fallback lane
          const ftResult = await searchClient.fullText({
            query: debouncedQuery,
            entityTypes: opts.entityTypes,
            limit: opts.topK,
          });
          if (signal.aborted) return;
          if (ftResult.success && ftResult.data) {
            // Widen SearchResult -> HybridSearchResult by leaving optional
            // ranked fields undefined. Consumers infer fallback from `lane`,
            // NOT from probing these fields (see contract §3.2).
            setResults(
              ftResult.data.map((r: any) => ({
                entity: r.entity,
                score: r.score ?? 0,
                bm25_rank: undefined,
                vector_rank: undefined,
                boosted_terms: undefined,
              }))
            );
            setLane('fullText');
            setFallbackUsed(true);
            logger.debug('useNetworkSearch fullText fallback ok', {
              queryLength: debouncedQuery.length,
              resultCount: ftResult.data.length,
              durationMs: performance.now() - startTime,
              lane: 'fullText',
              fallbackUsed: true,
            });
          }
        }
        // Tasks 8-9 add: TIMEOUT / dual-failure paths
      } catch {
        if (signal.aborted) return;
        // Task 8 adds: AbortError handling. For now, swallow to avoid noise.
      } finally {
        if (!signal.aborted) setIsSearching(false);
      }
    })();

    // Cleanup: abort on dep change or unmount
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [debouncedQuery, opts.entityTypes, opts.topK, opts.minQueryLength]);

  return {
    results,
    isSearching,
    lane,
    fallbackUsed,
    error,
    query: debouncedQuery,
  };
}

export default useNetworkSearch;
