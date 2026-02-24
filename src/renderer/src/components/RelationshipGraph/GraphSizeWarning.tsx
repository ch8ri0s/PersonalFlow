// SPDX-License-Identifier: EUPL-1.2
/**
 * @fileoverview GraphSizeWarning - Warning banner for large graphs
 * @module components/RelationshipGraph/GraphSizeWarning
 */

import React from 'react';
import { Panel } from '@xyflow/react';
import { AlertTriangle, X } from 'lucide-react';
import { GRAPH_SIZE_LIMITS } from '../../../../types/graph';

/**
 * Props for GraphSizeWarning component
 *
 * @interface GraphSizeWarningProps
 * @property {number} nodeCount - Current number of nodes in the graph
 * @property {function} [onDismiss] - Optional callback when warning is dismissed
 */
export interface GraphSizeWarningProps {
  nodeCount: number;
  onDismiss?: () => void;
}

/**
 * GraphSizeWarning Component
 *
 * Displays a warning banner when the graph size exceeds recommended limits.
 * Helps users understand performance implications of large graphs.
 *
 * @component
 * @param {GraphSizeWarningProps} props - Component properties
 * @returns {React.ReactElement | null} Warning banner or null if no warning needed
 *
 * @example
 * ```tsx
 * <GraphSizeWarning
 *   nodeCount={250}
 *   onDismiss={() => setWarningDismissed(true)}
 * />
 * ```
 */
export const GraphSizeWarning: React.FC<GraphSizeWarningProps> = ({
  nodeCount,
  onDismiss,
}) => {
  // Determine warning level
  const isError = nodeCount >= GRAPH_SIZE_LIMITS.ERROR_THRESHOLD;
  const isWarning =
    nodeCount >= GRAPH_SIZE_LIMITS.WARNING_THRESHOLD && !isError;

  // Don't show if graph is within safe limits
  if (!isWarning && !isError) {
    return null;
  }

  const warningText = isError
    ? `Large graph detected (${nodeCount} nodes). Performance may be significantly impacted.`
    : `Medium graph size (${nodeCount} nodes). Consider filtering to improve performance.`;

  const recommendedMax = GRAPH_SIZE_LIMITS.RECOMMENDED_MAX;

  return (
    <Panel
      position="top-left"
      style={{ left: '50%', transform: 'translateX(-50%)' }}
      className={`
        rounded-lg border shadow-lg p-3 max-w-md backdrop-blur-sm
        ${isError ? 'bg-destructive/95 border-destructive text-destructive-foreground' : 'bg-warning/95 border-warning text-warning-foreground'}
      `}
    >
      <div className="flex items-start gap-3">
        {/* Warning icon */}
        <AlertTriangle className="h-5 w-5 flex-shrink-0 mt-0.5" />

        {/* Warning content */}
        <div className="flex-1 text-sm">
          <p className="font-semibold mb-1">{warningText}</p>
          <p className="text-xs opacity-90">
            Recommended max: {recommendedMax} nodes. Try filtering by entity
            type, date range, or relationships.
          </p>
        </div>

        {/* Dismiss button */}
        {onDismiss && (
          <button
            onClick={onDismiss}
            className="flex-shrink-0 p-1 rounded hover:bg-black/10 transition-colors"
            aria-label="Dismiss warning"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
    </Panel>
  );
};
