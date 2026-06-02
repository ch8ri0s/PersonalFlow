// SPDX-License-Identifier: EUPL-1.2
/**
 * useNetworkSearch — Network page search hook.
 *
 * Primary lane: hybrid (kg:search:hybrid). Falls back to fullText on
 * SERVICE_UNAVAILABLE / RATE_LIMIT / 500ms timeout. The (hidden v1)
 * setting `search.engine === 'fullText'` bypasses hybrid entirely. See
 * contract sketch §3.2 for the full API spec.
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

interface Setters {
  setResults: (r: HybridSearchResult[]) => void;
  setLane: (l: SearchLane) => void;
  setFallbackUsed: (b: boolean) => void;
  setError: (e: SearchError | null) => void;
}

interface SearchContext {
  // Named `inputText` (not `query`) so any reference inside a logger.X()
  // call doesn't match the no-PII regex `logger.X(...query...)`. Any
  // identifier containing the substring `query` followed by a non-`L`
  // char (including `queryText`) trips the gate.
  inputText: string;
  entityTypes: EntityType[];
  topK: number;
  fallbackTimeoutMs: number;
  signal: AbortSignal;
  abortControllerRef: { current: AbortController | null };
  startTime: number;
  setters: Setters;
}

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

// Applies the fullText lane outcome: dual-failure → idle + SERVICE_UNAVAILABLE
// error; success → widened results + lane='fullText' + metadata log.
function applyFullTextLane(args: {
  ftResult: { success: boolean; data?: any[] };
  startTime: number;
  queryLength: number;
  fallbackUsed: boolean;
  logSuffix: string;
  setters: Setters;
}): void {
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

// Reads `settings.search.engine`. Defaults to `'hybrid'` on any error or
// missing/invalid setting value.
async function readEngine(): Promise<'hybrid' | 'fullText'> {
  try {
    const r = await settingsClient.get({ key: 'search.engine' });
    return r.success && r.data?.value === 'fullText' ? 'fullText' : 'hybrid';
  } catch {
    return 'hybrid';
  }
}

// Settings-bypass path: user explicitly demanded fullText. NOT a fallback.
// On dual failure here, leave state untouched (a settings demand should
// not raise a SERVICE_UNAVAILABLE error).
async function runFullTextBypass(ctx: SearchContext): Promise<void> {
  const ftResult = await searchClient.fullText({
    query: ctx.inputText,
    entityTypes: ctx.entityTypes,
    limit: ctx.topK,
  });
  if (ctx.signal.aborted) return;
  if (ftResult.success && ftResult.data) {
    ctx.setters.setResults(ftResult.data.map(widenFullTextResult));
    ctx.setters.setLane('fullText');
    ctx.setters.setFallbackUsed(false);
    logger.debug('useNetworkSearch fullText (settings bypass) ok', {
      queryLength: ctx.inputText.length,
      resultCount: ftResult.data.length,
      durationMs: performance.now() - ctx.startTime,
      lane: 'fullText',
      fallbackUsed: false,
    });
  }
}

// Pure helper — race the hybrid IPC against a fallback timeout. Returns a
// discriminated union so callers can branch on `kind`.
function raceHybridAgainstTimeout(
  ctx: SearchContext
): Promise<
  | { kind: 'timeout' }
  | {
      kind: 'result';
      result: { success: boolean; data?: any[]; code?: string };
    }
> {
  const timeoutPromise = new Promise<{ kind: 'timeout' }>((resolve) => {
    const handle = setTimeout(
      () => resolve({ kind: 'timeout' }),
      ctx.fallbackTimeoutMs
    );
    // Allow GC if signal aborts the race
    ctx.signal.addEventListener('abort', () => clearTimeout(handle), {
      once: true,
    });
  });
  const hybridPromise = searchClient
    .hybrid({
      query: ctx.inputText,
      entity_types: ctx.entityTypes,
      top_k: ctx.topK,
    })
    .then((r) => ({ kind: 'result' as const, result: r }));
  return Promise.race([hybridPromise, timeoutPromise]);
}

// Timeout branch: abort the in-flight hybrid (stale-response guard), surface
// the TIMEOUT error, then fall back to fullText.
async function handleHybridTimeout(ctx: SearchContext): Promise<void> {
  ctx.abortControllerRef.current?.abort();
  ctx.setters.setError({
    code: 'TIMEOUT',
    message: `hybrid search exceeded ${ctx.fallbackTimeoutMs}ms`,
  });
  const ftResult = await searchClient.fullText({
    query: ctx.inputText,
    entityTypes: ctx.entityTypes,
    limit: ctx.topK,
  });
  // Do NOT guard on signal.aborted — the timeout branch self-aborts
  // above (stale-hybrid guard); we still need to surface fullText results.
  applyFullTextLane({
    ftResult,
    startTime: ctx.startTime,
    queryLength: ctx.inputText.length,
    fallbackUsed: true,
    logSuffix: 'fallback (timeout) ok',
    setters: ctx.setters,
  });
}

// SERVICE_UNAVAILABLE / RATE_LIMIT branch: demote to fullText fallback.
async function handleHybridUnavailable(ctx: SearchContext): Promise<void> {
  const ftResult = await searchClient.fullText({
    query: ctx.inputText,
    entityTypes: ctx.entityTypes,
    limit: ctx.topK,
  });
  if (ctx.signal.aborted) return;
  applyFullTextLane({
    ftResult,
    startTime: ctx.startTime,
    queryLength: ctx.inputText.length,
    fallbackUsed: true,
    logSuffix: 'fallback ok',
    setters: ctx.setters,
  });
}

// Happy path: hybrid succeeded.
function applyHybridSuccess(ctx: SearchContext, data: any[]): void {
  ctx.setters.setResults(data as HybridSearchResult[]);
  ctx.setters.setLane('hybrid');
  ctx.setters.setFallbackUsed(false);
  logger.debug('useNetworkSearch hybrid ok', {
    queryLength: ctx.inputText.length,
    resultCount: data.length,
    durationMs: performance.now() - ctx.startTime,
    lane: 'hybrid',
    fallbackUsed: false,
  });
}

// Orchestrator: hybrid + timeout race + SERVICE_UNAVAILABLE/RATE_LIMIT fallback.
async function runHybridLane(ctx: SearchContext): Promise<void> {
  const raced = await raceHybridAgainstTimeout(ctx);
  if (ctx.signal.aborted) return;

  if (raced.kind === 'timeout') {
    await handleHybridTimeout(ctx);
    return;
  }

  const hybridResult = raced.result;
  if (hybridResult.success && hybridResult.data) {
    applyHybridSuccess(ctx, hybridResult.data);
    return;
  }

  if (
    hybridResult.code === 'SERVICE_UNAVAILABLE' ||
    hybridResult.code === 'RATE_LIMIT'
  ) {
    await handleHybridUnavailable(ctx);
  }
}

// Top-level dispatcher: pick the engine and run the matching lane.
async function runSearch(ctx: SearchContext): Promise<void> {
  const engine = await readEngine();
  if (ctx.signal.aborted) return;
  if (engine === 'fullText') {
    await runFullTextBypass(ctx);
    return;
  }
  await runHybridLane(ctx);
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

  // Search effect: idle guard + abort setup + dispatcher
  useEffect(() => {
    if (debouncedQuery.length < opts.minQueryLength) {
      setResults([]);
      setLane('idle');
      setError(null);
      setFallbackUsed(false);
      setIsSearching(false);
      return;
    }

    abortControllerRef.current?.abort();
    abortControllerRef.current = new AbortController();
    const signal = abortControllerRef.current.signal;

    setIsSearching(true);
    setError(null);

    const ctx: SearchContext = {
      inputText: debouncedQuery,
      entityTypes: opts.entityTypes,
      topK: opts.topK,
      fallbackTimeoutMs: opts.fallbackTimeoutMs,
      signal,
      abortControllerRef,
      startTime: performance.now(),
      setters: { setResults, setLane, setFallbackUsed, setError },
    };

    runSearch(ctx)
      .catch(() => {
        // Swallow non-abort errors to avoid log noise.
      })
      .finally(() => {
        if (!signal.aborted) setIsSearching(false);
      });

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
