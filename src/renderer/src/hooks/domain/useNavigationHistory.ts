/**
 * useNavigationHistory Hook
 * Story 3.8: Recent and Frequent Navigation
 *
 * Provides access to navigation history data and tracking.
 * Uses camelCase for frontend consumption per naming conventions.
 */
import { useCallback, useEffect, useState } from 'react';
import { useToast } from '../useToast';
import { useTranslation } from 'react-i18next';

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
      const result = await window.kg.navigation.getRecent({
        limit,
        entityType,
      });

      if (result.success && result.data) {
        setRecentEntries(result.data);
      } else {
        setError(result.error || t('navigation.errors.fetchFailed'));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t('navigation.errors.fetchFailed');
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [limit, entityType, t]);

  /**
   * Fetch frequent navigation entries
   */
  const fetchFrequent = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await window.kg.navigation.getFrequent({
        limit,
        entityType,
      });

      if (result.success && result.data) {
        setFrequentEntries(result.data);
      } else {
        setError(result.error || t('navigation.errors.fetchFailed'));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t('navigation.errors.fetchFailed');
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [limit, entityType, t]);

  /**
   * Fetch both recent and frequent entries
   */
  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [recentResult, frequentResult] = await Promise.all([
        window.kg.navigation.getRecent({ limit, entityType }),
        window.kg.navigation.getFrequent({ limit, entityType }),
      ]);

      if (recentResult.success && recentResult.data) {
        setRecentEntries(recentResult.data);
      }
      if (frequentResult.success && frequentResult.data) {
        setFrequentEntries(frequentResult.data);
      }

      if (!recentResult.success || !frequentResult.success) {
        setError(t('navigation.errors.fetchFailed'));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t('navigation.errors.fetchFailed');
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [limit, entityType, t]);

  /**
   * Track a visit to an entity
   */
  const trackVisit = useCallback(
    async (entityId: string, entityType: 'Contact' | 'Company', entityName?: string) => {
      try {
        const result = await window.kg.navigation.trackVisit({
          entityId,
          entityType,
          entityName,
        });

        if (!result.success) {
          // Silently fail - tracking shouldn't interrupt user flow
          console.warn('Failed to track navigation visit:', result.error);
        }
      } catch (err) {
        // Silently fail - tracking shouldn't interrupt user flow
        console.warn('Failed to track navigation visit:', err);
      }
    },
    []
  );

  /**
   * Clear all navigation history
   */
  const clearHistory = useCallback(async () => {
    try {
      const result = await window.kg.navigation.clearHistory();

      if (result.success) {
        setRecentEntries([]);
        setFrequentEntries([]);
        toast.success(t('navigation.historyCleared'));
      } else {
        toast.error(t('navigation.errors.clearFailed'));
      }
    } catch (err) {
      toast.error(t('navigation.errors.clearFailed'));
    }
  }, [t, toast]);

  /**
   * Remove a specific entry from navigation history
   */
  const removeEntry = useCallback(
    async (entityId: string) => {
      try {
        const result = await window.kg.navigation.removeEntry({ entityId });

        if (result.success) {
          // Update local state
          setRecentEntries((prev) => prev.filter((e) => e.entityId !== entityId));
          setFrequentEntries((prev) => prev.filter((e) => e.entityId !== entityId));
        } else {
          toast.error(t('navigation.errors.removeFailed'));
        }
      } catch (err) {
        toast.error(t('navigation.errors.removeFailed'));
      }
    },
    [t, toast]
  );

  // Auto-fetch on mount if enabled
  useEffect(() => {
    if (autoFetch) {
      refresh();
    }
  }, [autoFetch, refresh]);

  return {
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
  };
}

/**
 * Simplified hook for just tracking visits
 * Use this in detail pages to track when a user views an entity
 */
export function useTrackNavigation() {
  const trackVisit = useCallback(
    async (entityId: string, entityType: 'Contact' | 'Company', entityName?: string) => {
      try {
        await window.kg.navigation.trackVisit({
          entityId,
          entityType,
          entityName,
        });
      } catch (err) {
        // Silently fail - tracking shouldn't interrupt user flow
        console.warn('Failed to track navigation visit:', err);
      }
    },
    []
  );

  return { trackVisit };
}
