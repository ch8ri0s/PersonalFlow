// SPDX-License-Identifier: EUPL-1.2
/**
 * GraphModeEmptyState — what the graph host renders instead of the canvas when
 * the declutter policy left nothing to draw (Story 61.5).
 *
 * Two shells:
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
import { Building2, Tags } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from '../../hooks';
import { EmptyState } from '../ui/EmptyState';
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
}

export const GraphModeEmptyState: React.FC<GraphModeEmptyStateProps> = ({
  decision,
  mode,
}) => {
  const { tGraphMode } = useTranslation();
  const goToClassicRoute = useGraphShellNavigation();

  if (decision === 'generic') {
    return <GraphEmptyState />;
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
