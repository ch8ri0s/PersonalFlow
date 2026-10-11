// SPDX-License-Identifier: EUPL-1.2
/**
 * DuplicateListControls Components
 *
 * Sub-components for duplicate list controls:
 * - Filter panel with accessible form controls
 * - Pagination with keyboard navigation
 */

import React from 'react';
import type { DuplicateStatus } from '../../../../../contracts/dedup/duplicate-detection.contract';
import type { DuplicateScanProgress } from '../../../hooks/domain/useDuplicateScanProgress';
import { Progress } from '../../../ui';
import { useTranslation } from '../../../hooks';

interface DuplicateListFiltersProps {
  statusFilter: DuplicateStatus | 'all';
  entityTypeFilter: 'Contact' | 'Company' | 'all';
  confidenceMin: number;
  isLoading: boolean;
  totalCount: number;
  /** PERF-02: determinate progress for an in-flight scan; null until the first tick. */
  scanProgress?: DuplicateScanProgress | null;
  onStatusFilterChange: (value: DuplicateStatus | 'all') => void;
  onEntityTypeFilterChange: (value: 'Contact' | 'Company' | 'all') => void;
  onConfidenceChange: (value: number) => void;
  onScan: () => void;
  /** PERF-02: abort the in-flight scan; omitted where cancellation isn't wired. */
  onCancelScan?: () => void;
}
// Note: Batch review functionality removed per US3 (005-merge-ui-cleanup)

/**
 * Filter panel for duplicate list with accessible form controls
 */
export const DuplicateListFilters: React.FC<DuplicateListFiltersProps> = ({
  statusFilter,
  entityTypeFilter,
  confidenceMin,
  isLoading,
  totalCount,
  scanProgress = null,
  onStatusFilterChange,
  onEntityTypeFilterChange,
  onConfidenceChange,
  onScan,
  onCancelScan,
}) => {
  const { tDuplicates, tAccessibility, tCommon } = useTranslation();
  const confidencePercentage = Math.round(confidenceMin * 100);
  const statusLabelId = 'duplicates-status-filter-label';
  const entityTypeLabelId = 'duplicates-entity-type-filter-label';
  const confidenceLabelId = 'duplicates-confidence-filter-label';

  return (
    <section
      className="rounded-lg border bg-card p-4"
      aria-label={tAccessibility('filterAndScanOptions')}
      data-testid="duplicates-list-filters-container"
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        {/* Status Filter */}
        <div>
          <label
            id={statusLabelId}
            htmlFor="status-filter"
            className="block text-sm font-medium mb-2"
          >
            {tDuplicates('filters.status')}
          </label>
          <select
            id="status-filter"
            value={statusFilter}
            onChange={(e) =>
              onStatusFilterChange(e.target.value as DuplicateStatus | 'all')
            }
            className="w-full rounded-md border border-transparent bg-transparent px-3 py-2 text-sm focus:outline-none focus:bg-[var(--surface-subtle)]"
            aria-labelledby={statusLabelId}
            data-testid="duplicates-list-status-filter-select"
          >
            <option value="all">{tDuplicates('filters.allStatuses')}</option>
            <option value="pending">{tDuplicates('filters.pending')}</option>
            <option value="reviewed">{tDuplicates('filters.reviewed')}</option>
            <option value="merged">{tDuplicates('status.merged')}</option>
            <option value="dismissed">{tDuplicates('status.dismissed')}</option>
          </select>
        </div>

        {/* Entity Type Filter */}
        <div>
          <label
            id={entityTypeLabelId}
            htmlFor="entity-type-filter"
            className="block text-sm font-medium mb-2"
          >
            {tDuplicates('filters.entityType')}
          </label>
          <select
            id="entity-type-filter"
            value={entityTypeFilter}
            onChange={(e) =>
              onEntityTypeFilterChange(
                e.target.value as 'Contact' | 'Company' | 'all'
              )
            }
            className="w-full rounded-md border border-transparent bg-transparent px-3 py-2 text-sm focus:outline-none focus:bg-[var(--surface-subtle)]"
            aria-labelledby={entityTypeLabelId}
            data-testid="duplicates-list-entity-type-filter-select"
          >
            <option value="all">{tDuplicates('filters.allTypes')}</option>
            <option value="Contact">{tDuplicates('filters.contacts')}</option>
            <option value="Company">{tDuplicates('filters.companies')}</option>
          </select>
        </div>

        {/* Confidence Filter */}
        <div>
          <label
            id={confidenceLabelId}
            htmlFor="confidence-filter"
            className="block text-sm font-medium mb-2"
          >
            {tDuplicates('filters.minConfidencePercent', {
              percent: confidencePercentage,
            })}
          </label>
          <input
            id="confidence-filter"
            type="range"
            min="0"
            max="100"
            step="5"
            value={confidenceMin * 100}
            onChange={(e) => onConfidenceChange(parseInt(e.target.value) / 100)}
            className="w-full"
            aria-labelledby={confidenceLabelId}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={confidencePercentage}
            aria-valuetext={`${confidencePercentage} percent minimum confidence`}
            data-testid="duplicates-list-confidence-slider"
          />
        </div>

        {/* Refresh / Cancel Buttons */}
        <fieldset className="m-0 flex min-w-0 items-end gap-2 border-0 p-0">
          <legend className="sr-only">
            {tAccessibility('duplicateActions')}
          </legend>
          <button
            type="button"
            onClick={onScan}
            disabled={isLoading}
            className="w-full rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
            aria-label={
              isLoading
                ? tDuplicates('actions.scanningAria')
                : tDuplicates('actions.refreshAria')
            }
            aria-busy={isLoading}
            aria-disabled={isLoading}
            data-testid="duplicates-list-refresh-button"
          >
            {isLoading
              ? tDuplicates('actions.scanning')
              : tDuplicates('actions.refresh')}
          </button>
          {isLoading && onCancelScan && (
            <button
              type="button"
              onClick={onCancelScan}
              className="rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
              aria-label={tCommon('cancelScan')}
              data-testid="duplicates-list-cancel-button"
            >
              {tCommon('cancel')}
            </button>
          )}
        </fieldset>
      </div>

      {/* Scan progress (PERF-02) */}
      {isLoading && scanProgress && (
        <div className="mt-4" data-testid="duplicates-list-scan-progress">
          <Progress
            value={scanProgress.percent}
            aria-label={tDuplicates('scanProgressLabel')}
          />
          <p
            className="mt-1 text-xs text-muted-foreground"
            role="status"
            aria-live="polite"
            data-testid="duplicates-list-scan-progress-status"
          >
            {scanProgress.stage
              ? tDuplicates('scanProgressStatusWithStage', {
                  percent: scanProgress.percent,
                  stage: scanProgress.stage,
                })
              : tDuplicates('scanProgressStatus', {
                  percent: scanProgress.percent,
                })}
          </p>
        </div>
      )}

      {/* Results Count */}
      {totalCount > 0 && (
        <div
          className="mt-4 text-sm text-muted-foreground"
          role="status"
          aria-live="polite"
          data-testid="duplicates-list-results-count"
        >
          {tDuplicates('list.groupsFound', { count: totalCount })}
        </div>
      )}
    </section>
  );
};

