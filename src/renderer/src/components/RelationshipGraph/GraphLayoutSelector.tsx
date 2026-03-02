// SPDX-License-Identifier: EUPL-1.2
/**
 * @fileoverview GraphLayoutSelector - Layout algorithm selector for graph visualization
 * @module components/RelationshipGraph/GraphLayoutSelector
 */

import React from 'react';
import { Panel } from '@xyflow/react';
import { Circle, GitBranch, Network, Orbit } from 'lucide-react';
import type { LayoutType } from '../../../../types/graph';

/**
 * Props for GraphLayoutSelector component
 *
 * @interface GraphLayoutSelectorProps
 * @property {LayoutType} currentLayout - Currently active layout algorithm
 * @property {function} onLayoutChange - Callback when layout is changed
 * @property {boolean} [disabled] - Whether the selector is disabled
 */
export interface GraphLayoutSelectorProps {
  currentLayout: LayoutType;
  onLayoutChange: (layout: LayoutType) => void;
  disabled?: boolean;
}

/**
 * Layout configuration with metadata
 */
const LAYOUT_OPTIONS: Array<{
  type: LayoutType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}> = [
  {
    type: 'circular',
    label: 'Circular',
    icon: Circle,
    description: 'Nodes arranged in a circle',
  },
  {
    type: 'force',
    label: 'Force',
    icon: Network,
    description: 'Physics-based force-directed layout',
  },
  {
    type: 'hierarchical',
    label: 'Hierarchical',
    icon: GitBranch,
    description: 'Top-down tree structure',
  },
  {
    type: 'radial',
    label: 'Radial',
    icon: Orbit,
    description: 'Radial layout from center',
  },
];

/**
 * GraphLayoutSelector Component
 *
 * Provides a UI for selecting different graph layout algorithms.
 * Displays as a panel with icon buttons for each layout type.
 *
 * @component
 * @param {GraphLayoutSelectorProps} props - Component properties
 * @returns {React.ReactElement} Layout selector UI
 *
 * @example
 * ```tsx
 * <GraphLayoutSelector
 *   currentLayout="circular"
 *   onLayoutChange={(layout) => setLayout(layout)}
 * />
 * ```
 */
export const GraphLayoutSelector: React.FC<GraphLayoutSelectorProps> = ({
  currentLayout,
  onLayoutChange,
  disabled = false,
}) => {
  return (
    <Panel
      position="top-left"
      className="bg-background/95 backdrop-blur-sm rounded-lg border shadow-lg p-2"
    >
      <div className="flex flex-col gap-1">
        <div className="text-xs font-semibold text-foreground mb-1 px-2">
          Layout
        </div>
        {LAYOUT_OPTIONS.map((option) => {
          const Icon = option.icon;
          const isActive = currentLayout === option.type;

          return (
            <button
              key={option.type}
              onClick={() => !disabled && onLayoutChange(option.type)}
              disabled={disabled}
              className={`
                flex items-center gap-2 px-3 py-2 rounded-md text-xs transition-all
                ${
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }
                ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
              `}
              title={option.description}
              aria-label={`${option.label} layout`}
              aria-pressed={isActive}
            >
              <Icon className="h-4 w-4" />
              <span className="font-medium">{option.label}</span>
            </button>
          );
        })}
      </div>
    </Panel>
  );
};
