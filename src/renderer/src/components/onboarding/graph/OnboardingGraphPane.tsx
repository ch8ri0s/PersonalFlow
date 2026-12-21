// SPDX-License-Identifier: EUPL-1.2
/**
 * The onboarding graph pane (Story 93.2): a labelled region beside the steps
 * with the header, legend and caption as DOM text over the graph. With no
 * contacts it shows the dashed placeholder; once a contact exists, the real
 * graph on a sigma canvas. Not interactive and holds nothing focusable.
 *
 * Story 93.8: step 2's helpers are drawn as pills joined to "You" on either
 * picture, and their sentences close the caption.
 *
 * The frame renders it only from 800px wide (480px left pane + 320px pane);
 * below that the text moves to the end of the left column instead.
 */
import React, { Component, Suspense, lazy, type ReactNode } from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { logger } from '../../../utils/logger';
import type { OnboardingGraphState } from './useOnboardingGraph';
import { OnboardingGraphText } from './OnboardingGraphText';
import { OnboardingGraphPlaceholder } from './OnboardingGraphPlaceholder';
import { NO_GRAPH_HELPERS, type GraphHelpers } from './onboardingGraphModel';

// Sigma (WebGL) loads only once a contact exists, so the placeholder path —
// and every test that renders the frame — never pulls it in.
const OnboardingGraphCanvas = lazy(() =>
  import('./OnboardingGraphCanvas').then((module) => ({
    default: module.OnboardingGraphCanvas,
  }))
);

/** A canvas that fails to load or render falls back to the placeholder. */
class CanvasBoundary extends Component<
  { children: ReactNode; helpers: GraphHelpers['nodes'] },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    logger.warn('Onboarding graph: canvas failed; showing the placeholder', {
      error: error.message,
    });
  }

  render(): ReactNode {
    return this.state.failed ? (
      <OnboardingGraphPlaceholder helpers={this.props.helpers} />
    ) : (
      this.props.children
    );
  }
}

export interface OnboardingGraphPaneProps {
  graph: OnboardingGraphState;
  /** Step 2's helpers (Story 93.8). */
  helpers?: GraphHelpers;
}

export const OnboardingGraphPane: React.FC<OnboardingGraphPaneProps> = ({
  graph,
  helpers = NO_GRAPH_HELPERS,
}) => {
  const { t } = useTranslation();
  const { snapshot, drawn, positions, transition, batch } = graph;
  // Contacts gate the fill: organisations alone keep the placeholder.
  const hasContacts = (drawn?.contacts.length ?? 0) > 0;

  return (
    <div
      role="region"
      aria-label={t('onboarding.graph.region')}
      data-testid="onboarding-graph-pane"
      className="relative min-w-[320px] flex-1 overflow-hidden border-l border-setup-pill-border max-[799px]:hidden"
      style={{ background: 'var(--gradient-hero)' }}
    >
      <div className="absolute top-[44px] right-[10px] bottom-[60px] left-[10px]">
        {hasContacts && drawn ? (
          <CanvasBoundary helpers={helpers.nodes}>
            <Suspense fallback={null}>
              <OnboardingGraphCanvas
                drawn={drawn}
                positions={positions}
                transition={transition}
                batch={batch}
                helpers={helpers.nodes}
              />
            </Suspense>
          </CanvasBoundary>
        ) : (
          <OnboardingGraphPlaceholder helpers={helpers.nodes} />
        )}
      </div>
      <OnboardingGraphText
        snapshot={snapshot}
        drawn={drawn}
        variant="overlay"
        helpers={helpers}
      />
    </div>
  );
};
