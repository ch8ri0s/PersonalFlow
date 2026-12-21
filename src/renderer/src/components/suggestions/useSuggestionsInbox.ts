// SPDX-License-Identifier: EUPL-1.2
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
import { gmailClient, gmailScanClient } from '../../ipc/clients';
import { useHiddenSources } from '../../hooks/app/useHiddenSources';
import { isConsentRefusalCode } from '../../utils/consentRefusalMessage';
import { AGENT_SOURCE_PREFIX } from '../../../../shared/agentSurface/agentProposal';

const STORAGE_KEY = 'personalflow:suggestions:filters';

/** Story 77.1: every source, or only `agent:<host_id>` proposals. */
export type SuggestionSourceFilter = 'all' | 'agents';

interface StoredFilters {
  statusFilter: SuggestionStatus;
  typeFilter: SuggestionType | 'all';
  confidenceFilter: 'all' | 'high' | 'low';
  sortOrder: 'confidence' | 'created_at' | 'relevance';
  sourceFilter: SuggestionSourceFilter;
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
  } catch {
    /* localStorage may be unavailable */
  }
}

/** Selection + bulk action state, extracted to reduce main hook size. */
function useSelectionState(suggestions: Array<{ id: string }>) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isProcessing, setIsProcessing] = useState(false);
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState<'approve' | 'dismiss'>(
    'approve'
  );

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }, []);
  const selectAll = useCallback(
    () => setSelectedIds(new Set(suggestions.map((s) => s.id))),
    [suggestions]
  );
  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  const handleBulkClick = useCallback(
    (action: 'approve' | 'dismiss') => {
      if (selectedIds.size > 0) {
        setBulkAction(action);
        setBulkConfirmOpen(true);
      }
    },
    [selectedIds.size]
  );

  return {
    selectedIds,
    setSelectedIds,
    isProcessing,
    setIsProcessing,
    bulkConfirmOpen,
    setBulkConfirmOpen,
    bulkAction,
    toggleSelection,
    selectAll,
    clearSelection,
    handleBulkApproveClick: useCallback(
      () => handleBulkClick('approve'),
      [handleBulkClick]
    ),
    handleBulkDismissClick: useCallback(
      () => handleBulkClick('dismiss'),
      [handleBulkClick]
    ),
  };
}

export interface UseSuggestionsInboxReturn {
  // Filter state
  sourceFilter: SuggestionSourceFilter;
  setSourceFilter: (v: SuggestionSourceFilter) => void;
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
  /** DW-279 — consent refusal code that stopped the last Gmail scan, if any. */
  scanConsentCode: string | null;
  /** DW-312 — consent was granted from the banner's row: hide the banner (no rescan). */
  clearScanConsentCode: () => void;
}

/**
 * Gmail scan trigger + polling, extracted to reduce main hook size.
 * `enabled` is off while Gmail is hidden (AD-31, Story 89.3): the hook still
 * runs, but `triggerGmailScan` returns at once and starts no scan or poll.
 */
function useGmailScanTrigger(refreshSuggestions: () => void, enabled: boolean) {
  const scanTriggeredRef = useRef(false);
  const scanInProgressRef = useRef(false);
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const safetyTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshDelayRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [scanConsentCode, setScanConsentCode] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      if (safetyTimeoutRef.current) clearTimeout(safetyTimeoutRef.current);
      if (refreshDelayRef.current) clearTimeout(refreshDelayRef.current);
    };
  }, []);

  const triggerGmailScan = useCallback(async () => {
    if (!enabled || scanInProgressRef.current) return;
    scanInProgressRef.current = true;
    try {
      const result = await gmailClient.refresh({ force: true });
      if (!result.success) {
        // A refusal for another reason keeps a still-valid consent banner.
        if (isConsentRefusalCode(result.code)) setScanConsentCode(result.code);
        // eslint-disable-next-line no-console -- Diagnostic logging for DevTools visibility
        console.warn('[SuggestionsInbox] Gmail scan failed:', result.error);
        scanInProgressRef.current = false;
        return;
      }
      setScanConsentCode(null);

      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = setInterval(async () => {
        try {
          const pr = await gmailScanClient.progress();
          const s = pr?.data?.status;
          // Raw snake_case: the gmailScan client applies no case transform.
          const errorCode = pr?.data?.error_code;
          if (s === 'error' && isConsentRefusalCode(errorCode)) {
            setScanConsentCode(errorCode);
          }
          if (
            s === 'completed' ||
            s === 'error' ||
            s === 'cancelled' ||
            s === 'idle'
          ) {
            if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
            pollIntervalRef.current = null;
            scanInProgressRef.current = false;
            refreshDelayRef.current = setTimeout(refreshSuggestions, 1000);
          }
        } catch {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          pollIntervalRef.current = null;
          scanInProgressRef.current = false;
        }
      }, 2000);

      safetyTimeoutRef.current = setTimeout(() => {
        if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
        if (scanInProgressRef.current) {
          scanInProgressRef.current = false;
          refreshSuggestions();
        }
      }, 300000);
    } catch {
      scanInProgressRef.current = false;
    }
  }, [refreshSuggestions, enabled]);

  const clearScanConsentCode = useCallback(() => setScanConsentCode(null), []);

  return {
    scanTriggeredRef,
    triggerGmailScan,
    consent: { scanConsentCode, clearScanConsentCode },
  };
}

