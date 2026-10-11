// SPDX-License-Identifier: EUPL-1.2
/**
 * useSuggestions Hook
 *
 * React hook for managing AI suggestions in the Suggestions Inbox.
 * Implements human-in-the-loop pattern for AI actions.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { useToast } from '../app/useToast';
import { useTranslation } from '../app/useTranslation';
import { dataService } from '../../services/UnifiedDataService';
import { suggestionClient } from '../../ipc/clients';

/**
 * Suggestion types that can be extracted by AI
 */
export type SuggestionType =
  | 'contact'
  | 'company'
  | 'relationship'
  | 'email'
  | 'phone'
  // Story 55.6 — "possible job change — verify on LinkedIn" hint.
  | 'job_change';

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
  const { tSuggestions } = useTranslation();

  // Refs to break dependency cycles — callbacks read latest values without re-creating
  const queryOptionsRef = useRef(queryOptions);
  queryOptionsRef.current = queryOptions;
  const tSuggestionsRef = useRef(tSuggestions);
  tSuggestionsRef.current = tSuggestions;
  const toastRef = useRef(toastService);
  toastRef.current = toastService;

  /**
   * Fetch suggestions with given options
   */
  const fetchSuggestions = useCallback(
    async (newOptions?: SuggestionQueryOptions) => {
      setIsLoading(true);
      setError(null);

      const opts = newOptions || queryOptionsRef.current;
      if (newOptions) {
        setQueryOptions(newOptions);
      }

      try {
        const result = (await suggestionClient.list(opts as any)) as any;

        if (result.success && result.data) {
          setSuggestions(result.data);
        } else {
          setError(result.error || tSuggestionsRef.current('fetchFailed'));
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : tSuggestionsRef.current('fetchFailed');
        setError(message);
      } finally {
        setIsLoading(false);
      }
    },
    []
  );

  /**
   * Fetch suggestion counts
   */
  const fetchCounts = useCallback(async () => {
    try {
      const result = (await suggestionClient.counts({})) as any;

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
      const ts = tSuggestionsRef.current;
      const toast = toastRef.current;
      try {
        const result = (await suggestionClient.approve({ id })) as any;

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

          toast.success(ts('approveSuccess'), {
            description: ts('approveDescription'),
          });

          return result.data;
        } else {
          toast.error(ts('approvalFailed'), {
            description: result.error || ts('approvalFailedDefault'),
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : ts('approvalFailedDefault');
        toast.error(ts('approvalFailed'), {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts]
  );

  /**
   * Dismiss a suggestion
   */
  const dismissSuggestion = useCallback(
    async (id: string): Promise<Suggestion | null> => {
      const ts = tSuggestionsRef.current;
      const toast = toastRef.current;
      try {
        const result = (await suggestionClient.dismiss({ id })) as any;

        if (result.success && result.data) {
          // Remove from local list
          setSuggestions((prev) => prev.filter((s) => s.id !== id));

          // Update counts
          fetchCounts();

          toast.success(ts('dismissSuccess'));

          return result.data;
        } else {
          toast.error(ts('dismissalFailed'), {
            description: result.error || ts('dismissalFailedDefault'),
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : ts('dismissalFailedDefault');
        toast.error(ts('dismissalFailed'), {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts]
  );

  /**
   * Defer a suggestion
   */
  const deferSuggestion = useCallback(
    async (id: string): Promise<Suggestion | null> => {
      const ts = tSuggestionsRef.current;
      const toast = toastRef.current;
      try {
        const result = (await suggestionClient.defer({ id })) as any;

        if (result.success && result.data) {
          // Update in local list
          setSuggestions((prev) =>
            prev.map((s) =>
              s.id === id ? { ...s, status: 'deferred' as SuggestionStatus } : s
            )
          );

          // Update counts
          fetchCounts();

          toast.info(ts('deferSuccess'), {
            description: ts('deferDescription'),
          });

          return result.data;
        } else {
          toast.error(ts('deferralFailed'), {
            description: result.error || ts('deferralFailedDefault'),
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : ts('deferralFailedDefault');
        toast.error(ts('deferralFailed'), {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts]
  );

  /**
   * Bulk approve suggestions
   */
  const bulkApprove = useCallback(
    async (ids: string[]): Promise<BulkOperationResult | null> => {
      if (ids.length === 0) return null;
      const ts = tSuggestionsRef.current;
      const toast = toastRef.current;

      try {
        const result = (await suggestionClient.bulkApprove({
          ids,
        })) as any;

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
            toast.warning(ts('bulkPartialApprove', { succeeded, failed }));
          } else {
            toast.success(ts('bulkApproveSuccess', { count: succeeded }));
          }

          return result.data;
        } else {
          toast.error(ts('bulkApprovalFailed'), {
            description: result.error || ts('bulkApprovalFailedDefault'),
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : ts('bulkApprovalFailedDefault');
        toast.error(ts('bulkApprovalFailed'), {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts]
  );

  /**
   * Bulk dismiss suggestions
   */
  const bulkDismiss = useCallback(
    async (ids: string[]): Promise<BulkOperationResult | null> => {
      if (ids.length === 0) return null;
      const ts = tSuggestionsRef.current;
      const toast = toastRef.current;

      try {
        const result = (await suggestionClient.bulkDismiss({
          ids,
        })) as any;

        if (result.success && result.data) {
          // Remove dismissed from local list
          setSuggestions((prev) => prev.filter((s) => !ids.includes(s.id)));

          // Update counts
          fetchCounts();

          const { succeeded, failed } = result.data;
          if (failed > 0) {
            toast.warning(ts('bulkPartialDismiss', { succeeded, failed }));
          } else {
            toast.success(ts('bulkDismissSuccess', { count: succeeded }));
          }

          return result.data;
        } else {
          toast.error(ts('bulkDismissalFailed'), {
            description: result.error || ts('bulkDismissalFailedDefault'),
          });
          return null;
        }
      } catch (err) {
        const message =
          err instanceof Error ? err.message : ts('bulkDismissalFailedDefault');
        toast.error(ts('bulkDismissalFailed'), {
          description: message,
        });
        return null;
      }
    },
    [fetchCounts]
  );

  /**
   * Refresh suggestions and counts
   */
  const refresh = useCallback(async () => {
    await Promise.all([fetchSuggestions(), fetchCounts()]);
  }, [fetchSuggestions, fetchCounts]);

  // Initial fetch — run once on mount
  useEffect(() => {
    fetchSuggestions();
    fetchCounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
