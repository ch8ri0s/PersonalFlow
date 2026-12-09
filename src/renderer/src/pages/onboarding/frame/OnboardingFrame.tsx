// SPDX-License-Identifier: EUPL-1.2
/**
 * The onboarding frame (Story 93.1): a pathless layout route outside the
 * shell. It holds the step's `onboarding-pane` (rendered by each step through
 * `OnboardingPane`) beside the graph-pane slot, and the one polite live
 * region, mounted for the frame's whole life so it survives step changes.
 *
 * The error boundary and Suspense sit inside the frame, around the outlet: a
 * lazy step suspending must not unmount the frame or its live region.
 */
import React, { Suspense, useCallback, useMemo, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { RouteErrorBoundary } from '../../../components/ErrorBoundary';
import { LoadingSpinner } from '../../../components/LoadingSpinner';
import {
  OnboardingFrameContext,
  type OnboardingFrameContextValue,
} from './onboardingFrameContext';

/**
 * The graph-pane slot. Story 93.2 draws the live graph here. Not interactive
 * and out of the tab order; not drawn when it would be under 320px wide
 * (viewport under 480 + 320px, e.g. at 200% zoom).
 */
const GraphPaneSlot: React.FC = () => (
  <div
    data-testid="onboarding-graph-slot"
    data-story="93.2"
    aria-hidden="true"
    className="min-w-[320px] flex-1 border-l border-setup-pill-border max-[799px]:hidden"
    style={{ background: 'var(--gradient-hero)' }}
  />
);

export const OnboardingFrame: React.FC = () => {
  const [message, setMessage] = useState('');

  // One message per outcome. Repeating the same words still changes the
  // region's text (a trailing nbsp), so screen readers announce it again.
  const announce = useCallback((next: string) => {
    setMessage((previous) => (previous === next ? `${next}\u00a0` : next));
  }, []);

  const context = useMemo<OnboardingFrameContextValue>(
    () => ({ announce }),
    [announce]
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
        <GraphPaneSlot />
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
