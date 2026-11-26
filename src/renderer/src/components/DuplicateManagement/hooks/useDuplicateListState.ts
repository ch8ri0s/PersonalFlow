// SPDX-License-Identifier: EUPL-1.2
/* Hook orchestrates duplicate list workflow with filter state management */

/**
 * useDuplicateListState Hook
 *
 * Manages duplicate list state including filters, pagination,
 * and actions like scanning.
 *
 * Auto-triggers duplicate detection when threshold changes.
 */

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  useDuplicateDetection,
  useDuplicateScanProgress,
  useDebounce,
} from '../../../hooks';
import { useDuplicateQueueChangeRefresh } from '../../../hooks/domain/useDuplicateQueueChangeRefresh';
import type { DuplicateStatus } from '../../../../../contracts/dedup/duplicate-detection.contract';

/** Debounce delay for filter changes (ms) */
const FILTER_DEBOUNCE_MS = 300;

/** Debounce delay for threshold changes before triggering scan (ms) */
const THRESHOLD_SCAN_DEBOUNCE_MS = 500;

/**
 * Lowest confidence listed by default. Mirrors the dedup review threshold
 * (`DeduplicationConfig`): every group queued for review is visible without
 * touching the slider.
 */
export const DEFAULT_CONFIDENCE_MIN = 0.65;

/** Entity kinds the list can be narrowed to, or every kind. */
export type DuplicateEntityTypeFilter = 'Contact' | 'Company' | 'all';

/** The list's filters and page — what a remount must not lose. */
export interface DuplicateListFilterState {
  status: DuplicateStatus | 'all';
  entityType: DuplicateEntityTypeFilter;
  confidenceMin: number;
  page: number;
}

interface UseDuplicateListStateProps {
  pageSize?: number;
  /** Filters to start from (the list remounts after each review action). */
  initialFilters?: DuplicateListFilterState;
  /** Reports every filter or page change so the owner can restore them. */
  onFiltersChange?: (filters: DuplicateListFilterState) => void;
}

export const useDuplicateListState = ({
  pageSize = 20,
  initialFilters,
  onFiltersChange,
}: UseDuplicateListStateProps = {}) => {
  const {
    groups,
    isLoading,
    error,
    totalCount,
    hasMore,
    getGroups,
    findAllDuplicates,
    cancelScan,
    clearError,
  } = useDuplicateDetection();

  // PERF-02: the find-all scan is a single main-process job, so the shared
  // progress feed reports on whichever surface started it.
  const scanProgress = useDuplicateScanProgress();

  // Filters (raw values)
  const [statusFilter, setStatusFilter] = useState<DuplicateStatus | 'all'>(
    initialFilters?.status ?? 'all'
  );
  const [entityTypeFilter, setEntityTypeFilter] =
    useState<DuplicateEntityTypeFilter>(initialFilters?.entityType ?? 'all');
  const [confidenceMin, setConfidenceMin] = useState<number>(
    initialFilters?.confidenceMin ?? DEFAULT_CONFIDENCE_MIN
  );

  // Debounced filter values to avoid excessive IPC calls
  const debouncedStatusFilter = useDebounce(statusFilter, FILTER_DEBOUNCE_MS);
  const debouncedEntityTypeFilter = useDebounce(
    entityTypeFilter,
    FILTER_DEBOUNCE_MS
  );
  const debouncedConfidenceMin = useDebounce(confidenceMin, FILTER_DEBOUNCE_MS);

  // Pagination
  const [currentPage, setCurrentPage] = useState(initialFilters?.page ?? 0);

  useEffect(() => {
    onFiltersChange?.({
      status: statusFilter,
      entityType: entityTypeFilter,
      confidenceMin,
      page: currentPage,
    });
  }, [
    onFiltersChange,
    statusFilter,
    entityTypeFilter,
    confidenceMin,
    currentPage,
  ]);

  // Memoized filter object for stability
  const filterParams = useMemo(
    () => ({
      limit: pageSize,
      offset: currentPage * pageSize,
      includeMembers: true,
      status:
        debouncedStatusFilter !== 'all' ? debouncedStatusFilter : undefined,
      entityType:
        debouncedEntityTypeFilter !== 'all'
          ? debouncedEntityTypeFilter
          : undefined,
      confidenceMin:
        debouncedConfidenceMin > 0 ? debouncedConfidenceMin : undefined,
    }),
    [
      pageSize,
      currentPage,
      debouncedStatusFilter,
      debouncedEntityTypeFilter,
      debouncedConfidenceMin,
    ]
  );

  // Load groups function
  const loadGroups = useCallback(() => {
    getGroups(filterParams);
  }, [filterParams, getGroups]);

  // Load groups on mount and when filters change
  useEffect(() => {
    loadGroups();
  }, [loadGroups]);

  // A group queued in the background reloads the current page (DW-338).
  useDuplicateQueueChangeRefresh(loadGroups);

  // Debounced threshold for auto-triggering scan
  const debouncedThresholdForScan = useDebounce(
    confidenceMin,
    THRESHOLD_SCAN_DEBOUNCE_MS
  );

  // Track if this is the initial mount to avoid triggering scan on load
  const isInitialMount = useRef(true);
  const previousThreshold = useRef(confidenceMin);

  // Auto-trigger scan when threshold changes (debounced)
  useEffect(() => {
    // Skip on initial mount
    if (isInitialMount.current) {
      isInitialMount.current = false;
      previousThreshold.current = debouncedThresholdForScan;
      return;
    }

    // Only trigger if threshold actually changed
    if (previousThreshold.current !== debouncedThresholdForScan) {
      previousThreshold.current = debouncedThresholdForScan;
      findAllDuplicates({
        entityType: entityTypeFilter === 'all' ? undefined : entityTypeFilter,
        threshold: debouncedThresholdForScan,
      });
    }
  }, [debouncedThresholdForScan, entityTypeFilter, findAllDuplicates]);

  const handleRefresh = useCallback(async () => {
    await findAllDuplicates({
      entityType: entityTypeFilter === 'all' ? undefined : entityTypeFilter,
      threshold: confidenceMin,
    });
  }, [findAllDuplicates, entityTypeFilter, confidenceMin]);

  const handleCancelScan = useCallback(async () => {
    await cancelScan();
  }, [cancelScan]);

  const handleStatusFilterChange = useCallback(
    (value: DuplicateStatus | 'all') => {
      setStatusFilter(value);
      setCurrentPage(0);
    },
    []
  );

  const handleEntityTypeFilterChange = useCallback(
    (value: DuplicateEntityTypeFilter) => {
      setEntityTypeFilter(value);
      setCurrentPage(0);
    },
    []
  );

  const handleConfidenceChange = useCallback((value: number) => {
    setConfidenceMin(value);
    setCurrentPage(0);
  }, []);

  const handlePreviousPage = useCallback(() => {
    setCurrentPage((p) => Math.max(0, p - 1));
  }, []);

  const handleNextPage = useCallback(() => {
    setCurrentPage((p) => p + 1);
  }, []);

  return {
    // Data
    groups,
    isLoading,
    error,
    totalCount,
    hasMore,
    scanProgress,
    // Filters
    statusFilter,
    entityTypeFilter,
    confidenceMin,
    // Pagination
    currentPage,
    pageSize,
    handleRefresh,
    handleCancelScan,
    handleStatusFilterChange,
    handleEntityTypeFilterChange,
    handleConfidenceChange,
    handlePreviousPage,
    handleNextPage,
    clearError,
  };
};
