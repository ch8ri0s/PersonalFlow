// SPDX-License-Identifier: EUPL-1.2
/**
 * Optimized Unified Data Hook - Non-blocking Implementation
 *
 * Provides immediate UI responsiveness while handling service readiness gracefully
 */

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  useMemo,
  startTransition,
} from 'react';
import {
  dataService,
  UnifiedQuery,
  QueryResult,
  Change,
} from '../../services/UnifiedDataService';
import { useServiceReadiness } from '../app/useServiceReadiness';
import { logger } from '../../utils/logger';

interface UseUnifiedDataOptions {
  /**
   * Skip automatic fetching on mount
   */
  skip?: boolean;

  /**
   * Enable real-time subscriptions for updates
   */
  realtime?: boolean;

  /**
   * Use cached data if available (default: true)
   */
  useCache?: boolean;

  /**
   * Refetch interval in milliseconds
   */
  refetchInterval?: number;

  /**
   * Block and wait for services (default: false for non-blocking)
   */
  blockOnServices?: boolean;
}

interface PaginationMeta {
  total?: number;
  limit?: number;
  offset?: number;
}

interface UseUnifiedDataResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  clearCache: () => void;
  isStale?: boolean; // Indicates if data might be stale due to services not ready
  meta?: PaginationMeta;
}

/**
 * Performance monitoring utilities
 */
const performanceUtils = {
  markFetch: (id: string, phase: 'start' | 'end' | 'cache-hit') => {
    if (typeof performance !== 'undefined') {
      performance.mark(`fetch-${id}-${phase}`);
    }
  },
  measureFetch: (id: string) => {
    if (typeof performance !== 'undefined') {
      try {
        performance.measure(
          `fetch-${id}`,
          `fetch-${id}-start`,
          `fetch-${id}-end`
        );
        const measure = performance.getEntriesByName(`fetch-${id}`)[0];
        if (measure) {
          logger.debug(`Data fetch took ${Math.round(measure.duration)}ms`, {
            id,
          });
          // Clean up marks to prevent memory leak
          performance.clearMarks(`fetch-${id}-start`);
          performance.clearMarks(`fetch-${id}-end`);
          performance.clearMeasures(`fetch-${id}`);
        }
      } catch {
        // Ignore measurement errors
      }
    }
  },
};

/**
 * Helper to get cached data if available
 */
function getCachedDataIfAvailable<T>(
  useCache: boolean,
  query: UnifiedQuery
): T | null {
  // Skip cache for paginated queries — cache doesn't carry meta (total count),
  // so a cache hit would lose the total and break pagination display
  if (useCache && query.operation === 'get' && !query.limit && !query.offset) {
    const cached = dataService.getCached<T>(query);
    if (cached) {
      return cached;
    }
  }
  return null;
}

/**
 * Helper to wait for services to be ready
 */
async function waitForServicesReady(
  servicesReady: boolean,
  blockOnServices: boolean,
  checkServicesReady: () => Promise<void>
): Promise<void> {
  if (!servicesReady && blockOnServices) {
    logger.debug('Waiting for services (blocking mode)...');

    await new Promise<void>((resolve) => {
      const checkInterval = setInterval(async () => {
        await checkServicesReady();
        if (servicesReady) {
          clearInterval(checkInterval);
          resolve();
        }
      }, 500);

      setTimeout(() => {
        clearInterval(checkInterval);
        resolve();
      }, 5000);
    });
  }
}

/**
 * Configuration for error handling
 */
interface ErrorHandlerConfig {
  error: unknown;
  retryCountRef: { current: number };
  maxRetries: number;
  servicesReady: boolean;
  setError: (error: string) => void;
  setIsStale: (stale: boolean) => void;
  query: UnifiedQuery;
  fetchData: () => Promise<void>;
}

/**
 * Helper to handle fetch errors with retry logic
 */
function handleFetchError(config: ErrorHandlerConfig): void {
  const {
    error,
    retryCountRef,
    maxRetries,
    servicesReady,
    setError,
    setIsStale,
    query,
    fetchData,
  } = config;
  const errorMessage = error instanceof Error ? error.message : 'Unknown error';

  if (
    retryCountRef.current < maxRetries &&
    (!servicesReady || error instanceof Error)
  ) {
    retryCountRef.current++;
    logger.warn(
      `Fetch failed, retrying (${retryCountRef.current}/${maxRetries})...`,
      { error: errorMessage }
    );

    setTimeout(
      () => {
        fetchData();
      },
      Math.pow(2, retryCountRef.current) * 1000
    );
  } else {
    setError(errorMessage);
    setIsStale(true);
    logger.error('Failed to fetch data:', { query, error: errorMessage });
  }
}

