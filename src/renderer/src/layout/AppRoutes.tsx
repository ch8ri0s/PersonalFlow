// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines-per-function */
/* Route configuration file with necessary length for all app routes */

import React, { Suspense, lazy, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { RouteErrorBoundary } from '../components/ErrorBoundary';
import { LoadingSpinner } from '../components/LoadingSpinner';

// Lazy load pages for better HMR performance
const Dashboard = lazy(() => import('../pages/Dashboard'));
const Contacts = lazy(() => import('../pages/Contacts'));
const ImportContacts = lazy(() => import('../pages/ImportContacts'));
const Companies = lazy(() => import('../pages/Companies'));
const Duplicates = lazy(() => import('../pages/Duplicates'));
const ReCheckQueue = lazy(() => import('../pages/ReCheckQueue'));
const Settings = lazy(() => import('../pages/Settings'));
const NotFound = lazy(() => import('../pages/NotFound'));
const ContactDetail = lazy(() =>
  import('../pages/ContactDetail').then((m) => ({ default: m.ContactDetail }))
);
const CompanyDetail = lazy(() => import('../pages/CompanyDetail'));
const Network = lazy(() => import('../pages/Network'));
const OAuthCallback = lazy(() => import('../pages/OAuthCallback'));
const Suggestions = lazy(() => import('../pages/Suggestions'));
const Tasks = lazy(() => import('../pages/Tasks'));
const Bookmarks = lazy(() => import('../pages/Bookmarks'));
const BookmarkDetail = lazy(() => import('../pages/BookmarkDetail'));

// Onboarding pages (rendered outside the AppShell)
const Welcome = lazy(() =>
  import('../pages/Welcome').then((m) => ({ default: m.Welcome }))
);
const GmailOnboarding = lazy(() =>
  import('../pages/onboarding/GmailOnboarding').then((m) => ({
    default: m.GmailOnboarding,
  }))
);
const ManualOnboarding = lazy(() =>
  import('../pages/onboarding/ManualOnboarding').then((m) => ({
    default: m.ManualOnboarding,
  }))
);
const LinkedInOnboarding = lazy(() =>
  import('../pages/onboarding/LinkedInOnboarding').then((m) => ({
    default: m.LinkedInOnboarding,
  }))
);
const OnboardingComplete = lazy(() =>
  import('../pages/onboarding/OnboardingComplete').then((m) => ({
    default: m.OnboardingComplete,
  }))
);

// Development-only pages
const ErrorBoundaryTest = lazy(() => import('../pages/ErrorBoundaryTest'));

// Shell
import { AppShell } from './AppShell';

// Hooks
import { useTheme } from '../hooks/app/useTheme';
import { useOnboarding } from '../hooks/app/useOnboarding';
import { useClassicRouterRegistration } from './useClassicRouterRegistration';
import { usePageViewTracking } from '../hooks/app/usePageViewTracking';

// Lightweight loading component for faster initial render. Used outside the
// shell only — inside it, the shell's slot boundary shows its own spinner.
const PageLoading = () => (
  <div className="flex items-center justify-center min-h-screen">
    <LoadingSpinner size="md" centered={false} />
  </div>
);

/**
 * DEV-only: returns true when ?dev-welcome is in the URL or was previously
 * set in this tab's sessionStorage. Persists the bypass across sub-route
 * navigation so clicking Gmail/LinkedIn/Manual on the welcome screen works
 * without the param being re-appended. Clears automatically on tab close.
 * Compiles to a constant `false` return in production builds.
 */
function useDevWelcomeBypass(): boolean {
  const location = useLocation();
  const hasParam =
    process.env.NODE_ENV === 'development' &&
    new URLSearchParams(location.search).has('dev-welcome');

  useEffect(() => {
    if (hasParam) {
      globalThis.sessionStorage.setItem('dev-welcome', '1');
    }
  }, [hasParam]);

  return (
    process.env.NODE_ENV === 'development' &&
    (hasParam || globalThis.sessionStorage.getItem('dev-welcome') === '1')
  );
}

export const AppRoutes: React.FC = () => {
  const { themeMode, setThemeMode } = useTheme();
  const { isCompleted, loading: onboardingLoading } = useOnboarding();
  const devBypass = useDevWelcomeBypass();
  // Story 86.6: give `navigateClassic` the router, once, in both view modes.
  useClassicRouterRegistration();
  usePageViewTracking();

  // Both view modes route the same way (Story 86.7): the shell-less routes
  // render outside the shell, so a stored Graph mode never blocks the OAuth
  // callback or onboarding, and every other route renders the shell, whose
  // content slot shows the graph in Graph mode.

  // Show loading spinner while onboarding status is being fetched
  if (onboardingLoading) {
    return <PageLoading />;
  }

  // Onboarding pages send a returning user to the dashboard (unless the
  // DEV-only ?dev-welcome bypass is on). Shell-less routes have no sized
  // ancestor, so their error fallback fills the window (`fill="screen"`).
  const onboardingRoute = (routeName: string, page: React.ReactNode) =>
    isCompleted && !devBypass ? (
      <Navigate to="/dashboard" replace />
    ) : (
      <RouteErrorBoundary routeName={routeName} fill="screen">
        <Suspense fallback={<PageLoading />}>{page}</Suspense>
      </RouteErrorBoundary>
    );

  // Shared element for / and /dashboard once onboarding is complete
  const dashboard = (
    <RouteErrorBoundary routeName="Dashboard">
      <Dashboard />
    </RouteErrorBoundary>
  );

  return (
    <Routes>
      {/* Onboarding gate: new users opening / or /dashboard go to /welcome.
          Evaluated before the shell route, so AppShell never mounts for it. */}
      {!isCompleted && (
        <>
          <Route path="/" element={<Navigate to="/welcome" replace />} />
          <Route
            path="/dashboard"
            element={<Navigate to="/welcome" replace />}
          />
        </>
      )}

      {/* Shell-less routes — no top bar, no sidebar */}
      <Route
        path="/welcome"
        element={onboardingRoute('Welcome', <Welcome />)}
      />
      {/* Gmail onboarding flow (Story 8-2) */}
      <Route
        path="/onboarding/gmail"
        element={onboardingRoute('Gmail Onboarding', <GmailOnboarding />)}
      />
      {/* LinkedIn onboarding flow (Story 8-5) */}
      <Route
        path="/onboarding/linkedin"
        element={onboardingRoute('LinkedIn Onboarding', <LinkedInOnboarding />)}
      />
      <Route
        path="/onboarding/manual"
        element={onboardingRoute('Manual Onboarding', <ManualOnboarding />)}
      />
      {/* Onboarding completion (Story 8-4) */}
      <Route
        path="/onboarding/complete"
        element={onboardingRoute('Onboarding Complete', <OnboardingComplete />)}
      />
      <Route
        path="/oauth/callback"
        element={
          <RouteErrorBoundary routeName="OAuth Callback" fill="screen">
            <Suspense fallback={<PageLoading />}>
              <OAuthCallback />
            </Suspense>
          </RouteErrorBoundary>
        }
      />

      {/* One shell for every Classic page and for Graph mode (Stories 86.3,
          86.7): a pathless layout route, so the chrome mounts once and stays
          mounted across a mode switch. Its slot boundary covers the lazy
          pages' (and the graph canvas's) loading state. */}
      <Route
        element={<AppShell themeMode={themeMode} setThemeMode={setThemeMode} />}
      >
        {isCompleted && (
          <>
            <Route path="/" element={dashboard} />
            <Route path="/dashboard" element={dashboard} />
          </>
        )}
        <Route
          path="/contacts"
          element={
            <RouteErrorBoundary routeName="Contacts">
              <Contacts />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/contacts/:id"
          element={
            <RouteErrorBoundary routeName="Contact Detail">
              <ContactDetail />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/import-contacts"
          element={
            <RouteErrorBoundary routeName="Import Contacts">
              <ImportContacts />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/companies"
          element={
            <RouteErrorBoundary routeName="Companies">
              <Companies />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/companies/:id"
          element={
            <RouteErrorBoundary routeName="Company Detail">
              <CompanyDetail />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/organizations"
          element={<Navigate to="/companies" replace />}
        />
        <Route path="/reports" element={<Navigate to="/network" replace />} />
        <Route
          path="/network"
          element={
            <RouteErrorBoundary routeName="Network">
              <Network />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/tasks"
          element={
            <RouteErrorBoundary routeName="Tasks">
              <Tasks />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/duplicates"
          element={
            <RouteErrorBoundary routeName="Duplicates">
              <Duplicates />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/recheck-queue"
          element={
            <RouteErrorBoundary routeName="Re-check Queue">
              <ReCheckQueue />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/suggestions"
          element={
            <RouteErrorBoundary routeName="Suggestions">
              <Suggestions />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/bookmarks"
          element={
            <RouteErrorBoundary routeName="Bookmarks">
              <Bookmarks />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/bookmarks/:id"
          element={
            <RouteErrorBoundary routeName="Bookmark Detail">
              <BookmarkDetail />
            </RouteErrorBoundary>
          }
        />
        {/* Redirect old batch-review route to duplicates page */}
        <Route
          path="/batch-review/:batchId"
          element={<Navigate to="/duplicates" replace />}
        />
        {/* Redirect old merge-history route to new duplicates tab */}
        <Route
          path="/merge-history"
          element={<Navigate to="/duplicates?tab=history" replace />}
        />
        <Route
          path="/settings"
          element={
            <RouteErrorBoundary routeName="Settings">
              <Settings themeMode={themeMode} setThemeMode={setThemeMode} />
            </RouteErrorBoundary>
          }
        />
        {/* Development-only routes */}
        {process.env.NODE_ENV === 'development' && (
          <Route
            path="/dev/error-boundary-test"
            element={
              <RouteErrorBoundary routeName="Error Boundary Test">
                <ErrorBoundaryTest />
              </RouteErrorBoundary>
            }
          />
        )}
        <Route
          path="*"
          element={
            <RouteErrorBoundary routeName="404">
              <NotFound />
            </RouteErrorBoundary>
          }
        />
      </Route>
    </Routes>
  );
};
