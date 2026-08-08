// SPDX-License-Identifier: EUPL-1.2
/**
 * @fileoverview GraphEmptyState - Empty state for graph with no data
 * @module components/RelationshipGraph/GraphEmptyState
 */

import React from 'react';
import { Network } from 'lucide-react';
import { useTranslation } from '../../hooks';

/**
 * Props for GraphEmptyState component
 *
 * @interface GraphEmptyStateProps
 * @property {string} [message] - Custom message to display
 * @property {string} [suggestion] - Suggestion text for user action
 */
export interface GraphEmptyStateProps {
  message?: string;
  suggestion?: string;
}

/**
 * GraphEmptyState Component
 *
 * Displays a friendly empty state when no graph data is available.
 * Provides guidance to users on what they can do to populate the graph.
 *
 * @component
 * @param {GraphEmptyStateProps} props - Component properties
 * @returns {React.ReactElement} Empty state UI
 *
 * @example
 * ```tsx
 * <GraphEmptyState
 *   message="No relationships found"
 *   suggestion="Add contacts and companies to see their connections"
 * />
 * ```
 */
export const GraphEmptyState: React.FC<GraphEmptyStateProps> = ({
  message,
  suggestion,
}) => {
  // These strings become user-visible for the first time in Story 61.5 (the
  // component was exported but rendered nowhere), so they are translated now.
  const { tGraphMode } = useTranslation();
  const title = message ?? tGraphMode('emptyState.generic.title');
  const hint = suggestion ?? tGraphMode('emptyState.generic.description');

  return (
    <section
      className="flex flex-col items-center justify-center h-full w-full bg-background"
      role="status"
      aria-live="polite"
    >
      <div className="flex flex-col items-center gap-4 max-w-md text-center p-8">
        {/* Icon */}
        <div className="relative">
          <div
            className="absolute inset-0 bg-primary/10 rounded-full animate-pulse"
            aria-hidden="true"
          />
          <div className="relative bg-background border-2 border-primary/20 rounded-full p-6">
            <Network
              className="h-16 w-16 text-muted-foreground"
              strokeWidth={1.5}
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Message */}
        <div className="space-y-2">
          <h3 className="text-lg font-semibold text-foreground">{title}</h3>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>

        {/* Optional tips */}
        <div className="mt-4 p-4 bg-muted/50 rounded-lg border border-border w-full">
          <p className="text-xs text-muted-foreground">
            <strong className="text-foreground">
              {tGraphMode('emptyState.generic.tipLabel')}
            </strong>{' '}
            {tGraphMode('emptyState.generic.tip')}
          </p>
        </div>
      </div>
    </section>
  );
};
