/**
 * useSuggestions Hook
 *
 * React hook for managing AI suggestions in the Suggestions Inbox.
 * Implements human-in-the-loop pattern for AI actions.
 */

import { useState, useCallback, useEffect } from 'react';
import { useToast } from '../app/useToast';
import { dataService } from '../../services/UnifiedDataService';

/**
 * Suggestion types that can be extracted by AI
 */
export type SuggestionType =
  | 'contact'
  | 'company'
  | 'relationship'
  | 'email'
  | 'phone';

/**
 * Status of a suggestion in the approval workflow
 */
export type SuggestionStatus =
  | 'pending'
  | 'approved'
  | 'dismissed'
  | 'deferred';

/**
 * AI Suggestion entity
 */
export interface Suggestion {
  id: string;
  suggestionType: SuggestionType;
  payload: Record<string, unknown>;
  confidence: number;
  status: SuggestionStatus;
  sourceContext?: string;
  parentOperationId?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Approval result
 */
export interface ApprovalResult {
  suggestion: Suggestion;
  entity?: {
    id: string;
    [key: string]: unknown;
  };
}

/**
 * Bulk operation result
 */
export interface BulkOperationResult {
  processed: number;
  succeeded: number;
  failed: number;
  errors: Array<{ id: string; error: string }>;
}

/**
 * Suggestion counts by status
 */
export interface SuggestionCounts {
  pending: number;
  approved: number;
  dismissed: number;
  deferred: number;
  total: number;
}

/**
 * Query options for listing suggestions
 */
export interface SuggestionQueryOptions {
  status?: SuggestionStatus | SuggestionStatus[];
  type?: SuggestionType | SuggestionType[];
  minConfidence?: number;
  maxConfidence?: number;
  limit?: number;
  offset?: number;
  orderBy?: 'confidence' | 'created_at' | 'updated_at';
  orderDirection?: 'ASC' | 'DESC';
}

interface UseSuggestionsOptions {
  autoRefresh?: boolean;
  refreshIntervalMs?: number;
  initialQueryOptions?: SuggestionQueryOptions;
}

interface UseSuggestionsReturn {
  // Data
  suggestions: Suggestion[];
  counts: SuggestionCounts | null;
  isLoading: boolean;
  error: string | null;

  // Actions
  fetchSuggestions: (options?: SuggestionQueryOptions) => Promise<void>;
  fetchCounts: () => Promise<void>;
  approveSuggestion: (id: string) => Promise<ApprovalResult | null>;
  dismissSuggestion: (id: string) => Promise<Suggestion | null>;
  deferSuggestion: (id: string) => Promise<Suggestion | null>;
  bulkApprove: (ids: string[]) => Promise<BulkOperationResult | null>;
  bulkDismiss: (ids: string[]) => Promise<BulkOperationResult | null>;
  refresh: () => Promise<void>;
}

/**
 * Hook for managing AI suggestions
 */
export function useSuggestions(
  options: UseSuggestionsOptions = {}
): UseSuggestionsReturn {
  const {
    autoRefresh = false,
    refreshIntervalMs = 30000,
    initialQueryOptions = { status: 'pending' },
  } = options;

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [counts, setCounts] = useState<SuggestionCounts | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queryOptions, setQueryOptions] =
    useState<SuggestionQueryOptions>(initialQueryOptions);

  const toastService = useToast();

