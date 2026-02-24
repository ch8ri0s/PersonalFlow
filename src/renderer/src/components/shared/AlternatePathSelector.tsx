// SPDX-License-Identifier: EUPL-1.2
/**
 * AlternatePathSelector - UI for selecting between multiple connection paths
 *
 * Story 3.7: View Relationship Chain Between Entities (AC #3)
 *
 * Provides:
 * - Path count indicator showing total paths found
 * - Dropdown/tabs to switch between paths
 * - Visual indication of current path selection
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Route, ChevronDown, Check } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../../ui/shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../../ui/shadcn/dropdown-menu';
import { Badge } from '../../ui/Badge';

/**
 * Props for AlternatePathSelector component
 */
export interface AlternatePathSelectorProps {
  /** Total number of paths found */
  totalPaths: number;
  /** Currently selected path index (0-based) */
  selectedIndex: number;
  /** Path lengths for each path (number of relations/hops) */
  pathLengths: number[];
  /** Callback when a path is selected */
  onSelectPath: (index: number) => void;
  /** Additional class name */
  className?: string;
  /** Disabled state */
  disabled?: boolean;
}

/**
 * AlternatePathSelector component
 */
export const AlternatePathSelector = ({
  totalPaths,
  selectedIndex,
  pathLengths,
  onSelectPath,
  className,
  disabled = false,
}: AlternatePathSelectorProps): React.ReactElement | null => {
  const { t } = useTranslation();

  // Don't render if only one path or no paths
  if (totalPaths <= 1) {
    return null;
  }

  return (
    <div
      className={cn('flex items-center gap-2', className)}
      role="navigation"
      aria-label={t('alternatePaths.navigation')}
    >
      {/* Path count indicator */}
      <Badge variant="secondary" className="flex items-center gap-1">
        <Route className="h-3 w-3" />
        <span>
          {t('alternatePaths.pathCount', { count: totalPaths })}
        </span>
      </Badge>

      {/* Path selector dropdown */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            disabled={disabled}
            className="flex items-center gap-1"
            aria-label={t('alternatePaths.selectPath')}
          >
            <span>
              {t('alternatePaths.currentPath', {
                current: selectedIndex + 1,
                total: totalPaths,
              })}
            </span>
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {pathLengths.map((length, index) => (
            <DropdownMenuItem
              key={`path-${index}`}
              onClick={() => onSelectPath(index)}
              className={cn(
                'flex items-center justify-between gap-4',
                selectedIndex === index && 'bg-accent'
              )}
            >
              <span>
                {index === 0
                  ? t('alternatePaths.shortestPath')
                  : t('alternatePaths.alternativePath', { number: index })}
              </span>
              <span className="flex items-center gap-2">
                <span className="text-muted-foreground text-xs">
                  {t('alternatePaths.hops', { count: length })}
                </span>
                {selectedIndex === index && (
                  <Check className="h-4 w-4 text-primary" />
                )}
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};

export default AlternatePathSelector;
