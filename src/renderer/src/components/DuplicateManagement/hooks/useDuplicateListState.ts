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
import type { DuplicateStatus } from '../../../../../contracts/dedup/duplicate-detection.contract';

/** Debounce delay for filter changes (ms) */
const FILTER_DEBOUNCE_MS = 300;

/** Debounce delay for threshold changes before triggering scan (ms) */
const THRESHOLD_SCAN_DEBOUNCE_MS = 500;

interface UseDuplicateListStateProps {
  pageSize?: number;
}

export const useDuplicateListState = ({
  pageSize = 20,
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
    'all'
  );
  const [entityTypeFilter, setEntityTypeFilter] = useState<
    'Contact' | 'Company' | 'all'
  >('all');
  const [confidenceMin, setConfidenceMin] = useState<number>(0.7);

  // Debounced filter values to avoid excessive IPC calls
  const debouncedStatusFilter = useDebounce(statusFilter, FILTER_DEBOUNCE_MS);
  const debouncedEntityTypeFilter = useDebounce(
    entityTypeFilter,
    FILTER_DEBOUNCE_MS
  );
  const debouncedConfidenceMin = useDebounce(confidenceMin, FILTER_DEBOUNCE_MS);

  // Pagination
  const [currentPage, setCurrentPage] = useState(0);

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

  // Manual refresh function (renamed from scanForDuplicates)
  const handleRefresh = useCallback(async () => {
    await findAllDuplicates({
      entityType: entityTypeFilter === 'all' ? undefined : entityTypeFilter,
      threshold: confidenceMin,
    });
  }, [findAllDuplicates, entityTypeFilter, confidenceMin]);

  // Keep old name as alias for backward compatibility
  const handleScanForDuplicates = handleRefresh;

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
    (value: 'Contact' | 'Company' | 'all') => {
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
    // Actions
    handleRefresh,
    handleScanForDuplicates, // Alias for backward compatibility
    handleCancelScan,
    handleStatusFilterChange,
    handleEntityTypeFilterChange,
    handleConfidenceChange,
    handlePreviousPage,
    handleNextPage,
    clearError,
  };
};
