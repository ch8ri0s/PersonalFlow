/**
 * Graph Legend
 *
 * Displays entity types present in the graph with color coding.
 * Only shows entity types that are actually in the graph.
 */

import React from 'react';
import { Panel } from '@xyflow/react';

// Entity type colors matching PersonalFlow design system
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

export interface GraphLegendProps {
  entityTypes: string[]; // List of entity types present in the graph
  className?: string;
}

export const GraphLegend: React.FC<GraphLegendProps> = ({
  entityTypes,
  className = '',
}) => {
  return (
    <Panel
      position="bottom-left"
      className={`bg-background/95 backdrop-blur-sm rounded-lg border shadow-lg p-3 ${className}`}
    >
      <div className="text-xs font-semibold mb-2 text-foreground">
        Entity Types
      </div>
      <div className="flex flex-wrap gap-2 max-w-xs">
        {entityTypes.map((type) => {
          const color =
            ENTITY_COLORS[type as keyof typeof ENTITY_COLORS] || '#64748b';

          return (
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
          );
        })}
      </div>
    </Panel>
  );
};
