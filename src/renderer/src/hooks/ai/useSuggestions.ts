// SPDX-License-Identifier: EUPL-1.2
/**
 * useSuggestions Hook
 *
 * React hook for managing AI suggestions in the Suggestions Inbox.
 * Implements human-in-the-loop pattern for AI actions.
 *
 * Stays current without polling (Story 80.4): every suggestion write
 * broadcasts `kg:change` with `entityType: 'suggestion'`, and the hook
 * refetches the list and counts once per delivered batch. Those refetches are
 * silent (no loading state, a failure keeps the list on screen) and list
 * loads are latest-wins.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { useToast } from '../app/useToast';
import { useTranslation } from '../app/useTranslation';
import { dataService } from '../../services/UnifiedDataService';
import { suggestionClient } from '../../ipc/clients';
import { logger } from '../../utils/logger';
import type { AGENT_SOURCE_PREFIX } from '../../../../shared/agentSurface/agentProposal';
import type { DuplicateRelationRefusal } from '../../ipc/operations/relationOperations';
import { showApprovalToast } from './approvalToast';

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
  | 'job_change'
  // Story 95.7 — a person relation an assistant proposed.
  | 'new_relation';

/**
 * Status of a suggestion in the approval workflow
 */
export type SuggestionStatus =
  'pending' | 'approved' | 'dismissed' | 'deferred';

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
  /** Story 95.7: a relation proposal accepted while already recorded. */
  duplicate?: DuplicateRelationRefusal;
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
  /** Story 77.1: only sources starting with this prefix (`agent:`). */
  sourceContextPrefix?: typeof AGENT_SOURCE_PREFIX;
  limit?: number;
  offset?: number;
  orderBy?: 'confidence' | 'created_at' | 'updated_at';
  orderDirection?: 'ASC' | 'DESC';
}

interface UseSuggestionsOptions {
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
  const { initialQueryOptions = { status: 'pending' } } = options;

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [counts, setCounts] = useState<SuggestionCounts | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [queryOptions, setQueryOptions] =
    useState<SuggestionQueryOptions>(initialQueryOptions);

  const toastService = useToast();
  const { t, tSuggestions } = useTranslation();

  // Refs to break dependency cycles — callbacks read latest values without re-creating
  const queryOptionsRef = useRef(queryOptions);
  queryOptionsRef.current = queryOptions;
  const tSuggestionsRef = useRef(tSuggestions);
  tSuggestionsRef.current = tSuggestions;
  const tRef = useRef(t);
  tRef.current = t;
  const toastRef = useRef(toastService);
  toastRef.current = toastService;
  // Latest-wins guards: only the newest list / counts request may write state.
  const listRequestSeq = useRef(0);
  const countsRequestSeq = useRef(0);
  // True while a foreground load has not been answered. A live refetch that
  // overtakes it takes over its duty to report a failure.
  const foregroundPending = useRef(false);

  /**
   * Load the list. A silent load (a live refetch) shows no loading state and
   * keeps the current list and error when it fails. A response that a newer
   * request has overtaken is dropped.
   */
  const loadList = useCallback(
    async (opts: SuggestionQueryOptions, silent: boolean) => {
      const seq = ++listRequestSeq.current;
      if (!silent) {
        foregroundPending.current = true;
        setIsLoading(true);
        setError(null);
      }

      let nextSuggestions: Suggestion[] | null = null;
      let nextError: string | null = null;
      try {
        const result = (await suggestionClient.list(opts as any)) as any;

        if (result.success && result.data) {
          nextSuggestions = result.data;
        } else {
          nextError = result.error || tSuggestionsRef.current('fetchFailed');
        }
      } catch (err) {
        nextError =
          err instanceof Error
            ? err.message
            : tSuggestionsRef.current('fetchFailed');
      }

      if (seq !== listRequestSeq.current) return;
      const reportFailure = foregroundPending.current;
      foregroundPending.current = false;
      if (nextSuggestions) {
        setSuggestions(nextSuggestions);
        setError(null);
      } else if (reportFailure) {
        setError(nextError);
      } else {
        logger.warn('Live suggestion refetch failed; keeping the list', {
          error: nextError,
        });
      }
      setIsLoading(false);
    },
    []
  );

  /**
   * Fetch suggestions with given options
   */
  const fetchSuggestions = useCallback(
    async (newOptions?: SuggestionQueryOptions) => {
      if (newOptions) {
        // Update the ref now: a live refetch can run before the next render.
        queryOptionsRef.current = newOptions;
        setQueryOptions(newOptions);
      }
      await loadList(newOptions || queryOptionsRef.current, false);
    },
    [loadList]
  );

  /**
   * Fetch suggestion counts
   */
  const fetchCounts = useCallback(async () => {
    const seq = ++countsRequestSeq.current;
    try {
      const result = (await suggestionClient.counts({})) as any;

      if (seq !== countsRequestSeq.current) return;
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

          showApprovalToast(toast, { t: tRef.current, ts }, result.data);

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

  // Live updates: one silent refetch per delivered `suggestion` change batch.
  useEffect(() => {
    return dataService.subscribe('suggestion', () => {
      void loadList(queryOptionsRef.current, true);
      void fetchCounts();
    });
  }, [loadList, fetchCounts]);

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
