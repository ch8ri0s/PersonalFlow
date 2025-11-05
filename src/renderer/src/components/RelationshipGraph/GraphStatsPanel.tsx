/**
 * Graph Stats Panel
 *
 * Displays real-time statistics about the graph visualization.
 * Shows node count, edge count, and other metrics.
 */

import React from 'react';
import { Panel } from '@xyflow/react';

export interface GraphStatsPanelProps {
  nodeCount: number;
  edgeCount: number;
  relationCounts?: Record<string, number>;
  className?: string;
}

export const GraphStatsPanel: React.FC<GraphStatsPanelProps> = ({
  nodeCount,
  edgeCount,
  relationCounts,
  className = '',
}) => {
  return (
    <Panel
      position="top-right"
      className={`bg-background/95 backdrop-blur-sm rounded-lg border shadow-lg p-3 ${className}`}
    >
      <div className="flex gap-4 text-xs">
        <div className="flex flex-col">
          <span className="font-semibold text-foreground">{nodeCount}</span>
          <span className="text-muted-foreground">Nodes</span>
        </div>
        <div className="flex flex-col">
          <span className="font-semibold text-foreground">{edgeCount}</span>
          <span className="text-muted-foreground">Links</span>
        </div>
        {relationCounts && Object.keys(relationCounts).length > 0 && (
          <div className="flex flex-col">
            <span className="font-semibold text-foreground">
              {Object.keys(relationCounts).length}
            </span>
            <span className="text-muted-foreground">Types</span>
          </div>
        )}
      </div>
    </Panel>
  );
};
