// SPDX-License-Identifier: EUPL-1.2
/**
 * BulkActionsToolbar Component
 * Story 1.13: Bulk Operations on Contacts
 *
 * Displays contextual actions when contacts are selected in the table.
 * Provides bulk delete, tag, and export operations, plus a manual merge
 * when exactly two contacts are selected.
 */

import React from 'react';
import {
  Trash2,
  Tag,
  Minus,
  Download,
  X,
  Loader2,
  AlertTriangle,
  GitMerge,
} from 'lucide-react';
import { Button, Badge } from '../../ui';
import { useTranslation } from '../../hooks';
import { cn } from '../../utils/cn';

/** Threshold for showing large selection warning */
const LARGE_SELECTION_THRESHOLD = 100;

/** A manual merge compares two records side by side. */
const MERGE_SELECTION_COUNT = 2;

export interface BulkActionsToolbarProps {
  /** Number of selected contacts */
  selectedCount: number;
  /** Clear selection callback */
  onClearSelection: () => void;
  /** Bulk delete callback */
  onBulkDelete: () => void;
  /** Bulk add tags callback */
  onBulkAddTags: () => void;
  /** Bulk remove tags callback */
  onBulkRemoveTags: () => void;
  /** Bulk export callback */
  onBulkExport: () => void;
  /** Merge callback; the button shows only when exactly two are selected */
  onMerge?: () => void;
  /** Whether a bulk operation is in progress */
  isLoading?: boolean;
  /** Whether actions are disabled */
  disabled?: boolean;
  /** Additional CSS classes */
  className?: string;
}

export const BulkActionsToolbar: React.FC<BulkActionsToolbarProps> = ({
  selectedCount,
  onClearSelection,
  onBulkDelete,
  onBulkAddTags,
  onBulkRemoveTags,
  onBulkExport,
  onMerge,
  isLoading = false,
  disabled = false,
  className,
}) => {
  const { tContacts, tCommon } = useTranslation();

  // Don't render if nothing is selected
  if (selectedCount === 0) {
    return null;
  }

  const isDisabled = disabled || isLoading;
  const isLargeSelection = selectedCount >= LARGE_SELECTION_THRESHOLD;
  const showMerge = !!onMerge && selectedCount === MERGE_SELECTION_COUNT;

  return (
    <div
      className={cn(
        'flex items-center gap-3 px-4 py-2 bg-primary/10 border border-primary/20 rounded-lg',
        'animate-in slide-in-from-top-2 duration-200',
        className
      )}
      role="toolbar"
      aria-label={tContacts('bulkActions.toolbar') || 'Bulk actions toolbar'}
      data-testid="bulk-actions-toolbar"
    >
      {/* Selection count */}
      <div className="flex items-center gap-2">
        <span
          className="text-sm font-medium text-primary"
          data-testid="bulk-actions-count"
        >
          {tContacts('bulkActions.selected', { count: selectedCount }) ||
            `${selectedCount} selected`}
        </span>
        {/* Large selection warning */}
        {isLargeSelection && (
          <Badge
            variant="outline"
            className="text-warning-600 border-warning-200 bg-warning-50 dark:bg-warning-800/30"
            data-testid="bulk-actions-large-warning"
          >
            <AlertTriangle size={12} className="mr-1" />
            {tContacts('bulkActions.largeSelection') || 'Large selection'}
          </Badge>
        )}
        <Button
          variant="ghost"
          size="sm"
          onClick={onClearSelection}
          disabled={isLoading}
          className="h-7 px-2 text-muted-foreground hover:text-foreground"
          data-testid="bulk-actions-clear"
        >
          <X size={14} className="mr-1" />
          {tCommon('clear') || 'Clear'}
        </Button>
      </div>

      {/* Separator */}
      <div className="h-6 w-px bg-border" />

      {/* Action buttons */}
      <div className="flex items-center gap-2">
        {/* Merge (exactly two contacts) */}
        {showMerge && (
          <Button
            variant="outline"
            size="sm"
            onClick={onMerge}
            disabled={isDisabled}
            className="h-8"
            data-testid="bulk-actions-merge"
          >
            <GitMerge size={14} className="mr-2" />
            {tContacts('bulkActions.merge')}
          </Button>
        )}

        {/* Add Tags */}
        <Button
          variant="outline"
          size="sm"
          onClick={onBulkAddTags}
          disabled={isDisabled}
          className="h-8"
          data-testid="bulk-actions-add-tags"
        >
          {isLoading ? (
            <Loader2 size={14} className="mr-2 animate-spin" />
          ) : (
            <Tag size={14} className="mr-2" />
          )}
          {tContacts('bulkActions.addTags') || 'Add Tags'}
        </Button>

        {/* Remove Tags */}
        <Button
          variant="outline"
          size="sm"
          onClick={onBulkRemoveTags}
          disabled={isDisabled}
          className="h-8"
          data-testid="bulk-actions-remove-tags"
        >
          {isLoading ? (
            <Loader2 size={14} className="mr-2 animate-spin" />
          ) : (
            <Minus size={14} className="mr-2" />
          )}
          {tContacts('bulkActions.removeTags') || 'Remove Tags'}
        </Button>

        {/* Export */}
        <Button
          variant="outline"
          size="sm"
          onClick={onBulkExport}
          disabled={isDisabled}
          className="h-8"
          data-testid="bulk-actions-export"
        >
          {isLoading ? (
            <Loader2 size={14} className="mr-2 animate-spin" />
          ) : (
            <Download size={14} className="mr-2" />
          )}
          {tContacts('bulkActions.export') || 'Export'}
        </Button>

        {/* Delete */}
        <Button
          variant="destructive"
          size="sm"
          onClick={onBulkDelete}
          disabled={isDisabled}
          className="h-8"
          data-testid="bulk-actions-delete"
        >
          {isLoading ? (
            <Loader2 size={14} className="mr-2 animate-spin" />
          ) : (
            <Trash2 size={14} className="mr-2" />
          )}
          {tContacts('bulkActions.delete') || 'Delete'}
        </Button>
      </div>
    </div>
  );
};

export default BulkActionsToolbar;
