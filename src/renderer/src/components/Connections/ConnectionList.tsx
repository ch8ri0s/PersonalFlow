// SPDX-License-Identifier: EUPL-1.2
/**
 * ConnectionList Component
 *
 * Story 3.6: Explore 2nd and 3rd Degree Connections (AC #2, #3, #4)
 *
 * Displays a list of connections at a specific degree with:
 * - Virtualization for large lists
 * - Pagination support via "Load More"
 * - Loading and empty states
 */

import React from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Loader2, Users } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../ui';
import { Skeleton } from '../../ui/shadcn/skeleton';
import { ConnectionItem } from './ConnectionItem';
import type { DegreeConnection } from '../../hooks/domain/useConnectionDegrees';

export interface ConnectionListProps {
  /** List of connections to display */
  connections: DegreeConnection[];
  /** Total number of connections available */
  total: number;
  /** Whether more connections are available */
  hasMore: boolean;
  /** Whether connections are loading */
  isLoading?: boolean;
  /** Current degree being displayed */
  degree: 2 | 3;
  /** Callback when "Load More" is clicked */
  onLoadMore?: () => void;
  /** Callback when an entity is clicked */
  onEntityClick?: (entityId: string, entityType: string) => void;
  /** Callback when a via entity is clicked */
  onViaEntityClick?: (entityId: string, entityType: string) => void;
  /** Height of the list container (for virtualization) */
  height?: number;
  /** Optional className for styling */
  className?: string;
}

/**
 * Loading skeleton for connection items
 */
const ConnectionItemSkeleton = () => (
  <div className="flex items-center gap-3 p-3 rounded-lg border">
    <Skeleton className="h-10 w-10 rounded-full" />
    <div className="flex flex-col gap-1 flex-1">
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-3 w-20" />
    </div>
    <Skeleton className="h-5 w-24" />
  </div>
);

/**
 * Empty state when no connections exist
 */
const EmptyState = ({ degree }: { degree: 2 | 3 }) => (
  <div className="flex flex-col items-center justify-center py-8 text-center">
    <Users className="h-12 w-12 text-muted-foreground/50 mb-4" />
    <p className="text-sm text-muted-foreground">
      No {degree === 2 ? 'second' : 'third'} degree connections found.
    </p>
    <p className="text-xs text-muted-foreground mt-1">
      {degree === 2
        ? 'Connections through one mutual contact or company will appear here.'
        : 'Connections through two intermediaries will appear here.'}
    </p>
  </div>
);

/**
 * ConnectionList displays connections with virtualization for performance
 *
 * @example
 * ```tsx
 * <ConnectionList
 *   connections={connections}
 *   total={100}
 *   hasMore={true}
 *   degree={2}
 *   onLoadMore={() => loadMore()}
 *   onEntityClick={(id) => navigate(`/contacts/${id}`)}
 *   height={400}
 * />
 * ```
 */
export const ConnectionList = ({
  connections,
  total,
  hasMore,
  isLoading = false,
  degree,
  onLoadMore,
  onEntityClick,
  onViaEntityClick,
  height = 400,
  className,
}: ConnectionListProps) => {
  // Reference for the scrollable container
  const parentRef = React.useRef<HTMLDivElement>(null);

  // Virtual list for performance with large connection lists
  const virtualizer = useVirtualizer({
    count: connections.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 72, // Estimated height of each item (including margin)
    overscan: 5, // Render 5 extra items outside visible area
  });

  // Initial loading state
  if (isLoading && connections.length === 0) {
    return (
      <div className={cn('flex flex-col gap-2', className)}>
        <ConnectionItemSkeleton />
        <ConnectionItemSkeleton />
        <ConnectionItemSkeleton />
      </div>
    );
  }

  // Empty state
  if (!isLoading && connections.length === 0) {
    return <EmptyState degree={degree} />;
  }

  return (
    <div className={cn('flex flex-col', className)}>
      {/* Header with count */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-muted-foreground">
          Showing {connections.length} of {total} {degree === 2 ? '2nd' : '3rd'}{' '}
          degree connections
        </span>
      </div>

      {/* Virtualized list */}
      <div
        ref={parentRef}
        className="overflow-auto"
        style={{ height }}
        role="list"
        aria-label={`${degree === 2 ? 'Second' : 'Third'} degree connections`}
      >
        <div
          style={{
            height: `${virtualizer.getTotalSize()}px`,
            width: '100%',
            position: 'relative',
          }}
        >
          {virtualizer.getVirtualItems().map((virtualItem) => {
            const connection = connections[virtualItem.index];
            return (
              <div
                key={connection.entity.id}
                role="listitem"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: `${virtualItem.size}px`,
                  transform: `translateY(${virtualItem.start}px)`,
                }}
              >
                <ConnectionItem
                  connection={connection}
                  onEntityClick={onEntityClick}
                  onViaEntityClick={onViaEntityClick}
                  className="mb-2"
                />
              </div>
            );
          })}
        </div>
      </div>

      {/* Load More button */}
      {hasMore && (
        <div className="flex justify-center mt-4">
          <Button
            variant="outline"
            onClick={onLoadMore}
            disabled={isLoading}
            className="min-w-[120px]"
          >
            {isLoading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Loading...
              </>
            ) : (
              'Load More'
            )}
          </Button>
        </div>
      )}
    </div>
  );
};

export default ConnectionList;
