// SPDX-License-Identifier: EUPL-1.2
/**
 * SavedPathsList Component
 *
 * Story 3.9: Save Relationship Paths
 *
 * Displays a list of saved relationship paths with:
 * - Endpoint entities with avatars
 * - Path length and date saved
 * - Broken path indicators
 * - Click to view full chain
 * - Delete action
 *
 * Acceptance Criteria:
 * - AC #2: Show all saved paths with endpoint entities and date saved
 * - AC #3: Items clickable to view full chain
 * - AC #4: Broken paths marked with option to remove
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Bookmark } from 'lucide-react';
import { LoadingSpinner } from '../LoadingSpinner';
import { cn } from '../../lib/utils';
import { SavedPathItem } from './SavedPathItem';
import type { SavedPathSummary } from '../../types/domain/savedPath';

/**
 * Props for SavedPathsList component
 */
export interface SavedPathsListProps {
  /** List of saved paths to display */
  paths: SavedPathSummary[];
  /** Loading state */
  isLoading?: boolean;
  /** Error message */
  error?: string | null;
  /** Callback when a path is clicked to view */
  onViewPath?: (pathId: string) => void;
  /** Callback when delete is clicked */
  onDeletePath?: (pathId: string) => void;
  /** ID of path currently being deleted */
  deletingPathId?: string | null;
  /** Filter to show only broken paths */
  showBrokenOnly?: boolean;
  /** Additional class name */
  className?: string;
  /** Test ID */
  'data-testid'?: string;
}

/**
 * Empty state component
 */
const EmptyState = (): React.ReactElement => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <div className="flex items-center justify-center w-16 h-16 rounded-full bg-muted mb-4">
        <Bookmark className="h-8 w-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-medium mb-2">{t('savedPaths.emptyTitle')}</h3>
      <p className="text-sm text-muted-foreground max-w-[300px]">
        {t('savedPaths.emptyDescription')}
      </p>
    </div>
  );
};

/**
 * Loading state component
 */
const LoadingState = (): React.ReactElement => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center justify-center py-12 px-4">
      <LoadingSpinner size="md" centered={false} />
      <p className="text-sm text-muted-foreground mt-4">
        {t('savedPaths.loading')}
      </p>
    </div>
  );
};

/**
 * Error state component
 */
interface ErrorStateProps {
  message: string;
}

const ErrorState = ({ message }: ErrorStateProps): React.ReactElement => {
  return (
    <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
      <p className="text-sm text-destructive">{message}</p>
    </div>
  );
};

/**
 * SavedPathsList component
 */
export const SavedPathsList = ({
  paths,
  isLoading = false,
  error = null,
  onViewPath,
  onDeletePath,
  deletingPathId = null,
  showBrokenOnly = false,
  className,
  'data-testid': testId = 'saved-paths-list',
}: SavedPathsListProps): React.ReactElement => {
  const { t } = useTranslation();

  // Filter paths if showing broken only
  const filteredPaths = showBrokenOnly
    ? paths.filter((p) => !p.isValid)
    : paths;

  // Loading state
  if (isLoading) {
    return <LoadingState />;
  }

  // Error state
  if (error) {
    return <ErrorState message={error} />;
  }

  // Empty state
  if (filteredPaths.length === 0) {
    return <EmptyState />;
  }

  return (
    <div className={cn('flex flex-col', className)}>
      {/* List header with count */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-muted/50">
        <span className="text-sm font-medium">
          {t('savedPaths.count', { count: filteredPaths.length })}
        </span>
        {showBrokenOnly && (
          <span className="text-xs text-destructive">
            {t('savedPaths.showingBrokenOnly')}
          </span>
        )}
      </div>

      {/* List of paths */}
      <ul
        className="divide-y divide-border"
        data-testid={testId}
        role="list"
        aria-label={t('savedPaths.listLabel')}
      >
        {filteredPaths.map((path) => (
          <SavedPathItem
            key={path.id}
            path={path}
            onView={onViewPath}
            onDelete={onDeletePath}
            isDeleting={deletingPathId === path.id}
          />
        ))}
      </ul>
    </div>
  );
};

export default SavedPathsList;
