// SPDX-License-Identifier: EUPL-1.2
/**
 * Onboarding routes (Story 93.1), kept out of `AppRoutes` so the route file
 * does not grow. `onboardingRoutes()` is a plain function returning `<Route>`
 * elements: `<Routes>` accepts only `<Route>` (or fragment) children, never a
 * component wrapping them.
 *
 * - While onboarding is not completed, `/` and `/dashboard` redirect to the
 *   resume step's route (a guide records nothing, so a relaunch with a guide
 *   open resumes at the guide's opener step).
 * - The frame is a pathless layout route around the three steps and the two
 *   guides (local AI, assistant: Story 93.7); once completed it redirects to
 *   the dashboard (unless the DEV-only `?dev-welcome` bypass is on).
 * - The legacy `/onboarding/{gmail,linkedin}` pages stay outside the frame.
 *   A legacy page whose source is hidden (AD-31, Story 93.3) stays
 *   registered (an unregistered path would fall through to `*` inside the
 *   shell) but redirects to step 1; its code stays, unreachable.
 * - `/onboarding/manual` (the old create-a-contact page) is gone: its form is
 *   step 1's `contact-form` (Story 93.6). The path stays registered and
 *   redirects to step 1 (or the dashboard once onboarding is completed).
 */
import React, { Suspense, lazy } from 'react';
import { Route, Navigate } from 'react-router-dom';
import { isHiddenSource } from '../../../shared/hiddenSources';
import { RouteErrorBoundary } from '../components/ErrorBoundary';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { OnboardingFrame } from '../pages/onboarding/frame/OnboardingFrame';
import {
  ONBOARDING_GUIDE_ROUTES,
  ONBOARDING_STEP_ROUTES,
  routeForStep,
} from '../pages/onboarding/frame/onboardingSteps';

const Welcome = lazy(() =>
  import('../pages/Welcome').then((m) => ({ default: m.Welcome }))
);
const AskYourContacts = lazy(() =>
  import('../pages/onboarding/AskYourContacts').then((m) => ({
    default: m.AskYourContacts,
  }))
);
const OnboardingComplete = lazy(() =>
  import('../pages/onboarding/OnboardingComplete').then((m) => ({
    default: m.OnboardingComplete,
  }))
);
const OnboardingLocalAiGuide = lazy(() =>
  import('../pages/onboarding/OnboardingLocalAiGuide').then((m) => ({
    default: m.OnboardingLocalAiGuide,
  }))
);
const OnboardingAssistantGuide = lazy(() =>
  import('../pages/onboarding/OnboardingAssistantGuide').then((m) => ({
    default: m.OnboardingAssistantGuide,
  }))
);
const GmailOnboarding = lazy(() =>
  import('../pages/onboarding/GmailOnboarding').then((m) => ({
    default: m.GmailOnboarding,
  }))
);
const LinkedInOnboarding = lazy(() =>
  import('../pages/onboarding/LinkedInOnboarding').then((m) => ({
    default: m.LinkedInOnboarding,
  }))
);

/** Full-window loading state for routes outside the shell. */
export const PageLoading: React.FC = () => (
  <div className="flex items-center justify-center min-h-screen">
    <LoadingSpinner size="md" centered={false} />
  </div>
);

/**
 * The legacy pages outside the frame. `source` is the plugin a page depends on
 * (checked against AD-31's hidden list).
 */
const LEGACY_PAGES: ReadonlyArray<{
  path: string;
  routeName: string;
  source: string;
  page: React.ReactNode;
}> = [
  {
    path: '/onboarding/gmail',
    routeName: 'Gmail Onboarding',
    source: 'gmail',
    page: <GmailOnboarding />,
  },
  {
    path: '/onboarding/linkedin',
    routeName: 'LinkedIn Onboarding',
    source: 'linkedin',
    page: <LinkedInOnboarding />,
  },
];

export interface OnboardingRoutesOptions {
  isCompleted: boolean;
  /** DEV-only `?dev-welcome`: onboarding routes stay reachable once completed. */
  devBypass: boolean;
  /** The step to resume at (1–3), from the onboarding status. */
  resumeStep: number;
}

export function onboardingRoutes({
  isCompleted,
  devBypass,
  resumeStep,
}: OnboardingRoutesOptions): React.ReactNode {
  const closed = isCompleted && !devBypass;
  const resumeRoute = routeForStep(resumeStep);

  // A legacy page outside the frame. Shell-less routes have no sized
  // ancestor, so their error fallback fills the window (`fill="screen"`).
  const legacyPage = (routeName: string, page: React.ReactNode) =>
    closed ? (
      <Navigate to="/dashboard" replace />
    ) : (
      <RouteErrorBoundary routeName={routeName} fill="screen">
        <Suspense fallback={<PageLoading />}>{page}</Suspense>
      </RouteErrorBoundary>
    );

  return (
    <>
      {/* Onboarding gate: evaluated before the shell route, so AppShell
          never mounts for it. */}
      {!isCompleted && (
        <>
          <Route path="/" element={<Navigate to={resumeRoute} replace />} />
          <Route
            path="/dashboard"
            element={<Navigate to={resumeRoute} replace />}
          />
        </>
      )}

      <Route
        element={
          closed ? <Navigate to="/dashboard" replace /> : <OnboardingFrame />
        }
      >
        <Route path={ONBOARDING_STEP_ROUTES[1]} element={<Welcome />} />
        <Route path={ONBOARDING_STEP_ROUTES[2]} element={<AskYourContacts />} />
        <Route
          path={ONBOARDING_STEP_ROUTES[3]}
          element={<OnboardingComplete />}
        />
        <Route
          path={ONBOARDING_GUIDE_ROUTES.localAi}
          element={<OnboardingLocalAiGuide />}
        />
        <Route
          path={ONBOARDING_GUIDE_ROUTES.assistant}
          element={<OnboardingAssistantGuide />}
        />
      </Route>

      {/* The old create-a-contact page: now step 1's form (Story 93.6). */}
      <Route
        path="/onboarding/manual"
        element={
          <Navigate
            to={closed ? '/dashboard' : ONBOARDING_STEP_ROUTES[1]}
            replace
          />
        }
      />

      {/* Legacy pages (Stories 8-2, 8-5): outside the frame. */}
      {LEGACY_PAGES.map(({ path, routeName, source, page }) => (
        <Route
          key={path}
          path={path}
          element={
            isHiddenSource(source) ? (
              <Navigate
                to={closed ? '/dashboard' : ONBOARDING_STEP_ROUTES[1]}
                replace
              />
            ) : (
              legacyPage(routeName, page)
            )
          }
        />
      ))}
    </>
  );
}
