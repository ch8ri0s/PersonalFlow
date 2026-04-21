// SPDX-License-Identifier: EUPL-1.2
/**
 * BookmarksSection Component
 *
 * Story 3.9: Save Relationship Paths - Task 6
 *
 * Dashboard section that displays saved relationship paths (bookmarks)
 * with support for viewing, deleting, and navigating to path details.
 *
 * Acceptance Criteria:
 * - AC #2: Display saved paths with endpoint entities and date saved
 * - AC #3: Items clickable to view full chain
 * - AC #4: Broken paths marked with option to remove
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bookmark, ChevronRight } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useSavedPaths } from '../../hooks/domain/useSavedPaths';
import { SavedPathsList } from '../Bookmarks';
import { Skeleton } from '../../ui/shadcn/skeleton';

/**
 * Props for BookmarksSection component
 */
export interface BookmarksSectionProps {
  /** Maximum number of paths to display */
  limit?: number;
  /** Additional class name */
  className?: string;
  /** Test ID */
  'data-testid'?: string;
}

/**
 * Loading skeleton
 */
const LoadingSkeleton = (): React.ReactElement => {
  return (
    <div data-testid="bookmarks-loading" className="space-y-3 p-4">
      {[1, 2, 3].map((skeletonId) => (
        <div
          key={`bookmark-skeleton-${skeletonId}`}
          className="flex items-center gap-3"
        >
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-4 w-4" />
          <Skeleton className="h-10 w-10 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-24" />
          </div>
        </div>
      ))}
    </div>
  );
};

/**
 * BookmarksSection component
 */
export const BookmarksSection = ({
  limit = 5,
  className,
  'data-testid': testId = 'bookmarks-section',
}: BookmarksSectionProps): React.ReactElement => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { savedPaths, isLoading, error, deletePath } = useSavedPaths();
  const [deletingPathId, setDeletingPathId] = useState<string | null>(null);

  // Limit the number of displayed paths
  const displayedPaths = savedPaths.slice(0, limit);
  const hasMore = savedPaths.length > limit;

  // Handle viewing a path - navigate to Network page with path context
  const handleViewPath = (pathId: string): void => {
    navigate('/network', { state: { pathId } });
  };

  // Handle deleting a path
  const handleDeletePath = async (pathId: string): Promise<void> => {
    setDeletingPathId(pathId);
    try {
      await deletePath(pathId);
    } finally {
      setDeletingPathId(null);
    }
  };

  // Handle "View All" click
  const handleViewAll = (): void => {
    navigate('/network', { state: { showBookmarks: true } });
  };

  return (
    <div
      className={cn('rounded-lg border bg-card', className)}
      data-testid={testId}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b">
        <div className="flex items-center gap-2">
          <Bookmark className="h-5 w-5 text-muted-foreground" />
          <h3 className="text-sm font-medium">
            {t('savedPaths.sectionTitle')}
          </h3>
        </div>
        {hasMore && (
          <button
            type="button"
            onClick={handleViewAll}
            className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 transition-colors"
          >
            {t('savedPaths.viewAll')}
            <ChevronRight className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Content */}
      {isLoading ? (
        <LoadingSkeleton />
      ) : error ? (
        <div className="p-4 text-sm text-destructive">{error}</div>
      ) : (
        <SavedPathsList
          paths={displayedPaths}
          isLoading={isLoading}
          error={error}
          onViewPath={handleViewPath}
          onDeletePath={handleDeletePath}
          deletingPathId={deletingPathId}
        />
      )}
    </div>
  );
};

export default BookmarksSection;
