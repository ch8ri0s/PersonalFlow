// SPDX-License-Identifier: EUPL-1.2
/**
 * Graph Legend
 *
 * Displays the 3 core entity types with color coding.
 */

import React from 'react';
import { Panel } from '@xyflow/react';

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

export interface GraphLegendProps {
  className?: string;
}

export const GraphLegend: React.FC<GraphLegendProps> = ({
  className = '',
}) => {
  return (
    <Panel
      position="bottom-left"
      className={`bg-background/95 backdrop-blur-sm rounded-lg border shadow-lg p-3 ${className}`}
    >
      <div className="flex gap-3">
        {LEGEND_TYPES.map(({ type, color }) => (
          <div key={type} className="flex items-center gap-1.5">
            <div
              className="w-2.5 h-2.5 rounded-full"
              style={{
                backgroundColor: color,
                boxShadow: `0 0 4px ${color}88`,
              }}
            />
            <span className="text-muted-foreground text-xs">{type}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
};
