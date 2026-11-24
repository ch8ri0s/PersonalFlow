// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphModeEmptyState — what the graph host renders instead of the canvas when
 * the declutter policy left nothing to draw (Story 61.5).
 *
 * Three shells:
 * - `'error'`: the first seed load failed (DW-79) — a translated message and a
 *   Retry that re-runs the load. The raw error text is never shown.
 * - `'mode'`: the mode has no surviving hubs, but the database is not empty —
 *   a mode-specific card with a working remedy CTA.
 * - `'generic'`: no contacts and no hubs at all — the pre-existing
 *   `GraphEmptyState` card, i18n'd by this story.
 *
 * The decision itself lives in `graphDeclutterPolicy` (a pure module) so the
 * hook layer never has to import a component; it is re-exported here for
 * callers that think of it as belonging to this surface.
 */

import React from 'react';
import { AlertTriangle, Building2, Tags } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { EmptyState } from '../ui/EmptyState';
import { Button } from '../../ui/shadcn/button';
import { GraphEmptyState } from './GraphEmptyState';
import { useGraphShellNavigation } from './useGraphShellNavigation';
import type { GraphNodeMode } from '../../hooks/domain/useExpandCollapseGraph.positionCache';
import type { GraphEmptyDecision } from '../../hooks/domain/graphDeclutterPolicy';

export { decideGraphEmptyState } from '../../hooks/domain/graphDeclutterPolicy';

/** Per-mode card content. Routes confirmed in `AppRoutes.tsx` — there is no
 * `/tags` route, so Tag mode's remedy is the contacts list. */
const MODE_EMPTY_STATES: Record<
  GraphNodeMode,
  { icon: LucideIcon; route: string }
> = {
  workRelationships: { icon: Building2, route: '/onboarding/linkedin' },
  tagLinked: { icon: Tags, route: '/contacts' },
};

export interface GraphModeEmptyStateProps {
  /** Which card to show. `'canvas'` never reaches here — the host renders the
   * canvas instead — but it is accepted so the decision type flows unchanged. */
  decision: GraphEmptyDecision;
  /** The mode the decision was COMPUTED for, not necessarily the live mode. */
  mode: GraphNodeMode;
  /** Re-runs the failed seed load — the `'error'` shell's Retry (DW-79). */
  onRetry?: () => void;
  /** A retry is in flight: Retry is disabled so it cannot be stacked. */
  retrying?: boolean;
  /** DW-322 — leaves a focused (ego) view whose load keeps failing, e.g. the
   * centred entity was deleted. Shown on the `'error'` shell when given. */
  onExitFocus?: () => void;
}

export const GraphModeEmptyState: React.FC<GraphModeEmptyStateProps> = ({
  decision,
  mode,
  onRetry,
  retrying = false,
  onExitFocus,
}) => {
  const { tGraphMode } = useTranslation();
  const goToClassicRoute = useGraphShellNavigation();

  if (decision === 'generic') {
    return <GraphEmptyState />;
  }

  if (decision === 'error') {
    // Not `EmptyState`: its container is a polite `status`, and a failed load
    // is announced as an alert — on the text only, so the Retry button is not
    // re-read with it.
    return (
      <div
        className="flex h-full w-full flex-col items-center justify-center py-16 text-center"
        data-testid="graph-mode-empty-state"
      >
        <div data-testid="graph-mode-empty-state-error">
          <AlertTriangle
            className="mx-auto mb-4 h-16 w-16 text-muted-foreground/40"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <div role="alert">
            <h3 className="mb-2 text-xl font-semibold text-foreground">
              {tGraphMode('emptyState.error.title')}
            </h3>
            <p className="mb-4 max-w-sm text-base text-muted-foreground">
              {tGraphMode('emptyState.error.description')}
            </p>
          </div>
          {onRetry && (
            <Button
              onClick={onRetry}
              disabled={retrying}
              className="mt-2"
              data-testid="graph-mode-empty-state-error-retry"
            >
              {tGraphMode('emptyState.error.cta')}
            </Button>
          )}
          {onExitFocus && (
            <Button
              variant="outline"
              onClick={onExitFocus}
              className="mt-2 ml-2"
              data-testid="graph-mode-empty-state-error-exit-focus"
            >
              {tGraphMode('emptyState.error.exitFocus')}
            </Button>
          )}
        </div>
      </div>
    );
  }

  const { icon, route } = MODE_EMPTY_STATES[mode];

  return (
    <div
      className="flex h-full w-full items-center justify-center"
      data-testid="graph-mode-empty-state"
    >
      <EmptyState
        icon={icon}
        size="lg"
        title={tGraphMode(`emptyState.${mode}.title`)}
        description={tGraphMode(`emptyState.${mode}.description`)}
        action={{
          label: tGraphMode(`emptyState.${mode}.cta`),
          onClick: () => goToClassicRoute(route),
        }}
        data-testid={`graph-mode-empty-state-${mode}`}
      />
    </div>
  );
};