/**
 * Helper to check if a change is relevant to the query
 */
function isChangeRelevant(change: Change, query: UnifiedQuery): boolean {
  if (change.entityType !== query.entityType) {
    return false;
  }

  // If we're fetching a specific ID, only update if that ID changed
  if (query.id) {
    return change.entityId === query.id;
  }

  // For list queries, any change to the entity type is relevant
  return true;
}

/**
 * Helper to handle subscription changes
 */
function handleSubscriptionChanges(
  changes: Change[],
  query: UnifiedQuery,
  fetchData: () => Promise<void>
): void {
  const relevantChange = changes.some((change) =>
    isChangeRelevant(change, query)
  );

  if (relevantChange) {
    fetchData();
  }
}

/**
 * Helper to schedule initial fetch
 */
function scheduleInitialFetch(fetchData: () => Promise<void>): () => void {
  if ('requestIdleCallback' in window) {
    const idleCallbackId = window.requestIdleCallback(
      () => {
        fetchData();
      },
      { timeout: 100 }
    );

    return () => {
      if ('cancelIdleCallback' in window) {
        window.cancelIdleCallback(idleCallbackId);
      }
    };
  } else {
    const timeoutId = setTimeout(fetchData, 0);
    return () => clearTimeout(timeoutId);
  }
}

/**
 * Configuration for data fetch effects
 */
interface DataFetchEffectsConfig {
  skip: boolean;
  fetchData: () => Promise<void>;
  servicesReady: boolean;
  isStale: boolean;
  query: UnifiedQuery;
  realtime: boolean;
  refetchInterval?: number;
}

/**
 * Hook to handle data fetch effects
 */
function useDataFetchEffects(config: DataFetchEffectsConfig) {
  const {
    skip,
    fetchData,
    servicesReady,
    isStale,
    query,
    realtime,
    refetchInterval,
  } = config;

  // Initial fetch - wait for services to be ready to prevent IPC errors
  useEffect(() => {
    if (!skip && servicesReady) {
      // Services are ready, schedule the fetch
      return scheduleInitialFetch(fetchData);
    }
  }, [fetchData, skip, servicesReady]);

  // Re-fetch when services become ready after being stale
  useEffect(() => {
    if (servicesReady && isStale) {
      logger.debug('Services ready, refreshing stale data');
      fetchData();
    }
  }, [servicesReady, isStale, fetchData]);

  // Real-time subscriptions with optimized change detection
  useEffect(() => {
    if (!realtime || skip || !servicesReady) return;

    const subscriptionHandler = (changes: Change[]) => {
      startTransition(() => {
        handleSubscriptionChanges(changes, query, fetchData);
      });
    };

    return dataService.subscribe(query.entityType, subscriptionHandler);
  }, [query, realtime, skip, fetchData, servicesReady]);

  // Refetch interval with cleanup
  useEffect(() => {
    if (!refetchInterval || skip) return;

    const intervalRef = setInterval(fetchData, refetchInterval);

    return () => {
      clearInterval(intervalRef);
    };
  }, [fetchData, refetchInterval, skip]);
}

/**
 * Optimized main hook for unified data access
 */
