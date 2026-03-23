// SPDX-License-Identifier: EUPL-1.2
/**
 * ViewModeToggle - Pill/segmented control for switching between Classic and Graph views
 *
 * Claude-style toggle with sliding highlight animation.
 * Uses CSS transforms for smooth transitions (no animation library).
 */

import React from 'react';
import { List, Network } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { cn } from '../../utils/cn';
import type { ViewMode } from '../../stores/uiStore';

interface ViewModeToggleProps {
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

export const ViewModeToggle: React.FC<ViewModeToggleProps> = ({
  viewMode,
  onViewModeChange,
}) => {
  const { tViewMode } = useTranslation();

  return (
    <div
      role="radiogroup"
      aria-label={tViewMode('toggleLabel')}
      className="relative flex items-center bg-muted dark:bg-[#17304A] rounded-lg p-0.5"
      data-testid="view-mode-toggle"
    >
      {/* Sliding highlight */}
      <div
        className="absolute h-[calc(100%-4px)] w-[calc(50%-2px)] bg-background dark:bg-[#1E3D59] rounded-md shadow-sm transition-transform duration-200 ease-out"
        style={{
          transform:
            viewMode === 'graph' ? 'translateX(100%)' : 'translateX(0)',
        }}
        aria-hidden="true"
      />

      {/* Classic button */}
      <button
        role="radio"
        aria-checked={viewMode === 'classic'}
        aria-label={tViewMode('switchToClassic')}
        onClick={() => onViewModeChange('classic')}
        className={cn(
          'relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-200',
          viewMode === 'classic'
            ? 'text-foreground'
            : 'text-muted-foreground hover:text-foreground'
        )}
        data-testid="view-mode-classic"
      >
        <List size={14} aria-hidden="true" />
        <span>{tViewMode('classic')}</span>
      </button>

      {/* Graph button */}
      <button
        role="radio"
        aria-checked={viewMode === 'graph'}
        aria-label={tViewMode('switchToGraph')}
        onClick={() => onViewModeChange('graph')}
        className={cn(
          'relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors duration-200',
          viewMode === 'graph'
            ? 'text-foreground'
            : 'text-muted-foreground hover:text-foreground'
        )}
        data-testid="view-mode-graph"
      >
        <Network size={14} aria-hidden="true" />
        <span>{tViewMode('graph')}</span>
      </button>
    </div>
  );
};
