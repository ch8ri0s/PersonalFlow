// SPDX-License-Identifier: EUPL-1.2
/**
 * @fileoverview GraphLoadingState - Loading state for graph data
 * @module components/RelationshipGraph/GraphLoadingState
 */

import React from 'react';
import { Loader2, Network } from 'lucide-react';

/**
 * Props for GraphLoadingState component
 *
 * @interface GraphLoadingStateProps
 * @property {string} [message] - Custom loading message
 * @property {number} [progress] - Optional progress percentage (0-100)
 */
export interface GraphLoadingStateProps {
  message?: string;
  progress?: number;
}

/**
 * GraphLoadingState Component
 *
 * Displays an animated loading state while graph data is being fetched
 * or processed. Optionally shows progress for long-running operations.
 *
 * @component
 * @param {GraphLoadingStateProps} props - Component properties
 * @returns {React.ReactElement} Loading state UI
 *
 * @example
 * ```tsx
 * <GraphLoadingState message="Building knowledge graph..." />
 * ```
 *
 * @example
 * ```tsx
 * <GraphLoadingState
 *   message="Processing relationships..."
 *   progress={65}
 * />
 * ```
 */
export const GraphLoadingState: React.FC<GraphLoadingStateProps> = ({
  message = 'Loading network data...',
  progress,
}) => {
  return (
    <div className="flex flex-col items-center justify-center h-full w-full bg-background">
      <div className="flex flex-col items-center gap-6 max-w-md text-center p-8">
        {/* Animated icon */}
        <div className="relative">
          {/* Spinning outer ring */}
          <div className="absolute inset-0 border-4 border-primary/20 rounded-full" />
          <div className="absolute inset-0 border-4 border-t-primary rounded-full animate-spin" />

          {/* Inner icon */}
          <div className="relative bg-background rounded-full p-6">
            <Network
              className="h-12 w-12 text-primary animate-pulse"
              strokeWidth={1.5}
            />
          </div>
        </div>

        {/* Message */}
        <div className="space-y-2">
          <div className="flex items-center justify-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <h3 className="text-base font-medium text-foreground">{message}</h3>
          </div>

          {/* Progress bar (optional) */}
          {progress !== undefined && (
            <div className="w-64 mt-4">
              <div className="flex justify-between text-xs text-muted-foreground mb-1">
                <span>Progress</span>
                <span>{Math.round(progress)}%</span>
              </div>
              <div className="h-2 bg-muted rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-300 ease-out"
                  style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Loading tips */}
        <div className="mt-2">
          <p className="text-xs text-muted-foreground">
            Building relationships between contacts, companies, and entities...
          </p>
        </div>
      </div>
    </div>
  );
};