interface DuplicateListPaginationProps {
  currentPage: number;
  pageSize: number;
  totalCount: number;
  hasMore: boolean;
  isLoading: boolean;
  onPrevious: () => void;
  onNext: () => void;
}

/**
 * Pagination controls for the duplicate list with accessible navigation
 */
export const DuplicateListPagination: React.FC<
  DuplicateListPaginationProps
> = ({
  currentPage,
  pageSize,
  totalCount,
  hasMore,
  isLoading,
  onPrevious,
  onNext,
}) => {
  const { tDuplicates, tAccessibility, tCommon } = useTranslation();
  const startItem = currentPage * pageSize + 1;
  const endItem = Math.min((currentPage + 1) * pageSize, totalCount);
  const isFirstPage = currentPage === 0;
  const isLastPage = !hasMore;

  return (
    <nav
      className="flex items-center justify-between border-t pt-4"
      aria-label={tAccessibility('duplicateListPagination')}
      data-testid="duplicates-list-pagination"
    >
      <div
        className="text-sm text-muted-foreground"
        aria-live="polite"
        data-testid="duplicates-list-pagination-info"
      >
        {tDuplicates('list.showingRange', {
          start: startItem,
          end: endItem,
          total: totalCount,
        })}
      </div>
      <fieldset className="m-0 flex gap-2 border-0 p-0">
        <legend className="sr-only">
          {tAccessibility('paginationControls')}
        </legend>
        <button
          type="button"
          onClick={onPrevious}
          disabled={isFirstPage || isLoading}
          className="rounded-md border bg-background px-4 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          aria-label={tAccessibility('previousPage')}
          aria-disabled={isFirstPage || isLoading}
          data-testid="duplicates-list-pagination-prev-button"
        >
          {tCommon('previous')}
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={isLastPage || isLoading}
          className="rounded-md border bg-background px-4 py-2 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
          aria-label={tAccessibility('nextPage')}
          aria-disabled={isLastPage || isLoading}
          data-testid="duplicates-list-pagination-next-button"
        >
          {tCommon('next')}
        </button>
      </fieldset>
    </nav>
  );
};
