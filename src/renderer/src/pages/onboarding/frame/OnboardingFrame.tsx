// SPDX-License-Identifier: EUPL-1.2
/**
 * The onboarding frame (Story 93.1): a pathless layout route outside the
 * shell. It holds the step's `onboarding-pane` (rendered by each step through
 * `OnboardingPane`) beside the live graph pane (Story 93.2), and the one polite live
 * region, mounted for the frame's whole life so it survives step changes.
 *
 * The error boundary and Suspense sit inside the frame, around the outlet: a
 * lazy step suspending must not unmount the frame or its live region.
 */
import React, { Suspense, useCallback, useMemo, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { RouteErrorBoundary } from '../../../components/ErrorBoundary';
import { LoadingSpinner } from '../../../components/LoadingSpinner';
import { OnboardingGraphPane } from '../../../components/onboarding/graph/OnboardingGraphPane';
import { OnboardingGraphText } from '../../../components/onboarding/graph/OnboardingGraphText';
import { useOnboardingGraph } from '../../../components/onboarding/graph/useOnboardingGraph';
import {
  GRAPH_PANE_QUERY,
  useMediaQuery,
} from '../../../components/onboarding/graph/useMediaQuery';
import { useOnboardingGraphHelpers } from '../step2/useOnboardingGraphHelpers';
import {
  OnboardingFrameContext,
  type OnboardingFrameContextValue,
} from './onboardingFrameContext';

export const OnboardingFrame: React.FC = () => {
  const [message, setMessage] = useState('');

  // One message per outcome. Repeating the same words still changes the
  // region's text (a trailing nbsp), so screen readers announce it again.
  const announce = useCallback((next: string) => {
    setMessage((previous) => (previous === next ? `${next}\u00a0` : next));
  }, []);

  // The frame's one graph read (Story 93.2). From 800px the pane draws it;
  // below, the pane is not drawn and its text closes the left column.
  const graph = useOnboardingGraph();
  const paneDrawn = useMediaQuery(GRAPH_PANE_QUERY);
  const { snapshot, drawn } = graph;
  // Story 93.8: what step 2 set up, drawn joined to "You" and told in the
  // caption. Read once here for both the pane and the inline text.
  const helpers = useOnboardingGraphHelpers();
  const graphText = useMemo(
    () =>
      paneDrawn ? undefined : (
        <OnboardingGraphText
          snapshot={snapshot}
          drawn={drawn}
          variant="inline"
          helpers={helpers}
        />
      ),
    [paneDrawn, snapshot, drawn, helpers]
  );

  const context = useMemo<OnboardingFrameContextValue>(
    () => ({ announce, graphText }),
    [announce, graphText]
  );

  return (
    <OnboardingFrameContext.Provider value={context}>
      <div
        data-testid="onboarding-frame"
        className="flex h-screen w-screen overflow-hidden bg-setup-content-bg"
      >
        <RouteErrorBoundary routeName="Onboarding" fill="screen">
          <Suspense
            fallback={
              <div className="flex w-[min(480px,100vw)] shrink-0 items-center justify-center">
                <LoadingSpinner size="md" centered={false} />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </RouteErrorBoundary>
        {paneDrawn ? (
          <OnboardingGraphPane graph={graph} helpers={helpers} />
        ) : null}
      </div>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
        data-testid="onboarding-live-region"
      >
        {message}
      </div>
    </OnboardingFrameContext.Provider>
  );
};

export default OnboardingFrame;
