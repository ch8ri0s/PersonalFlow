/**
 * useSuggestionsInbox Hook
 *
 * Manages state and logic for the SuggestionsInbox component.
 * Extracted to keep component file under size limits.
 */

import { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import {
  useSuggestions,
  type SuggestionStatus,
  type SuggestionType,
  type SuggestionQueryOptions,
} from '../../hooks/ai/useSuggestions';

const STORAGE_KEY = 'personalflow:suggestions:filters';

/** Fire a Gmail scan via IPC. Polls for completion and calls onDone when finished. */
async function fireGmailScan(
  inProgressRef: { current: boolean },
  onDone: () => void
): Promise<void> {
  if (inProgressRef.current) return;
  inProgressRef.current = true;
  try {
    const result = await window.kg.invoke('gmail:refresh', { force: true });
    if (!result.success) { inProgressRef.current = false; return; }
    const pollInterval = setInterval(async () => {
      const pr = await window.kg.invoke('gmail:scan:progress', {});
      const s = pr?.data?.status;
      if (s === 'completed' || s === 'error' || s === 'cancelled' || s === 'idle') {
        clearInterval(pollInterval);
        inProgressRef.current = false;
        setTimeout(onDone, 1000);
      }
    }, 2000);
    setTimeout(() => { clearInterval(pollInterval); inProgressRef.current = false; }, 300000);
  } catch {
    inProgressRef.current = false;
  }
}

interface StoredFilters {
  statusFilter: SuggestionStatus;
  typeFilter: SuggestionType | 'all';
  confidenceFilter: 'all' | 'high' | 'low';
  sortOrder: 'confidence' | 'created_at' | 'relevance';
}

function loadStoredFilters(): Partial<StoredFilters> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<StoredFilters>;
  } catch {
    return {};
  }
}

function saveFilters(filters: StoredFilters): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filters));
  } catch { /* localStorage may be unavailable */ }
}

/** Selection + bulk action state, extracted to reduce main hook size. */
function useSelectionState(suggestions: Array<{ id: string }>) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState<'approve' | 'dismiss'>('approve');

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }, []);
  const selectAll = useCallback(() => setSelectedIds(new Set(suggestions.map((s) => s.id))), [suggestions]);
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const handleBulkClick = useCallback((action: 'approve' | 'dismiss') => {
    if (selectedIds.size > 0) { setBulkAction(action); setBulkConfirmOpen(true); }
  }, [selectedIds.size]);

  return {
    selectedIds, setSelectedIds, isProcessing, setIsProcessing,
    bulkConfirmOpen, setBulkConfirmOpen, bulkAction,
    toggleSelection, selectAll, clearSelection,
    handleBulkApproveClick: useCallback(() => handleBulkClick('approve'), [handleBulkClick]),
    handleBulkDismissClick: useCallback(() => handleBulkClick('dismiss'), [handleBulkClick]),
  };
}

export interface UseSuggestionsInboxReturn {
  // Filter state
  statusFilter: SuggestionStatus;
  setStatusFilter: (v: SuggestionStatus) => void;
  typeFilter: SuggestionType | 'all';
  setTypeFilter: (v: SuggestionType | 'all') => void;
  confidenceFilter: 'all' | 'high' | 'low';
  setConfidenceFilter: (v: 'all' | 'high' | 'low') => void;
  sortOrder: 'confidence' | 'created_at' | 'relevance';
  setSortOrder: (v: 'confidence' | 'created_at' | 'relevance') => void;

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
  const [statusFilter, setStatusFilter] = useState<SuggestionStatus>(
    () => loadStoredFilters().statusFilter ?? 'pending'
  );
  const [typeFilter, setTypeFilter] = useState<SuggestionType | 'all'>(
    () => loadStoredFilters().typeFilter ?? 'all'
  );
  const [confidenceFilter, setConfidenceFilter] = useState<
    'all' | 'high' | 'low'
  >(() => loadStoredFilters().confidenceFilter ?? 'all');
  const [sortOrder, setSortOrder] = useState<'confidence' | 'created_at' | 'relevance'>(
    () => loadStoredFilters().sortOrder ?? 'relevance'
  );
  // Persist filter preferences to local storage
  useEffect(() => {
    saveFilters({ statusFilter, typeFilter, confidenceFilter, sortOrder });
  }, [statusFilter, typeFilter, confidenceFilter, sortOrder]);

