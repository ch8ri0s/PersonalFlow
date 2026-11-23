// SPDX-License-Identifier: EUPL-1.2
/**
 * DuplicateListView Component
 *
 * Displays a list of duplicate groups with filtering, pagination,
 * and actions to scan for duplicates or start batch review.
 * Uses virtualization for 100+ groups to maintain performance.
 */

import React, { useRef, useCallback } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useDuplicateListState } from './hooks';
import type { DuplicateListFilterState } from './hooks/useDuplicateListState';
import {
  DuplicateListError,
  DuplicateListLoading,
  DuplicateListEmpty,
  DuplicateListFilters,
  DuplicateListPagination,
  DuplicateGroupCard,
} from './components';
import type { DuplicateGroup } from '../../../../contracts/dedup/duplicate-detection.contract';
import { useTranslation } from '../../hooks';
import { PageHeader } from '../molecules/PageHeader';

/** Threshold for enabling virtualization */
const VIRTUALIZATION_THRESHOLD = 50;
/** Estimated height of each DuplicateGroupCard in pixels */
const ESTIMATED_ITEM_SIZE = 160;

interface DuplicateListViewProps {
  onSelectGroup?: (group: DuplicateGroup) => void;
  /** Filters to restore: the list unmounts while a group is reviewed. */
  initialFilters?: DuplicateListFilterState;
  onFiltersChange?: (filters: DuplicateListFilterState) => void;
}

export const DuplicateListView: React.FC<DuplicateListViewProps> = ({
  onSelectGroup,
  initialFilters,
  onFiltersChange,
}) => {
  const { tDuplicates } = useTranslation();
  const state = useDuplicateListState({ initialFilters, onFiltersChange });
  const parentRef = useRef<HTMLDivElement>(null);

  // Use virtualization for large lists
  const shouldVirtualize = state.groups.length > VIRTUALIZATION_THRESHOLD;

  const virtualizer = useVirtualizer({
    count: state.groups.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => ESTIMATED_ITEM_SIZE,
    overscan: 5, // Render 5 items above/below viewport for smooth scrolling
    enabled: shouldVirtualize,
  });

  const handleSelectGroup = useCallback(
    (group: DuplicateGroup) => {
      if (onSelectGroup) {
        onSelectGroup(group);
      }
    },
    [onSelectGroup]
  );

  // Error state
  if (state.error) {
    return (
      <DuplicateListError error={state.error} onClearError={state.clearError} />
    );
  }

  // Render virtualized list for large datasets
  const renderVirtualizedList = () => {
    const virtualItems = virtualizer.getVirtualItems();

    return (
      <div
        ref={parentRef}
        className="h-[600px] overflow-auto"
        data-testid="virtualized-duplicate-list"
        role="list"
        aria-label={tDuplicates('aria.groupsList')}
      >
        <div
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            width: '100%',
            position: 'relative',
          }}
        >
          {virtualItems.map((virtualItem) => {
            const group = state.groups[virtualItem.index];
            return (
              <div
                key={virtualItem.key}
                data-index={virtualItem.index}
                ref={virtualizer.measureElement}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  transform: `translateY(${virtualItem.start}px)`,
                }}
                role="listitem"
              >
                <div className="pb-4">
                  <DuplicateGroupCard
                    group={group}
                    onSelect={handleSelectGroup}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  // Render standard list for smaller datasets
  const renderStandardList = () => (
    <div
      className="space-y-4"
      role="list"
      aria-label={tDuplicates('aria.groupsList')}
    >
      {state.groups.map((group) => (
        <div key={group.id} role="listitem">
          <DuplicateGroupCard group={group} onSelect={handleSelectGroup} />
        </div>
      ))}
    </div>
  );

  return (
    <div className="space-y-6" data-testid="duplicates-list-container">
      {/* Header */}
      <PageHeader
        title={tDuplicates('pageTitle')}
        description={tDuplicates('pageDescription')}
        data-testid="duplicates-list-header"
      />

      {/* Filters */}
      <DuplicateListFilters
        statusFilter={state.statusFilter}
        entityTypeFilter={state.entityTypeFilter}
        confidenceMin={state.confidenceMin}
        isLoading={state.isLoading}
        totalCount={state.totalCount}
        scanProgress={state.scanProgress}
        onStatusFilterChange={state.handleStatusFilterChange}
        onEntityTypeFilterChange={state.handleEntityTypeFilterChange}
        onConfidenceChange={state.handleConfidenceChange}
        onScan={state.handleRefresh}
        onCancelScan={state.handleCancelScan}
      />

      {/* Loading State */}
      {state.isLoading && state.groups.length === 0 && <DuplicateListLoading />}

      {/* Empty State */}
      {!state.isLoading && state.groups.length === 0 && <DuplicateListEmpty />}

      {/* Duplicate Groups List - virtualized for 50+ items */}
      {state.groups.length > 0 &&
        (shouldVirtualize ? renderVirtualizedList() : renderStandardList())}

      {/* Pagination */}
      {state.groups.length > 0 && (
        <DuplicateListPagination
          currentPage={state.currentPage}
          pageSize={state.pageSize}
          totalCount={state.totalCount}
          hasMore={state.hasMore}
          isLoading={state.isLoading}
          onPrevious={state.handlePreviousPage}
          onNext={state.handleNextPage}
        />
      )}
    </div>
  );
};
