// SPDX-License-Identifier: EUPL-1.2
/**
 * BrokenPathIndicator Component
 *
 * Story 3.9: Save Relationship Paths - Task 7
 *
 * Visual indicator for broken paths (where entities have been deleted)
 * with option to remove the broken path.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Trash2, Info } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../ui/shadcn/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../ui/Tooltip';

/**
 * Props for BrokenPathIndicator component
 */
export interface BrokenPathIndicatorProps {
  /** IDs of entities that no longer exist */
  brokenEntityIds?: string[];
  /** Total entities in the path */
  totalEntities?: number;
  /** Callback to remove the broken path */
  onRemove?: () => void;
  /** Whether removal is in progress */
  isRemoving?: boolean;
  /** Display variant */
  variant?: 'badge' | 'inline' | 'card';
  /** Additional class name */
  className?: string;
}

/**
 * Badge variant - compact display
 */
const BadgeVariant = ({
  brokenCount,
  onRemove,
  isRemoving,
  className,
}: {
  brokenCount: number;
  onRemove?: () => void;
  isRemoving?: boolean;
  className?: string;
}): React.ReactElement => {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 px-2 py-1 rounded-full',
        'bg-destructive/10 text-destructive text-xs font-medium',
        className
      )}
    >
      <AlertTriangle className="h-3 w-3" />
      <span>
        {t('savedPaths.brokenEntities', { count: brokenCount })}
      </span>
      {onRemove && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onRemove}
          disabled={isRemoving}
          className="h-4 w-4 p-0 ml-1 hover:bg-destructive/20"
          aria-label={t('savedPaths.removeBrokenPath')}
        >
          <Trash2 className="h-3 w-3" />
        </Button>
      )}
    </div>
  );
};

/**
 * Inline variant - single line display
 */
const InlineVariant = ({
  brokenCount,
  totalEntities,
  className,
}: {
  brokenCount: number;
  totalEntities: number;
  className?: string;
}): React.ReactElement => {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'flex items-center gap-2 text-destructive',
        className
      )}
    >
      <AlertTriangle className="h-4 w-4 flex-shrink-0" />
      <span className="text-sm">
        {t('savedPaths.brokenPathInline', {
          broken: brokenCount,
          total: totalEntities,
        })}
      </span>
    </div>
  );
};

/**
 * Card variant - detailed display with action
 */
const CardVariant = ({
  brokenCount,
  totalEntities,
  onRemove,
  isRemoving,
  className,
}: {
  brokenCount: number;
  totalEntities: number;
  onRemove?: () => void;
  isRemoving?: boolean;
  className?: string;
}): React.ReactElement => {
  const { t } = useTranslation();

  return (
    <div
      className={cn(
        'flex items-start gap-3 p-4 rounded-lg border border-destructive/30 bg-destructive/5',
        className
      )}
    >
      <AlertTriangle className="h-5 w-5 text-destructive flex-shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-medium text-destructive">
          {t('savedPaths.brokenPathTitle')}
        </h4>
        <p className="text-sm text-muted-foreground mt-1">
          {t('savedPaths.brokenPathDescription', {
            broken: brokenCount,
            total: totalEntities,
          })}
        </p>
        {onRemove && (
          <Button
            variant="outline"
            size="sm"
            onClick={onRemove}
            disabled={isRemoving}
            className="mt-3 text-destructive border-destructive/30 hover:bg-destructive/10"
          >
            <Trash2 className="h-4 w-4 mr-2" />
            {t('savedPaths.removeBrokenPath')}
          </Button>
        )}
      </div>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 w-6 p-0 text-muted-foreground"
            >
              <Info className="h-4 w-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="left" className="max-w-[250px]">
            {t('savedPaths.brokenPathHelp')}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
};

/**
 * BrokenPathIndicator component
 */
export const BrokenPathIndicator = ({
  brokenEntityIds = [],
  totalEntities = 0,
  onRemove,
  isRemoving = false,
  variant = 'badge',
  className,
}: BrokenPathIndicatorProps): React.ReactElement | null => {
  const brokenCount = brokenEntityIds.length;

  // Don't render if no broken entities
  if (brokenCount === 0) {
    return null;
  }

  switch (variant) {
    case 'badge':
      return (
        <BadgeVariant
          brokenCount={brokenCount}
          onRemove={onRemove}
          isRemoving={isRemoving}
          className={className}
        />
      );
    case 'inline':
      return (
        <InlineVariant
          brokenCount={brokenCount}
          totalEntities={totalEntities}
          className={className}
        />
      );
    case 'card':
      return (
        <CardVariant
          brokenCount={brokenCount}
          totalEntities={totalEntities}
          onRemove={onRemove}
          isRemoving={isRemoving}
          className={className}
        />
      );
    default:
      return null;
  }
};

export default BrokenPathIndicator;