/** Action handlers for approve/dismiss/defer/bulk, extracted to reduce main hook size. */
function useActionHandlers(
  sel: ReturnType<typeof useSelectionState>,
  actions: {
    approveSuggestion: (id: string) => Promise<unknown>;
    dismissSuggestion: (id: string) => Promise<unknown>;
    deferSuggestion: (id: string) => Promise<unknown>;
    bulkApprove: (ids: string[]) => Promise<unknown>;
    bulkDismiss: (ids: string[]) => Promise<unknown>;
  }
) {
  // Use refs for sel callbacks to avoid recreating on every render
  const setIsProcessingRef = useRef(sel.setIsProcessing);
  const setSelectedIdsRef = useRef(sel.setSelectedIds);
  const setBulkConfirmOpenRef = useRef(sel.setBulkConfirmOpen);
  setIsProcessingRef.current = sel.setIsProcessing;
  setSelectedIdsRef.current = sel.setSelectedIds;
  setBulkConfirmOpenRef.current = sel.setBulkConfirmOpen;

  const handleAction = useCallback(
    async (action: (id: string) => Promise<unknown>, id: string) => {
      setIsProcessingRef.current(true);
      try {
        await action(id);
        setSelectedIdsRef.current((prev) => {
          const n = new Set(prev);
          n.delete(id);
          return n;
        });
      } catch {
        // Action failed — error is handled by useSuggestions internally
      } finally {
        setIsProcessingRef.current(false);
      }
    },
    []
  );

  const handleApprove = useCallback(
    (id: string) => handleAction(actions.approveSuggestion, id),
    [handleAction, actions.approveSuggestion]
  );
  const handleDismiss = useCallback(
    (id: string) => handleAction(actions.dismissSuggestion, id),
    [handleAction, actions.dismissSuggestion]
  );
  const handleDefer = useCallback(
    (id: string) => handleAction(actions.deferSuggestion, id),
    [handleAction, actions.deferSuggestion]
  );

  const selectedIdsRef = useRef(sel.selectedIds);
  const bulkActionRef = useRef(sel.bulkAction);
  selectedIdsRef.current = sel.selectedIds;
  bulkActionRef.current = sel.bulkAction;

  const executeBulkOperation = useCallback(async () => {
    if (selectedIdsRef.current.size === 0) return;
    setIsProcessingRef.current(true);
    try {
      await (
        bulkActionRef.current === 'approve'
          ? actions.bulkApprove
          : actions.bulkDismiss
      )(Array.from(selectedIdsRef.current));
      setSelectedIdsRef.current(new Set());
      setBulkConfirmOpenRef.current(false);
    } catch {
      // Bulk operation failed — error handled by useSuggestions
    } finally {
      setIsProcessingRef.current(false);
    }
  }, [actions.bulkApprove, actions.bulkDismiss]);

  return { handleApprove, handleDismiss, handleDefer, executeBulkOperation };
}

/**
 * Filter state, persisted under {@link STORAGE_KEY}, and the list query it
 * maps to. Story 77.1 adds the From agents source filter, which combines
 * with the type, status and confidence filters.
 */
