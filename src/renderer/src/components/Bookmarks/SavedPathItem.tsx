// SPDX-License-Identifier: EUPL-1.2
/**
 * SavedPathItem Component
 *
 * Story 3.9: Save Relationship Paths
 *
 * Displays a single saved path item with:
 * - Endpoint entity avatars and names
 * - Path length indicator
 * - Date saved
 * - Broken path indicator (if invalid)
 * - Actions: view, delete
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  UserCircle,
  Building2,
  ArrowRight,
  Trash2,
  AlertTriangle,
  ChevronRight,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../ui/shadcn/button';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../ui/Tooltip';
import { formatRelativeTime } from '../../utils/dateFormatters';
import type { SavedPathSummary } from '../../types/domain/savedPath';

/**
 * Props for SavedPathItem component
 */
export interface SavedPathItemProps {
  /** The saved path to display */
  path: SavedPathSummary;
  /** Callback when the path is clicked to view full chain */
  onView?: (pathId: string) => void;
  /** Callback when delete is clicked */
  onDelete?: (pathId: string) => void;
  /** Whether delete operation is in progress */
  isDeleting?: boolean;
  /** Additional class name */
  className?: string;
}

/**
 * Get icon for entity type
 */
function getEntityIcon(type: string): React.ReactNode {
  switch (type.toLowerCase()) {
    case 'contact':
      return <UserCircle className="h-5 w-5" />;
    case 'company':
      return <Building2 className="h-5 w-5" />;
    default:
      return <UserCircle className="h-5 w-5" />;
  }
}

/**
 * Endpoint display component
 */
interface EndpointDisplayProps {
  name: string;
  type: string;
}

const EndpointDisplay = ({
  name,
  type,
}: EndpointDisplayProps): React.ReactElement => {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <div className="flex-shrink-0 flex items-center justify-center w-8 h-8 rounded-full bg-muted text-muted-foreground">
        {getEntityIcon(type)}
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium truncate" title={name}>
          {name}
        </p>
        <p className="text-xs text-muted-foreground">{type}</p>
      </div>
    </div>
  );
};

/**
 * SavedPathItem component
 */
export const SavedPathItem = ({
  path,
  onView,
  onDelete,
  isDeleting = false,
  className,
}: SavedPathItemProps): React.ReactElement => {
  const { t } = useTranslation();

  const handleClick = (): void => {
    onView?.(path.id);
  };

  const handleKeyDown = (e: React.KeyboardEvent): void => {
    // Keys pressed on a control inside the row (the delete button) are that
    // control's: only the row itself opens the path.
    if (e.target !== e.currentTarget) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onView?.(path.id);
    }
  };

  const handleDelete = (e: React.MouseEvent): void => {
    e.stopPropagation();
    onDelete?.(path.id);
  };

  return (
    <li
      className={cn(
        'flex items-center gap-4 p-4 border-b border-border last:border-b-0',
        'hover:bg-accent/50 transition-colors',
        onView && 'cursor-pointer',
        !path.isValid && 'bg-destructive/5',
        className
      )}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      role={onView ? 'button' : undefined}
      tabIndex={onView ? 0 : undefined}
      aria-label={t('savedPaths.itemLabel', {
        from: path.startEntityName,
        to: path.endEntityName,
      })}
      data-testid={`saved-path-${path.id}`}
    >
      {/* Left side: Endpoints */}
      <div className="flex-1 flex items-center gap-3 min-w-0">
        {/* Start Entity */}
        <EndpointDisplay
          name={path.startEntityName}
          type={path.startEntityType}
        />

        {/* Arrow and path length */}
        <div className="flex flex-col items-center flex-shrink-0">
          <ArrowRight className="h-4 w-4 text-muted-foreground" />
          <span className="text-xs text-muted-foreground">
            {t('savedPaths.hops', { count: path.pathLength })}
          </span>
        </div>

        {/* End Entity */}
        <EndpointDisplay name={path.endEntityName} type={path.endEntityType} />
      </div>

      {/* Right side: Meta and actions */}
      <div className="flex items-center gap-3 flex-shrink-0">
        {/* Broken path indicator */}
        {!path.isValid && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="flex items-center gap-1 text-destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <span className="text-xs font-medium">
                    {t('savedPaths.broken')}
                  </span>
                </div>
              </TooltipTrigger>
              <TooltipContent>{t('savedPaths.brokenTooltip')}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}

        {/* Name badge (if set) */}
        {path.name && (
          <span className="text-xs bg-primary/10 text-primary px-2 py-1 rounded-full truncate max-w-[120px]">
            {path.name}
          </span>
        )}

        {/* Date saved */}
        <span className="text-xs text-muted-foreground whitespace-nowrap">
          {formatRelativeTime(path.savedAt)}
        </span>

        {/* Delete button */}
        {onDelete && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  aria-label={t('savedPaths.delete')}
                  className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{t('savedPaths.delete')}</TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}

        {/* View chevron */}
        {onView && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
      </div>
    </li>
  );
};

export default SavedPathItem;
