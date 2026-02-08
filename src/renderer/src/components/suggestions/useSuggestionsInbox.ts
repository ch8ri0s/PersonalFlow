/**
 * useSuggestionsInbox Hook
 *
 * Manages state and logic for the SuggestionsInbox component.
 * Extracted to keep component file under size limits.
 */

import { useState, useMemo, useCallback, useEffect } from 'react';
import {
  useSuggestions,
  type SuggestionStatus,
  type SuggestionType,
  type SuggestionQueryOptions,
} from '../../hooks/ai/useSuggestions';

export interface UseSuggestionsInboxReturn {
  // Filter state
  statusFilter: SuggestionStatus;
  setStatusFilter: (v: SuggestionStatus) => void;
  typeFilter: SuggestionType | 'all';
  setTypeFilter: (v: SuggestionType | 'all') => void;
  confidenceFilter: 'all' | 'high' | 'low';
  setConfidenceFilter: (v: 'all' | 'high' | 'low') => void;
  sortOrder: 'confidence' | 'created_at';
  setSortOrder: (v: 'confidence' | 'created_at') => void;

  // Selection state
  selectedIds: Set<string>;
  toggleSelection: (id: string) => void;
  selectAll: () => void;
  clearSelection: () => void;

  // Bulk action state
  isProcessing: boolean;
  bulkConfirmOpen: boolean;
  setBulkConfirmOpen: (v: boolean) => void;
  bulkAction: 'approve' | 'dismiss';

  // Data from useSuggestions
  suggestions: ReturnType<typeof useSuggestions>['suggestions'];
  counts: ReturnType<typeof useSuggestions>['counts'];
  isLoading: boolean;
  error: string | null;

  // Actions
  handleApprove: (id: string) => Promise<void>;
  handleDismiss: (id: string) => Promise<void>;
  handleDefer: (id: string) => Promise<void>;
  handleBulkApproveClick: () => void;
  handleBulkDismissClick: () => void;
  executeBulkOperation: () => Promise<void>;
  refresh: () => void;
}

export function useSuggestionsInbox(): UseSuggestionsInboxReturn {
  const [statusFilter, setStatusFilter] = useState<SuggestionStatus>('pending');
  const [typeFilter, setTypeFilter] = useState<SuggestionType | 'all'>('all');
  const [confidenceFilter, setConfidenceFilter] = useState<
    'all' | 'high' | 'low'
  >('all');
  const [sortOrder, setSortOrder] = useState<'confidence' | 'created_at'>(
    'confidence'
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState<'approve' | 'dismiss'>(
    'approve'
  );

  const queryOptions = useMemo<SuggestionQueryOptions>(() => {
    const options: SuggestionQueryOptions = {
      status: statusFilter,
      orderBy: sortOrder,
      orderDirection: 'DESC',
      limit: 50,
    };
    if (typeFilter !== 'all') options.type = typeFilter;
    if (confidenceFilter === 'high') options.minConfidence = 0.8;
    else if (confidenceFilter === 'low') options.maxConfidence = 0.6;
    return options;
  }, [statusFilter, typeFilter, confidenceFilter, sortOrder]);

  const {
    suggestions,
    counts,
    isLoading,
    error,
    fetchSuggestions,
    approveSuggestion,
    dismissSuggestion,
    deferSuggestion,
    bulkApprove,
    bulkDismiss,
    refresh,
  } = useSuggestions({
    initialQueryOptions: queryOptions,
    autoRefresh: true,
    refreshIntervalMs: 60000,
  });

  useEffect(() => {
    fetchSuggestions(queryOptions);
  }, [queryOptions, fetchSuggestions]);

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const selectAll = useCallback(
    () => setSelectedIds(new Set(suggestions.map((s) => s.id))),
    [suggestions]
  );

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const handleAction = useCallback(
    async (action: (id: string) => Promise<unknown>, id: string) => {
      setIsProcessing(true);
      await action(id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      setIsProcessing(false);
    },
    []
  );

  const handleApprove = useCallback(
    (id: string) => handleAction(approveSuggestion, id),
    [handleAction, approveSuggestion]
  );

  const handleDismiss = useCallback(
    (id: string) => handleAction(dismissSuggestion, id),
    [handleAction, dismissSuggestion]
  );

  const handleDefer = useCallback(
    (id: string) => handleAction(deferSuggestion, id),
    [handleAction, deferSuggestion]
  );

  const handleBulkApproveClick = useCallback(() => {
    if (selectedIds.size > 0) {
      setBulkAction('approve');
      setBulkConfirmOpen(true);
    }
  }, [selectedIds.size]);

  const handleBulkDismissClick = useCallback(() => {
    if (selectedIds.size > 0) {
      setBulkAction('dismiss');
      setBulkConfirmOpen(true);
    }
  }, [selectedIds.size]);

  const executeBulkOperation = useCallback(async () => {
    if (selectedIds.size === 0) return;
    setIsProcessing(true);
    await (bulkAction === 'approve' ? bulkApprove : bulkDismiss)(
      Array.from(selectedIds)
    );
    setSelectedIds(new Set());
    setIsProcessing(false);
    setBulkConfirmOpen(false);
  }, [selectedIds, bulkAction, bulkApprove, bulkDismiss]);

  return {
    // Filter state
    statusFilter,
    setStatusFilter,
    typeFilter,
    setTypeFilter,
    confidenceFilter,
    setConfidenceFilter,
    sortOrder,
    setSortOrder,

    // Selection state
    selectedIds,
    toggleSelection,
    selectAll,
    clearSelection,

    // Bulk action state
    isProcessing,
    bulkConfirmOpen,
    setBulkConfirmOpen,
    bulkAction,

    // Data
    suggestions,
    counts,
    isLoading,
    error,

    // Actions
    handleApprove,
    handleDismiss,
    handleDefer,
    handleBulkApproveClick,
    handleBulkDismissClick,
    executeBulkOperation,
    refresh,
  };
}