export function useUnifiedData<T = any>(
  query: UnifiedQuery,
  options: UseUnifiedDataOptions = {}
): UseUnifiedDataResult<T> {
  const {
    skip = false,
    realtime = true,
    useCache = true,
    refetchInterval,
    blockOnServices = false, // Default to non-blocking
  } = options;

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!skip);
  const [error, setError] = useState<string | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [meta, setMeta] = useState<PaginationMeta | undefined>(undefined);

  // Use a ref for data so we can check it inside fetchData without adding it
  // to useCallback deps — adding data to deps causes an infinite fetch loop
  // (fetch → setData → new fetchData → fetch again).
  const dataRef = useRef<T | null>(null);
  dataRef.current = data;

  const { ready: servicesReady, checkServicesReady } = useServiceReadiness();
  const fetchIdRef = useRef(
    `${query.entityType}-${query.operation}-${Date.now()}`
  );
  const retryCountRef = useRef(0);
  const maxRetries = 3;

  // Stable query serialization — prevents new object references from triggering
  // refetches when query content hasn't actually changed.
  const queryKey = JSON.stringify(query);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableQuery = useMemo(() => query, [queryKey]);

  // Optimized fetch with retry logic and performance monitoring
  const fetchData = useCallback(async (): Promise<void> => {
    if (skip) return;

    const fetchId = fetchIdRef.current;
    performanceUtils.markFetch(fetchId, 'start');

    try {
      // OPTIMIZATION: Try cache first if available
      const cached = getCachedDataIfAvailable<T>(useCache, stableQuery);
      if (cached) {
        performanceUtils.markFetch(fetchId, 'cache-hit');
        setData(cached);
        setLoading(false);
        setError(null);
        setIsStale(false);
        // Preserve existing meta (total count) — cache doesn't carry meta
        logger.debug('Using cached data for query:', stableQuery);
        return;
      }

      // Check service readiness but don't block by default
      await waitForServicesReady(
        servicesReady,
        blockOnServices,
        checkServicesReady
      );

      // Show loading state only when there's no data yet
      if (!dataRef.current) {
        setLoading(true);
      }
      setError(null);

      // Fetch from backend
      const result: QueryResult<T> = await dataService.query<T>(stableQuery);

      performanceUtils.markFetch(fetchId, 'end');
      performanceUtils.measureFetch(fetchId);

      if (result.success) {
        startTransition(() => {
          setData(result.data);
          setMeta(result.meta);
          setError(null);
          setIsStale(false);
          retryCountRef.current = 0;
        });

        // Verbose fetch logging removed — was triggering rate limiter (100/min)
      } else {
        const errorMessage = result.error || 'Unknown error occurred';
        handleFetchError({
          error: new Error(errorMessage),
          retryCountRef,
          maxRetries,
          servicesReady,
          setError,
          setIsStale,
          query: stableQuery,
          fetchData,
        });
      }
    } catch (err) {
      performanceUtils.markFetch(fetchId, 'end');
      handleFetchError({
        error: err,
        retryCountRef,
        maxRetries,
        servicesReady,
        setError,
        setIsStale,
        query: stableQuery,
        fetchData,
      });
    } finally {
      setLoading(false);
    }
  }, [
    stableQuery,
    skip,
    servicesReady,
    useCache,
    blockOnServices,
    checkServicesReady,
    // NOTE: `data` intentionally excluded — adding it causes infinite re-fetch loop.
    // Use dataRef.current instead to check current data without triggering re-renders.
  ]);

  // Use custom hook for all effects
  useDataFetchEffects({
    skip,
    fetchData,
    servicesReady,
    isStale,
    query: stableQuery,
    realtime,
    refetchInterval,
  });

  // Clear cache function
  const clearCache = useCallback(() => {
    dataService.clearCache(query.entityType);
    if (!skip) {
      startTransition(() => {
        fetchData();
      });
    }
  }, [query.entityType, skip, fetchData]);

  return {
    data,
    loading,
    error,
    refetch: fetchData,
    clearCache,
    isStale,
    meta,
  };
}

/**
 * Optimized hook for mutations with better error recovery
 */
export function useUnifiedMutation<T = any>() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const mutate = useCallback(async (query: UnifiedQuery): Promise<T> => {
    // Cancel any in-flight mutation
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    abortControllerRef.current = new AbortController();

    setLoading(true);
    setError(null);

    try {
      const result: QueryResult<T> = await dataService.query<T>(query);

      if (result.success) {
        setError(null);
        return result.data;
      } else {
        const errorMsg = result.error || 'Mutation failed';
        setError(errorMsg);
        throw new Error(errorMsg);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        logger.debug('Mutation aborted');
        throw err;
      }

      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
      abortControllerRef.current = null;
    }
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return {
    mutate,
    loading,
    error,
  };
}

/**
 * Convenience hooks remain the same but use optimized base hook
 */
export function useContacts(
  filters?: Record<string, any>,
  relations?: string[],
  pagination?: {
    limit?: number;
    offset?: number;
    sort?: Array<{ field: string; direction: 'asc' | 'desc' }>;
  }
) {
  return useUnifiedData({
    entityType: 'contact',
    operation: 'get',
    filters,
    relations,
    limit: pagination?.limit,
    offset: pagination?.offset,
    sort: pagination?.sort,
  });
}

export function useContact(id: string, relations?: string[]) {
  return useUnifiedData(
    {
      entityType: 'contact',
      operation: 'get',
      id,
      relations,
    },
    {
      skip: !id,
    }
  );
}

export function useCompanies(
  filters?: Record<string, any>,
  relations?: string[],
  pagination?: {
    limit?: number;
    offset?: number;
    sort?: Array<{ field: string; direction: 'asc' | 'desc' }>;
  }
) {
  return useUnifiedData({
    entityType: 'company',
    operation: 'get',
    filters,
    relations,
    limit: pagination?.limit,
    offset: pagination?.offset,
    sort: pagination?.sort,
  });
}

export function useCompany(id: string, relations?: string[]) {
  return useUnifiedData(
    {
      entityType: 'company',
      operation: 'get',
      id,
      relations,
    },
    {
      skip: !id,
    }
  );
}
