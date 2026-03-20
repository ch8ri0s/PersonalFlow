// SPDX-License-Identifier: EUPL-1.2
/**
 * @fileoverview GraphStatsPanel - Real-time graph visualization statistics
 * @module components/RelationshipGraph/GraphStatsPanel
 */

import React from 'react';
import { Panel } from '@xyflow/react';
import { useTranslation } from '../../hooks';

/**
 * Props for the GraphStatsPanel component
 *
 * @interface GraphStatsPanelProps
 * @property {number} nodeCount - Total number of nodes in the graph
 * @property {number} edgeCount - Total number of edges (relationships) in the graph
 * @property {Record<string, number>} [relationCounts] - Count of each relationship type
 * @property {number} [visibleNodeCount] - Visible node count from mirror state (Sigma path)
 * @property {string} [className] - Additional CSS classes to apply
 */
export interface GraphStatsPanelProps {
  nodeCount: number;
  edgeCount: number;
  relationCounts?: Record<string, number>;
  visibleNodeCount?: number;
  className?: string;
}

/** Threshold above which the large-graph warning is shown */
const LARGE_GRAPH_THRESHOLD = 150;

/**
 * GraphStatsPanel Component
 *
 * Displays real-time statistics in the top-right corner of the graph view.
 * Updates automatically as the graph data changes. Provides at-a-glance
 * information about the size and complexity of the visualized network.
 *
 * When the visible node count exceeds 150, shows a warning badge.
 */
export const GraphStatsPanel: React.FC<GraphStatsPanelProps> = ({
  nodeCount,
  edgeCount,
  relationCounts,
  visibleNodeCount,
  className = '',
}) => {
  const { tGraphMode } = useTranslation();

  // Use visibleNodeCount if provided (Sigma path), otherwise nodeCount
  const effectiveNodeCount = visibleNodeCount ?? nodeCount;
  const showLargeGraphWarning = effectiveNodeCount > LARGE_GRAPH_THRESHOLD;

  return (
    <Panel
      position="top-right"
      className={`bg-background/95 backdrop-blur-sm rounded-lg border shadow-lg p-3 ${className}`}
    >
      <div className="flex gap-4 text-xs">
        <div className="flex flex-col">
          <span className="font-semibold text-foreground">{nodeCount}</span>
          <span className="text-muted-foreground">
            {tGraphMode('sidebar.nodes')}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="font-semibold text-foreground">{edgeCount}</span>
          <span className="text-muted-foreground">
            {tGraphMode('sidebar.links')}
          </span>
        </div>
        {relationCounts && Object.keys(relationCounts).length > 0 && (
          <div className="flex flex-col">
            <span className="font-semibold text-foreground">
              {Object.keys(relationCounts).length}
            </span>
            <span className="text-muted-foreground">
              {tGraphMode('sidebar.entityTypes')}
            </span>
          </div>
        )}
      </div>
      {showLargeGraphWarning && (
        <div className="mt-2 text-xs text-amber-600 dark:text-amber-400 font-medium">
          {tGraphMode('warning.largeGraph')}
        </div>
      )}
    </Panel>
  );
};
