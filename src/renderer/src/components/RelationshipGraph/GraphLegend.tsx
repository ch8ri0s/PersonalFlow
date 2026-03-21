// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph Legend
 *
 * Displays entity types, edge types, and analytics indicators.
 * When `standalone` is true (sigma mode), renders as an absolutely-positioned
 * div rather than a ReactFlow Panel (which requires a ReactFlow context).
 */

import React from 'react';
import { Panel } from '@xyflow/react';
import { useTranslation } from '../../hooks';
import type { GraphFilterOptions } from '../../hooks/domain/useExpandCollapseGraph';

export const ENTITY_COLORS = {
  Contact: '#3b82f6', // blue
  Company: '#10b981', // emerald
  Email: '#6366f1', // indigo
  Phone: '#8b5cf6', // violet
  Meeting: '#f59e0b', // amber
  Note: '#64748b', // slate
  Tag: '#ec4899', // pink
  User: '#06b6d4', // cyan
} as const;

const LEGEND_TYPES = [
  { type: 'Contact', color: ENTITY_COLORS.Contact },
  { type: 'Company', color: ENTITY_COLORS.Company },
  { type: 'Tag', color: ENTITY_COLORS.Tag },
] as const;

/** Maps edge type key → filterByRelationType value(s) */
const EDGE_TYPE_FILTER: Record<string, string[]> = {
  worksAtCurrent: ['works_at'],
  worksAtFormer: ['works_at'],
  taggedWith: ['tagged_with'],
  social: ['knows'],
};

const EDGE_TYPES = [
  {
    key: 'worksAtCurrent',
    color: '#10b981',
    dashArray: undefined,
    i18nKey: 'legend.worksAtCurrent',
  },
  {
    key: 'worksAtFormer',
    color: '#10b981',
    dashArray: '4,3',
    i18nKey: 'legend.worksAtFormer',
  },
  {
    key: 'taggedWith',
    color: '#ec4899',
    dashArray: undefined,
    i18nKey: 'legend.taggedWith',
  },
  {
    key: 'social',
    color: '#94a3b8',
    dashArray: undefined,
    i18nKey: 'legend.social',
  },
] as const;

const ANALYTICS_INDICATORS = [
  { key: 'bridge', i18nKey: 'legend.bridge' },
  { key: 'community', i18nKey: 'legend.community' },
] as const;

export interface GraphLegendProps {
  className?: string;
  /** When true, renders as positioned div rather than ReactFlow Panel */
  standalone?: boolean;
  /** Current active filter options — used to show active state */
  filterOptions?: GraphFilterOptions;
  /** Called when user clicks an edge type to toggle the filter */
  onFilterChange?: (opts: GraphFilterOptions) => void;
}

const LEGEND_I18N_KEYS: Record<string, string> = {
  Contact: 'legend.contact',
  Company: 'legend.company',
  Tag: 'legend.tag',
};

const LegendContent: React.FC<
  Omit<GraphLegendProps, 'standalone' | 'className'>
> = ({ filterOptions, onFilterChange }) => {
  const { tGraphMode } = useTranslation();

  const activeRelationTypes = filterOptions?.filterByRelationType ?? [];

  const isEdgeTypeActive = (key: string): boolean => {
    const filter = EDGE_TYPE_FILTER[key];
    if (!filter || activeRelationTypes.length === 0) return false;
    return filter.some((r) => activeRelationTypes.includes(r));
  };

  const handleEdgeTypeClick = (key: string) => {
    if (!onFilterChange) return;
    const filter = EDGE_TYPE_FILTER[key] ?? [];
    onFilterChange({ filterByRelationType: filter });
  };

  return (
    <>
      {/* Entity types */}
      <div className="flex gap-3 flex-wrap">
        {LEGEND_TYPES.map(({ type, color }) => (
          <div key={type} className="flex items-center gap-1.5">
            <div
              className="w-2.5 h-2.5 rounded-full"
              style={{
                backgroundColor: color,
                boxShadow: `0 0 4px ${color}88`,
              }}
            />
            <span className="text-muted-foreground text-xs">
              {tGraphMode(LEGEND_I18N_KEYS[type] || type)}
            </span>
          </div>
        ))}
      </div>

      {/* Edge types */}
      <div className="flex gap-3 flex-wrap mt-2">
        {EDGE_TYPES.map(({ key, color, dashArray, i18nKey }) => {
          const active = isEdgeTypeActive(key);
          return (
            <button
              key={key}
              type="button"
              onClick={() => handleEdgeTypeClick(key)}
              className={`flex items-center gap-1.5 rounded px-1 -mx-1 transition-colors ${
                active
                  ? 'bg-accent text-accent-foreground'
                  : 'hover:bg-accent/50'
              } ${onFilterChange ? 'cursor-pointer' : 'cursor-default'}`}
              aria-pressed={active}
              aria-label={tGraphMode(i18nKey)}
            >
              <svg width="16" height="8" aria-hidden="true">
                <line
                  x1="0"
                  y1="4"
                  x2="16"
                  y2="4"
                  stroke={color}
                  strokeWidth="2"
                  strokeDasharray={dashArray}
                />
              </svg>
              <span className="text-muted-foreground text-xs">
                {tGraphMode(i18nKey)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Analytics indicators */}
      <div className="flex gap-3 flex-wrap mt-2">
        {/* Bridge contact: amber glow ring */}
        <div className="flex items-center gap-1.5">
          <svg width="12" height="12" aria-hidden="true">
            <circle
              cx="6"
              cy="6"
              r="4"
              fill="none"
              stroke="#f59e0b"
              strokeWidth="2"
            />
          </svg>
          <span className="text-muted-foreground text-xs">
            {tGraphMode(ANALYTICS_INDICATORS[0].i18nKey)}
          </span>
        </div>
        {/* Community halo: dashed circle */}
        <div className="flex items-center gap-1.5">
          <svg width="12" height="12" aria-hidden="true">
            <circle
              cx="6"
              cy="6"
              r="4"
              fill="none"
              stroke="#8b5cf6"
              strokeWidth="1.5"
              strokeDasharray="3,2"
            />
          </svg>
          <span className="text-muted-foreground text-xs">
            {tGraphMode(ANALYTICS_INDICATORS[1].i18nKey)}
          </span>
        </div>
      </div>
    </>
  );
};

export const GraphLegend: React.FC<GraphLegendProps> = ({
  className = '',
  standalone = false,
  filterOptions,
  onFilterChange,
}) => {
  const panelClass = `bg-background/95 backdrop-blur-sm rounded-lg border shadow-lg p-3 ${className}`;

  if (standalone) {
    return (
      <div className={`absolute bottom-4 left-4 z-10 ${panelClass}`}>
        <LegendContent
          filterOptions={filterOptions}
          onFilterChange={onFilterChange}
        />
      </div>
    );
  }

  return (
    <Panel position="bottom-left" className={panelClass}>
      <LegendContent
        filterOptions={filterOptions}
        onFilterChange={onFilterChange}
      />
    </Panel>
  );
};
