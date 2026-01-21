/**
 * Unified Data Hook - Knowledge Graph First
 *
 * Single hook interface for all domain data with automatic service readiness,
 * caching, real-time updates, and error handling.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  dataService,
  UnifiedQuery,
  QueryResult,
  Change,
} from '../services/UnifiedDataService';
import { useServiceReadiness } from './app/useServiceReadiness';
import { logger } from '../utils/logger';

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
}

interface UseUnifiedDataResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  clearCache: () => void;
}

/**
 * Main hook for unified data access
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
  } = options;

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!skip);
  const [error, setError] = useState<string | null>(null);

  const { ready: servicesReady } = useServiceReadiness();
  const queryRef = useRef(query);
  // eslint-disable-next-line no-undef -- NodeJS types available in Electron renderer
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Update query ref when query changes
  useEffect(() => {
    queryRef.current = query;
  }, [query]);

  // eslint-disable-next-line complexity -- Data fetching requires cache checks, service calls, and error handling
  const fetchData = useCallback(async (): Promise<void> => {
    if (skip || !servicesReady) return;

    try {
      setLoading(true);
      setError(null);

      // Try cache first if enabled
      if (useCache && query.operation === 'get') {
        const cached = dataService.getCached<T>(query);
        if (cached) {
          setData(cached);
          setLoading(false);
          logger.debug('Using cached data for query:', query);
          return;
        }
      }

      // Fetch from backend
      const result: QueryResult<T> = await dataService.query<T>(query);

      if (result.success) {
        setData(result.data);
        setError(null);
        logger.debug('Fetched data successfully:', {
          query,
          dataCount: Array.isArray(result.data) ? result.data.length : 1,
        });
      } else {
        setError(result.error || 'Unknown error occurred');
        logger.error('Failed to fetch data:', { query, error: result.error });
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      logger.error('Error in useUnifiedData:', { query, error: errorMessage });
    } finally {
      setLoading(false);
    }
  }, [query, skip, servicesReady, useCache]);

  // Initial fetch
  useEffect(() => {
    if (!skip && servicesReady) {
      fetchData();
    }
  }, [fetchData, skip, servicesReady]);

  // Real-time subscriptions
  useEffect(() => {
    if (!realtime || skip) return;

    return dataService.subscribe(query.entityType, (changes: Change[]) => {
      // Check if any change affects our query
      // eslint-disable-next-line max-nested-callbacks -- Real-time subscription requires nested event handlers for change detection
      const relevantChange = changes.some((change) => {
        if (change.entityType !== query.entityType) return false;

        // If we're fetching a specific ID, only update if that ID changed
        if (query.id) {
          return change.entityId === query.id;
        }

        // For list queries, any change to the entity type is relevant
        return true;
      });

      if (relevantChange) {
        logger.debug('Real-time update triggered for query:', query);
        fetchData();
      }
    });
  }, [query, realtime, skip, fetchData]);

  // Refetch interval
  useEffect(() => {
    if (!refetchInterval || skip) return;

    intervalRef.current = setInterval(fetchData, refetchInterval);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [fetchData, refetchInterval, skip]);

  // Clear cache function
  const clearCache = useCallback(() => {
    dataService.clearCache(query.entityType);
    if (!skip) {
      fetchData();
    }
  }, [query.entityType, skip, fetchData]);

  return {
    data,
    loading,
    error,
    refetch: fetchData,
    clearCache,
  };
}

/**
 * Hook for creating/updating entities
 */
export function useUnifiedMutation<T = any>() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mutate = useCallback(async (query: UnifiedQuery): Promise<T> => {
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
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';
      setError(errorMessage);
      throw err;
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    mutate,
    loading,
    error,
  };
}

/**
 * Convenience hooks for common entity types
 */
export function useContacts(
  filters?: Record<string, any>,
  relations?: string[]
) {
  return useUnifiedData({
    entityType: 'contact',
    operation: 'get',
    filters,
    relations,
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
  relations?: string[]
) {
  return useUnifiedData({
    entityType: 'company',
    operation: 'get',
    filters,
    relations,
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
