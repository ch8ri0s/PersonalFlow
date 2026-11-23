// SPDX-License-Identifier: EUPL-1.2
/**
 * Bookmarks Page
 *
 * Story 3.9: Save Relationship Paths - Task 6
 *
 * Displays saved relationship paths with:
 * - List of all saved paths
 * - Filter to show broken paths only
 * - Search/filter functionality
 * - Navigation to view full chain
 * - Delete and validate actions
 */

import React, { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bookmark, RefreshCw, AlertTriangle, Search, X } from 'lucide-react';
import { Button } from '../ui/shadcn/button';
import { Input } from '../ui/shadcn/input';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../ui/Tooltip';
import { SavedPathsList } from '../components/Bookmarks';
import { useSavedPaths } from '../hooks/domain/useSavedPaths';
import { useConfirmationModal } from '../hooks/ui/useConfirmationModal';
import { cn } from '../lib/utils';

/**
 * Page header component
 */
interface BookmarksHeaderProps {
  onRefresh: () => void;
  isLoading: boolean;
  pathCount: number;
  brokenCount: number;
}

const BookmarksHeader = ({
  onRefresh,
  isLoading,
  pathCount,
  brokenCount,
}: BookmarksHeaderProps): React.ReactElement => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-10 h-10 rounded-lg bg-primary/10">
          <Bookmark className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-semibold">
            {t('savedPaths.pageTitle')}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t('savedPaths.pageDescription')}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {/* Stats badges */}
        <div className="flex items-center gap-2 mr-4">
          <span className="text-sm text-muted-foreground">
            {t('savedPaths.totalPaths', { count: pathCount })}
          </span>
          {brokenCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded-full bg-destructive/10 text-destructive">
              <AlertTriangle className="h-3 w-3" />
              {t('savedPaths.brokenCount', { count: brokenCount })}
            </span>
          )}
        </div>

        {/* Refresh button */}
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                onClick={onRefresh}
                disabled={isLoading}
                aria-label={t('common.refresh')}
              >
                <RefreshCw
                  className={cn('h-4 w-4', isLoading && 'animate-spin')}
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{t('common.refresh')}</TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
    </div>
  );
};

/**
 * Filter controls component
 */
interface FilterControlsProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  showBrokenOnly: boolean;
  onToggleBrokenOnly: () => void;
  brokenCount: number;
}

const FilterControls = ({
  searchQuery,
  onSearchChange,
  showBrokenOnly,
  onToggleBrokenOnly,
  brokenCount,
}: FilterControlsProps): React.ReactElement => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-4">
      {/* Search input */}
      <div className="relative flex-1 max-w-sm">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          type="text"
          placeholder={t('savedPaths.searchPlaceholder')}
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          className="pl-9 pr-9"
        />
        {searchQuery && (
          <button
            onClick={() => onSearchChange('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            aria-label={t('common.clear')}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Broken paths filter */}
      {brokenCount > 0 && (
        <Button
          variant={showBrokenOnly ? 'destructive' : 'outline'}
          size="sm"
          onClick={onToggleBrokenOnly}
          className="gap-2"
        >
          <AlertTriangle className="h-4 w-4" />
          {showBrokenOnly
            ? t('savedPaths.showAll')
            : t('savedPaths.showBrokenOnly')}
        </Button>
      )}
    </div>
  );
};

/**
 * Bookmarks page component
 */
const Bookmarks: React.FC = () => {
  const navigate = useNavigate();

  const { t } = useTranslation();

  // State
  const [searchQuery, setSearchQuery] = useState('');
  const [showBrokenOnly, setShowBrokenOnly] = useState(false);
  const [deletingPathId, setDeletingPathId] = useState<string | null>(null);

  // Hook for saved paths
  const { savedPaths, isLoading, error, deletePath, refresh } = useSavedPaths();

  // Calculate broken count
  const brokenCount = useMemo(
    () => savedPaths.filter((p) => !p.isValid).length,
    [savedPaths]
  );

  // Filter paths by search query
  const filteredPaths = useMemo(() => {
    let result = savedPaths;

    // Apply broken filter
    if (showBrokenOnly) {
      result = result.filter((p) => !p.isValid);
    }

    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(
        (p) =>
          p.name?.toLowerCase().includes(query) ||
          p.startEntityName.toLowerCase().includes(query) ||
          p.endEntityName.toLowerCase().includes(query)
      );
    }

    return result;
  }, [savedPaths, searchQuery, showBrokenOnly]);

  // Handle view path
  const handleViewPath = useCallback(
    (pathId: string) => {
      // Navigate to a path detail view or open in a modal
      // For now, navigate to the network page with the path
      navigate(`/bookmarks/${pathId}`);
    },
    [navigate]
  );

  // Handle delete path: confirmed first, the delete cannot be undone.
  const { confirm } = useConfirmationModal();
  const handleDeletePath = useCallback(
    (pathId: string) => {
      const path = savedPaths.find((p) => p.id === pathId);
      confirm({
        title: t('savedPaths.deleteConfirmTitle'),
        message: t('savedPaths.deleteConfirmMessage', {
          from: path?.startEntityName ?? '',
          to: path?.endEntityName ?? '',
        }),
        confirmText: t('common.delete'),
        cancelText: t('common.cancel'),
        variant: 'danger',
        onConfirm: async () => {
          setDeletingPathId(pathId);
          try {
            await deletePath(pathId);
          } finally {
            setDeletingPathId(null);
          }
        },
      });
    },
    [confirm, deletePath, savedPaths, t]
  );

  // Toggle broken only filter
  const handleToggleBrokenOnly = useCallback(() => {
    setShowBrokenOnly((prev) => !prev);
  }, []);

  return (
    <div className="flex flex-col gap-6 p-1" data-testid="page-bookmarks">
      {/* Header */}
      <BookmarksHeader
        onRefresh={refresh}
        isLoading={isLoading}
        pathCount={savedPaths.length}
        brokenCount={brokenCount}
      />

      {/* Filter controls */}
      <FilterControls
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        showBrokenOnly={showBrokenOnly}
        onToggleBrokenOnly={handleToggleBrokenOnly}
        brokenCount={brokenCount}
      />

      {/* Saved paths list */}
      <div className="rounded-lg border bg-card">
        <SavedPathsList
          paths={filteredPaths}
          isLoading={isLoading}
          error={error}
          onViewPath={handleViewPath}
          onDeletePath={handleDeletePath}
          deletingPathId={deletingPathId}
          data-testid="bookmarks-list"
        />
      </div>
    </div>
  );
};

export default Bookmarks;