function useInboxFilters() {
  // H5 fix: Call loadStoredFilters() once and reuse the result
  const [stored] = useState(() => loadStoredFilters());

  const [statusFilter, setStatusFilter] = useState<SuggestionStatus>(
    () => stored.statusFilter ?? 'pending'
  );
  const [typeFilter, setTypeFilter] = useState<SuggestionType | 'all'>(
    () => stored.typeFilter ?? 'all'
  );
  const [confidenceFilter, setConfidenceFilter] = useState<
    'all' | 'high' | 'low'
  >(() => stored.confidenceFilter ?? 'all');
  const [sortOrder, setSortOrder] = useState<
    'confidence' | 'created_at' | 'relevance'
  >(() => stored.sortOrder ?? 'relevance');
  const [sourceFilter, setSourceFilter] = useState<SuggestionSourceFilter>(
    () => (stored.sourceFilter === 'agents' ? 'agents' : 'all')
  );
  // Persist filter preferences to local storage
  useEffect(() => {
    saveFilters({
      statusFilter,
      typeFilter,
      confidenceFilter,
      sortOrder,
      sourceFilter,
    });
  }, [statusFilter, typeFilter, confidenceFilter, sortOrder, sourceFilter]);

  const queryOptions = useMemo<SuggestionQueryOptions>(() => {
    // 'relevance' maps to 'confidence' since composite score is stored as confidence
    const effectiveSortOrder =
      sortOrder === 'relevance' ? 'confidence' : sortOrder;
    const options: SuggestionQueryOptions = {
      status: statusFilter,
      orderBy: effectiveSortOrder,
      orderDirection: 'DESC',
      limit: 50,
    };
    if (typeFilter !== 'all') options.type = typeFilter;
    if (confidenceFilter === 'high') options.minConfidence = 0.8;
    else if (confidenceFilter === 'low') options.maxConfidence = 0.6;
    if (sourceFilter === 'agents') {
      options.sourceContextPrefix = AGENT_SOURCE_PREFIX;
    }
    return options;
  }, [statusFilter, typeFilter, confidenceFilter, sortOrder, sourceFilter]);

  return {
    filters: {
      statusFilter,
      setStatusFilter,
      typeFilter,
      setTypeFilter,
      confidenceFilter,
      setConfidenceFilter,
      sortOrder,
      setSortOrder,
      sourceFilter,
      setSourceFilter,
    },
    queryOptions,
  };
}

export function useSuggestionsInbox(): UseSuggestionsInboxReturn {
  const { filters, queryOptions } = useInboxFilters();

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
  });

  const { isHidden } = useHiddenSources();
  const scan = useGmailScanTrigger(refreshSuggestions, !isHidden('gmail'));
  const { scanTriggeredRef, triggerGmailScan } = scan;

  useEffect(() => {
    fetchSuggestions(queryOptions);
  }, [queryOptions, fetchSuggestions]);

  // Enhanced refresh: re-query DB and, while Gmail is visible, trigger a Gmail
  // scan for fresh suggestions (also the error banner's Try again)
  const refresh = useCallback(() => {
    try {
      refreshSuggestions();
    } catch {
      // refreshSuggestions handles errors internally
    }
    triggerGmailScan();
  }, [refreshSuggestions, triggerGmailScan]);

  // Auto-trigger a Gmail scan on first load when inbox is truly empty (a no-op
  // while Gmail is hidden)
  useEffect(() => {
    if (scanTriggeredRef.current || isLoading) return;
    // Use pending count (not suggestions.length) to avoid triggering on empty filter views
    if ((counts?.pending ?? 0) === 0 && suggestions.length === 0) {
      scanTriggeredRef.current = true;
      triggerGmailScan();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scanTriggeredRef is a stable ref, not a reactive dependency
  }, [isLoading, suggestions.length, counts?.pending, triggerGmailScan]);

  const sel = useSelectionState(suggestions);

  // Clear selection when filters change to prevent stale IDs
  const prevQueryOptionsRef = useRef(queryOptions);
  useEffect(() => {
    if (prevQueryOptionsRef.current !== queryOptions) {
      prevQueryOptionsRef.current = queryOptions;
      sel.clearSelection();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- sel is a stable zustand store; only clearSelection callback matters
  }, [queryOptions, sel.clearSelection]);

  const { handleApprove, handleDismiss, handleDefer, executeBulkOperation } =
    useActionHandlers(sel, {
      approveSuggestion,
      dismissSuggestion,
      deferSuggestion,
      bulkApprove,
      bulkDismiss,
    });

  return {
    ...filters,
    selectedIds: sel.selectedIds,
    toggleSelection: sel.toggleSelection,
    selectAll: sel.selectAll,
    clearSelection: sel.clearSelection,
    isProcessing: sel.isProcessing,
    bulkConfirmOpen: sel.bulkConfirmOpen,
    setBulkConfirmOpen: sel.setBulkConfirmOpen,
    bulkAction: sel.bulkAction,
    suggestions,
    counts,
    isLoading,
    error,
    handleApprove,
    handleDismiss,
    handleDefer,
    handleBulkApproveClick: sel.handleBulkApproveClick,
    handleBulkDismissClick: sel.handleBulkDismissClick,
    executeBulkOperation,
    refresh,
    ...scan.consent,
  };
}