  /**
   * Fetch suggestions with given options
   */
  const fetchSuggestions = useCallback(
    async (newOptions?: SuggestionQueryOptions) => {
      setIsLoading(true);
      setError(null);

      const opts = newOptions || queryOptions;
      if (newOptions) {
        setQueryOptions(newOptions);
      }

      try {
        const result = await window.kg.invoke('suggestion:list', opts);

        if (result.success && result.data) {
          setSuggestions(result.data);
        } else {
          setError(result.error || 'Failed to fetch suggestions');
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to fetch suggestions';
        setError(message);
      } finally {
        setIsLoading(false);
      }
    },
    [queryOptions]
  );

  /**
   * Fetch suggestion counts
   */
  const fetchCounts = useCallback(async () => {
    try {
      const result = await window.kg.invoke('suggestion:counts', {});

      if (result.success && result.data) {
        setCounts(result.data);
      }
    } catch (_err) {
      // Silently fail - counts are non-critical
    }
  }, []);

  /**
   * Approve a suggestion
   */
  const approveSuggestion = useCallback(
    async (id: string): Promise<ApprovalResult | null> => {
      try {
        const result = await window.kg.invoke('suggestion:approve', { id });

        if (result.success && result.data) {
          // Remove from local list
          setSuggestions((prev) => prev.filter((s) => s.id !== id));

          // Update counts
          fetchCounts();

          // Notify data service so contact/company lists refresh immediately
          const entityId = result.data.entity?.id || id;
          dataService.notifyExternalChange({
            entityType: 'contact',
            operation: 'created',
            entityId,
          });
          dataService.notifyExternalChange({
            entityType: 'company',
            operation: 'created',
            entityId,
          });

          toastService.success('Suggestion approved', {
            description: 'Entity has been created in your Knowledge Graph.',
          });

          return result.data;
        } else {
          toastService.error('Approval failed', {
            description: result.error || 'Failed to approve suggestion',
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to approve suggestion';
        toastService.error('Approval failed', {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts, toastService]
  );

  /**
   * Dismiss a suggestion
   */
  const dismissSuggestion = useCallback(
    async (id: string): Promise<Suggestion | null> => {
      try {
        const result = await window.kg.invoke('suggestion:dismiss', { id });

        if (result.success && result.data) {
          // Remove from local list
          setSuggestions((prev) => prev.filter((s) => s.id !== id));

          // Update counts
          fetchCounts();

          toastService.success('Suggestion dismissed');

          return result.data;
        } else {
          toastService.error('Dismissal failed', {
            description: result.error || 'Failed to dismiss suggestion',
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to dismiss suggestion';
        toastService.error('Dismissal failed', {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts, toastService]
  );

  /**
   * Defer a suggestion
   */
  const deferSuggestion = useCallback(
    async (id: string): Promise<Suggestion | null> => {
      try {
        const result = await window.kg.invoke('suggestion:defer', { id });

        if (result.success && result.data) {
          // Update in local list
          setSuggestions((prev) =>
            prev.map((s) =>
              s.id === id ? { ...s, status: 'deferred' as SuggestionStatus } : s
            )
          );

          // Update counts
          fetchCounts();

          toastService.info('Suggestion deferred', {
            description: 'The suggestion has been saved for later review.',
          });

          return result.data;
        } else {
          toastService.error('Deferral failed', {
            description: result.error || 'Failed to defer suggestion',
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to defer suggestion';
        toastService.error('Deferral failed', {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts, toastService]
  );

  /**
   * Bulk approve suggestions
   */
  const bulkApprove = useCallback(
    async (ids: string[]): Promise<BulkOperationResult | null> => {
      if (ids.length === 0) return null;

      try {
        const result = await window.kg.invoke('suggestion:bulkApprove', {
          ids,
        });

        if (result.success && result.data) {
          // Remove approved from local list
          setSuggestions((prev) => prev.filter((s) => !ids.includes(s.id)));

          // Update counts
          fetchCounts();

          // Notify data service so contact/company lists refresh immediately
          dataService.notifyExternalChange({
            entityType: 'contact',
            operation: 'created',
            entityId: 'bulk-approve',
          });
          dataService.notifyExternalChange({
            entityType: 'company',
            operation: 'created',
            entityId: 'bulk-approve',
          });

          const { succeeded, failed } = result.data;
          if (failed > 0) {
            toastService.warning(`${succeeded} approved, ${failed} failed`);
          } else {
            toastService.success(`${succeeded} suggestions approved`);
          }

          return result.data;
        } else {
          toastService.error('Bulk approval failed', {
            description: result.error || 'Failed to approve suggestions',
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to approve suggestions';
        toastService.error('Bulk approval failed', {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts, toastService]
  );

  /**
   * Bulk dismiss suggestions
   */
  const bulkDismiss = useCallback(
    async (ids: string[]): Promise<BulkOperationResult | null> => {
      if (ids.length === 0) return null;

      try {
        const result = await window.kg.invoke('suggestion:bulkDismiss', {
          ids,
        });

        if (result.success && result.data) {
          // Remove dismissed from local list
          setSuggestions((prev) => prev.filter((s) => !ids.includes(s.id)));

          // Update counts
          fetchCounts();

          const { succeeded, failed } = result.data;
          if (failed > 0) {
            toastService.warning(`${succeeded} dismissed, ${failed} failed`);
          } else {
            toastService.success(`${succeeded} suggestions dismissed`);
          }

          return result.data;
        } else {
          toastService.error('Bulk dismissal failed', {
            description: result.error || 'Failed to dismiss suggestions',
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : 'Failed to dismiss suggestions';
        toastService.error('Bulk dismissal failed', {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts, toastService]
  );

  /**
   * Refresh suggestions and counts
   */
  const refresh = useCallback(async () => {
    await Promise.all([fetchSuggestions(), fetchCounts()]);
  }, [fetchSuggestions, fetchCounts]);

  // Initial fetch
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Auto-refresh
  useEffect(() => {
    if (!autoRefresh) return;

    const intervalId = setInterval(() => {
      refresh();
    }, refreshIntervalMs);

    return () => clearInterval(intervalId);
  }, [autoRefresh, refreshIntervalMs, refresh]);

  return {
    suggestions,
    counts,
    isLoading,
    error,
    fetchSuggestions,
    fetchCounts,
    approveSuggestion,
    dismissSuggestion,
    deferSuggestion,
    bulkApprove,
    bulkDismiss,
    refresh,
  };
}
