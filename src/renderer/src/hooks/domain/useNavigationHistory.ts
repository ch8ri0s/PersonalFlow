// SPDX-License-Identifier: EUPL-1.2
/**
 * useNavigationHistory Hook
 * Story 3.8: Recent and Frequent Navigation
 *
 * Provides access to navigation history data and tracking.
 * Uses camelCase for frontend consumption per naming conventions.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useToast } from '../app/useToast';
import { useTranslation } from 'react-i18next';
import { navigationDirectClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';

/**
 * Navigation entry (camelCase for frontend)
 * entityType is string to match window.d.ts and IPC layer
 */
export interface NavigationEntry {
  entityId: string;
  entityType: string;
  entityName: string;
  lastVisited: string;
  visitCount: number;
}

/**
 * Options for fetching navigation history
 */
interface NavigationHistoryOptions {
  /** Maximum number of entries to fetch */
  limit?: number;
  /** Filter by entity type */
  entityType?: 'Contact' | 'Company';
  /** Auto-fetch on mount */
  autoFetch?: boolean;
}

/**
 * Hook for managing navigation history
 */
export function useNavigationHistory(options: NavigationHistoryOptions = {}) {
  const { limit, entityType, autoFetch = true } = options;
  const { t } = useTranslation();
  const toast = useToast();

  // Use refs for t and toast to avoid unnecessary callback re-creation on language change
  const tRef = useRef(t);
  tRef.current = t;
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [recentEntries, setRecentEntries] = useState<NavigationEntry[]>([]);
  const [frequentEntries, setFrequentEntries] = useState<NavigationEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * Fetch recent navigation entries
   */
  const fetchRecent = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await navigationDirectClient.getRecent({
        limit,
        entityType,
      });

      if (result.success && result.data) {
        setRecentEntries(result.data);
      } else {
        setError(result.error || tRef.current('navigation.errors.fetchFailed'));
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : tRef.current('navigation.errors.fetchFailed');
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [limit, entityType]);

  /**
   * Fetch frequent navigation entries
   */
  const fetchFrequent = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await navigationDirectClient.getFrequent({
        limit,
        entityType,
      });

      if (result.success && result.data) {
        setFrequentEntries(result.data);
      } else {
        setError(result.error || tRef.current('navigation.errors.fetchFailed'));
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : tRef.current('navigation.errors.fetchFailed');
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [limit, entityType]);

  /**
   * Fetch both recent and frequent entries
   */
  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [recentResult, frequentResult] = await Promise.all([
        navigationDirectClient.getRecent({ limit, entityType }),
        navigationDirectClient.getFrequent({ limit, entityType }),
      ]);

      if (recentResult.success && recentResult.data) {
        setRecentEntries(recentResult.data);
      }
      if (frequentResult.success && frequentResult.data) {
        setFrequentEntries(frequentResult.data);
      }

      if (!recentResult.success || !frequentResult.success) {
        setError(tRef.current('navigation.errors.fetchFailed'));
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : tRef.current('navigation.errors.fetchFailed');
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [limit, entityType]);

  /**
   * Track a visit to an entity
   */
  const trackVisit = useCallback(
    async (
      entityId: string,
      entityType: 'Contact' | 'Company',
      entityName?: string
    ) => {
      try {
        const result = await navigationDirectClient.trackVisit({
          entityId,
          entityType,
          entityName,
        });

        if (!result.success) {
          // Silently fail - tracking shouldn't interrupt user flow
          logger.warn('Failed to track navigation visit', {
            error: result.error,
          });
        }
      } catch (_err) {
        // Silently fail - tracking shouldn't interrupt user flow
        logger.warn('Failed to track navigation visit', {
          error: String(_err),
        });
      }
    },
    []
  );

  /**
   * Clear all navigation history
   */
  const clearHistory = useCallback(async () => {
    try {
      const result = await navigationDirectClient.clearHistory();

      if (result.success) {
        setRecentEntries([]);
        setFrequentEntries([]);
        toastRef.current.success(tRef.current('navigation.historyCleared'));
      } else {
        toastRef.current.error(tRef.current('navigation.errors.clearFailed'));
      }
    } catch (_err) {
      toastRef.current.error(tRef.current('navigation.errors.clearFailed'));
    }
  }, []);

  /**
   * Remove a specific entry from navigation history
   */
  const removeEntry = useCallback(async (entityId: string) => {
    try {
      const result = await navigationDirectClient.removeEntry({ entityId });

      if (result.success) {
        // Update local state
        setRecentEntries((prev) => prev.filter((e) => e.entityId !== entityId));
        setFrequentEntries((prev) =>
          prev.filter((e) => e.entityId !== entityId)
        );
      } else {
        toastRef.current.error(tRef.current('navigation.errors.removeFailed'));
      }
    } catch (_err) {
      toastRef.current.error(tRef.current('navigation.errors.removeFailed'));
    }
  }, []);

  // Auto-fetch on mount if enabled
  useEffect(() => {
    if (autoFetch) {
      refresh();
    }
  }, [autoFetch, refresh]);

  return useMemo(
    () => ({
      // State
      recentEntries,
      frequentEntries,
      isLoading,
      error,

      // Actions
      trackVisit,
      fetchRecent,
      fetchFrequent,
      refresh,
      clearHistory,
      removeEntry,
    }),
    [
      recentEntries,
      frequentEntries,
      isLoading,
      error,
      trackVisit,
      fetchRecent,
      fetchFrequent,
      refresh,
      clearHistory,
      removeEntry,
    ]
  );
}

/**
 * Simplified hook for just tracking visits
 * Use this in detail pages to track when a user views an entity
 */
export function useTrackNavigation() {
  const trackVisit = useCallback(
    async (
      entityId: string,
      entityType: 'Contact' | 'Company',
      entityName?: string
    ) => {
      try {
        await navigationDirectClient.trackVisit({
          entityId,
          entityType,
          entityName,
        });
      } catch (_err) {
        // Silently fail - tracking shouldn't interrupt user flow
        logger.warn('Failed to track navigation visit', {
          error: String(_err),
        });
      }
    },
    []
  );

  return { trackVisit };
}