  const queryOptions = useMemo<SuggestionQueryOptions>(() => {
    // 'relevance' maps to 'confidence' since composite score is stored as confidence
    const effectiveSortOrder = sortOrder === 'relevance' ? 'confidence' : sortOrder;
    const options: SuggestionQueryOptions = {
      status: statusFilter,
      orderBy: effectiveSortOrder,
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
    refresh: refreshSuggestions,
  } = useSuggestions({
    initialQueryOptions: queryOptions,
    autoRefresh: true,
    refreshIntervalMs: 60000,
  });

  const scanTriggeredRef = useRef(false);
  const scanInProgressRef = useRef(false);

  const triggerGmailScan = useCallback(
    () => fireGmailScan(scanInProgressRef, refreshSuggestions),
    [refreshSuggestions],
  );

  useEffect(() => {
    fetchSuggestions(queryOptions);
  }, [queryOptions, fetchSuggestions]);

  // Enhanced refresh: re-query DB, and if no pending suggestions, also trigger a Gmail scan
  const refresh = useCallback(() => {
    refreshSuggestions();
    if ((counts?.pending ?? 0) === 0) triggerGmailScan();
  }, [refreshSuggestions, counts?.pending, triggerGmailScan]);

  // Auto-trigger a Gmail scan on first load when there are no pending suggestions
  useEffect(() => {
    if (scanTriggeredRef.current || isLoading) return;
    if (suggestions.length === 0) {
      scanTriggeredRef.current = true;
      triggerGmailScan();
    }
  }, [isLoading, suggestions.length, triggerGmailScan]);

  const sel = useSelectionState(suggestions);

  const handleAction = useCallback(async (action: (id: string) => Promise<unknown>, id: string) => {
    sel.setIsProcessing(true);
    await action(id);
    sel.setSelectedIds((prev) => { const n = new Set(prev); n.delete(id); return n; });
    sel.setIsProcessing(false);
  }, [sel]);

  const handleApprove = useCallback((id: string) => handleAction(approveSuggestion, id), [handleAction, approveSuggestion]);
  const handleDismiss = useCallback((id: string) => handleAction(dismissSuggestion, id), [handleAction, dismissSuggestion]);
  const handleDefer = useCallback((id: string) => handleAction(deferSuggestion, id), [handleAction, deferSuggestion]);

  const executeBulkOperation = useCallback(async () => {
    if (sel.selectedIds.size === 0) return;
    sel.setIsProcessing(true);
    await (sel.bulkAction === 'approve' ? bulkApprove : bulkDismiss)(Array.from(sel.selectedIds));
    sel.setSelectedIds(new Set());
    sel.setIsProcessing(false);
    sel.setBulkConfirmOpen(false);
  }, [sel, bulkApprove, bulkDismiss]);

  return {
    statusFilter, setStatusFilter, typeFilter, setTypeFilter,
    confidenceFilter, setConfidenceFilter, sortOrder, setSortOrder,
    selectedIds: sel.selectedIds, toggleSelection: sel.toggleSelection,
    selectAll: sel.selectAll, clearSelection: sel.clearSelection,
    isProcessing: sel.isProcessing, bulkConfirmOpen: sel.bulkConfirmOpen,
    setBulkConfirmOpen: sel.setBulkConfirmOpen, bulkAction: sel.bulkAction,
    suggestions, counts, isLoading, error,
    handleApprove, handleDismiss, handleDefer,
    handleBulkApproveClick: sel.handleBulkApproveClick,
    handleBulkDismissClick: sel.handleBulkDismissClick,
    executeBulkOperation, refresh,
  };
}
