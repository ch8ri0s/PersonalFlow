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
import { searchClient, settingsClient } from '../../ipc/clients';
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

// Widens a SearchResult (from kg:search:fullText) into HybridSearchResult
// shape. Optional ranked fields stay undefined; consumers infer the lane
// from `lane === 'fullText'`, NOT from probing these fields (contract §3.2).
function widenFullTextResult(r: any): HybridSearchResult {
  return {
    entity: r.entity,
    score: r.score ?? 0,
    bm25_rank: undefined,
    vector_rank: undefined,
    boosted_terms: undefined,
  };
}

interface ApplyFullTextLaneArgs {
  ftResult: { success: boolean; data?: any[] };
  startTime: number;
  queryLength: number;
  fallbackUsed: boolean;
  logSuffix: string;
  setters: {
    setResults: (r: HybridSearchResult[]) => void;
    setLane: (l: SearchLane) => void;
    setFallbackUsed: (b: boolean) => void;
    setError: (e: SearchError | null) => void;
  };
}

// Applies the fullText lane outcome: dual-failure → idle + SERVICE_UNAVAILABLE
// error; success → widened results + lane='fullText' + metadata log. Shared
// by all three fullText call sites (settings bypass, hybrid SERVICE_UNAVAILABLE
// /RATE_LIMIT fallback, timeout fallback).
function applyFullTextLane(args: ApplyFullTextLaneArgs): void {
  const { ftResult, startTime, queryLength, fallbackUsed, logSuffix, setters } =
    args;
  if (!ftResult.success) {
    setters.setResults([]);
    setters.setLane('idle');
    setters.setFallbackUsed(false);
    setters.setError({
      code: 'SERVICE_UNAVAILABLE',
      message: 'both hybrid and fullText unavailable',
    });
    return;
  }
  if (ftResult.data) {
    setters.setResults(ftResult.data.map(widenFullTextResult));
    setters.setLane('fullText');
    setters.setFallbackUsed(fallbackUsed);
    logger.debug(`useNetworkSearch fullText ${logSuffix}`, {
      queryLength,
      resultCount: ftResult.data.length,
      durationMs: performance.now() - startTime,
      lane: 'fullText',
      fallbackUsed,
    });
  }
}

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

  // Search effect: happy path + SERVICE_UNAVAILABLE / RATE_LIMIT / TIMEOUT /
  // dual-failure paths + settings.search.engine bypass (Tasks 6-9).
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
        // Settings bypass: read settings.search.engine per-query so toggling
        // the (hidden v1) setting takes effect on the next keystroke. When
        // engine === 'fullText', skip hybrid entirely. This is NOT a fallback
        // — it's an intentional bypass, so fallbackUsed stays false.
        let engine: 'hybrid' | 'fullText' = 'hybrid';
        try {
          const engineResult = await settingsClient.get({
            key: 'search.engine',
          });
          if (
            engineResult.success &&
            engineResult.data &&
            engineResult.data.value === 'fullText'
          ) {
            engine = 'fullText';
          }
        } catch {
          // Settings read failed → fall through with default 'hybrid'.
        }
        if (signal.aborted) return;

        if (engine === 'fullText') {
          const ftResult = await searchClient.fullText({
            query: debouncedQuery,
            entityTypes: opts.entityTypes,
            limit: opts.topK,
          });
          if (signal.aborted) return;
          // Settings bypass: not a fallback (intentional). On dual failure
          // here, we leave state untouched (pre-slice behaviour) rather than
          // surfacing a SERVICE_UNAVAILABLE error — a setting that demands
          // fullText shouldn't suddenly raise a service error.
          if (ftResult.success && ftResult.data) {
            setResults(ftResult.data.map(widenFullTextResult));
            setLane('fullText');
            setFallbackUsed(false);
            logger.debug('useNetworkSearch fullText (settings bypass) ok', {
              queryLength: debouncedQuery.length,
              resultCount: ftResult.data.length,
              durationMs: performance.now() - startTime,
              lane: 'fullText',
              fallbackUsed: false,
            });
          }
          return;
        }

        // Race the hybrid IPC call against a 500ms timeout. If the timeout
        // wins, we abort the in-flight signal (stale-response guard) and
        // demote to the fullText lane with a TIMEOUT error.
        const timeoutPromise = new Promise<{ timeout: true }>((resolve) => {
          setTimeout(() => {
            resolve({ timeout: true });
          }, opts.fallbackTimeoutMs);
        });

        const hybridRacePromise = searchClient
          .hybrid({
            query: debouncedQuery,
            entity_types: opts.entityTypes,
            top_k: opts.topK,
          })
          .then((r) => ({ timeout: false as const, result: r }));

        const raced = await Promise.race([hybridRacePromise, timeoutPromise]);

        if (signal.aborted) return;

        if ('timeout' in raced && raced.timeout === true) {
          // Timeout: drop the late hybrid response by aborting, then fall
          // back to fullText. The renderer surfaces lane='fullText' + a
          // TIMEOUT error so the badge can explain the demotion.
          abortControllerRef.current?.abort();
          setError({
            code: 'TIMEOUT',
            message: `hybrid search exceeded ${opts.fallbackTimeoutMs}ms`,
          });
          const ftResult = await searchClient.fullText({
            query: debouncedQuery,
            entityTypes: opts.entityTypes,
            limit: opts.topK,
          });
          // Do NOT guard on signal.aborted here — the timeout branch
          // self-aborts above (stale-hybrid guard) and we still need to
          // surface fullText fallback results.
          applyFullTextLane({
            ftResult,
            startTime,
            queryLength: debouncedQuery.length,
            fallbackUsed: true,
            logSuffix: 'fallback (timeout) ok',
            setters: { setResults, setLane, setFallbackUsed, setError },
          });
          return;
        }

        const hybridResult = raced.result;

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
          applyFullTextLane({
            ftResult,
            startTime,
            queryLength: debouncedQuery.length,
            fallbackUsed: true,
            logSuffix: 'fallback ok',
            setters: { setResults, setLane, setFallbackUsed, setError },
          });
        }
        // Task 9 adds: dual-failure path
      } catch {
        if (signal.aborted) return;
        // Swallow non-abort errors to avoid log noise; Task 9 surfaces them.
      } finally {
        if (!signal.aborted) setIsSearching(false);
      }
    })();

    // Cleanup: abort on dep change or unmount
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [
    debouncedQuery,
    opts.entityTypes,
    opts.topK,
    opts.minQueryLength,
    opts.fallbackTimeoutMs,
  ]);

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
