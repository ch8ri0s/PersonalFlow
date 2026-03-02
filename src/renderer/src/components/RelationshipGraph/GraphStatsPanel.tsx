// SPDX-License-Identifier: EUPL-1.2
/**
 * @fileoverview GraphStatsPanel - Real-time graph visualization statistics
 * @module components/RelationshipGraph/GraphStatsPanel
 */

import React from 'react';
import { Panel } from '@xyflow/react';

/**
 * Props for the GraphStatsPanel component
 *
 * @interface GraphStatsPanelProps
 * @property {number} nodeCount - Total number of nodes in the graph
 * @property {number} edgeCount - Total number of edges (relationships) in the graph
 * @property {Record<string, number>} [relationCounts] - Count of each relationship type
 * @property {string} [className] - Additional CSS classes to apply
 *
 * @example
 * ```tsx
 * <GraphStatsPanel
 *   nodeCount={50}
 *   edgeCount={75}
 *   relationCounts={{ works_at: 25, tagged_with: 10 }}
 * />
 * ```
 */
export interface GraphStatsPanelProps {
  nodeCount: number;
  edgeCount: number;
  relationCounts?: Record<string, number>;
  className?: string;
}

/**
 * GraphStatsPanel Component
 *
 * Displays real-time statistics in the top-right corner of the graph view.
 * Updates automatically as the graph data changes. Provides at-a-glance
 * information about the size and complexity of the visualized network.
 *
 * @component
 * @param {GraphStatsPanelProps} props - Component properties
 * @returns {React.ReactElement} A panel displaying graph statistics
 */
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
