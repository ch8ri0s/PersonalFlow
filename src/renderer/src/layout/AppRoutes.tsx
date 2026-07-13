// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines-per-function */
/* Route configuration file with necessary length for all app routes */

import React, { Suspense, lazy, useEffect, useMemo } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { RouteErrorBoundary } from '../components/ErrorBoundary';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useUIStore, selectViewMode } from '../stores/uiStore';

// Lazy load graph mode
const GraphLayout = lazy(() => import('../graph-mode/GraphLayout'));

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
const Bookmarks = lazy(() => import('../pages/Bookmarks'));
const BookmarkDetail = lazy(() => import('../pages/BookmarkDetail'));

// Onboarding pages (rendered outside AppLayout)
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

// Layout
import { AppLayout } from './AppLayout';

// Hooks
import { useTheme } from '../hooks/app/useTheme';
import { useOnboarding } from '../hooks/app/useOnboarding';

// Lightweight loading component for faster initial render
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
  const viewMode = useUIStore(selectViewMode);
  const { isCompleted, loading: onboardingLoading } = useOnboarding();
  const devBypass = useDevWelcomeBypass();

  // Shared element for / and /dashboard — avoids duplication
  const dashboardOrWelcome = useMemo(
    () =>
      isCompleted ? (
        <AppLayout>
          <RouteErrorBoundary routeName="Dashboard">
            <Suspense fallback={<PageLoading />}>
              <Dashboard />
            </Suspense>
          </RouteErrorBoundary>
        </AppLayout>
      ) : (
        <Navigate to="/welcome" replace />
      ),
    [isCompleted]
  );

  // Graph mode completely bypasses React Router page routing
  if (viewMode === 'graph') {
    return (
      <Suspense fallback={<PageLoading />}>
        <GraphLayout />
      </Suspense>
    );
  }

  // Show loading spinner while onboarding status is being fetched
  if (onboardingLoading) {
    return <PageLoading />;
  }

  return (
    <Routes>
      {/* Onboarding gate: redirect / and /dashboard to /welcome for new users */}
      <Route path="/" element={dashboardOrWelcome} />
      <Route path="/dashboard" element={dashboardOrWelcome} />
      {/* Welcome route — rendered outside AppLayout, no sidebar */}
      <Route
        path="/welcome"
        element={
          isCompleted && !devBypass ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <RouteErrorBoundary routeName="Welcome">
              <Suspense fallback={<PageLoading />}>
                <Welcome />
              </Suspense>
            </RouteErrorBoundary>
          )
        }
      />
      {/* Gmail onboarding flow — rendered outside AppLayout (Story 8-2) */}
      <Route
        path="/onboarding/gmail"
        element={
          isCompleted && !devBypass ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <RouteErrorBoundary routeName="Gmail Onboarding">
              <Suspense fallback={<PageLoading />}>
                <GmailOnboarding />
              </Suspense>
            </RouteErrorBoundary>
          )
        }
      />
      {/* LinkedIn onboarding flow — rendered outside AppLayout (Story 8-5) */}
      <Route
        path="/onboarding/linkedin"
        element={
          isCompleted && !devBypass ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <RouteErrorBoundary routeName="LinkedIn Onboarding">
              <Suspense fallback={<PageLoading />}>
                <LinkedInOnboarding />
              </Suspense>
            </RouteErrorBoundary>
          )
        }
      />
      <Route
        path="/onboarding/manual"
        element={
          isCompleted && !devBypass ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <RouteErrorBoundary routeName="Manual Onboarding">
              <Suspense fallback={<PageLoading />}>
                <ManualOnboarding />
              </Suspense>
            </RouteErrorBoundary>
          )
        }
      />
      {/* Onboarding completion — rendered outside AppLayout (Story 8-4) */}
      <Route
        path="/onboarding/complete"
        element={
          isCompleted && !devBypass ? (
            <Navigate to="/dashboard" replace />
          ) : (
            <RouteErrorBoundary routeName="Onboarding Complete">
              <Suspense fallback={<PageLoading />}>
                <OnboardingComplete />
              </Suspense>
            </RouteErrorBoundary>
          )
        }
      />
      <Route
        path="/contacts"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Contacts">
              <Suspense fallback={<PageLoading />}>
                <Contacts />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/contacts/:id"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Contact Detail">
              <Suspense fallback={<PageLoading />}>
                <ContactDetail />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/import-contacts"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Import Contacts">
              <Suspense fallback={<PageLoading />}>
                <ImportContacts />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/companies"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Companies">
              <Suspense fallback={<PageLoading />}>
                <Companies />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/companies/:id"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Company Detail">
              <Suspense fallback={<PageLoading />}>
                <CompanyDetail />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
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
          <AppLayout>
            <RouteErrorBoundary routeName="Network">
              <Suspense fallback={<PageLoading />}>
                <Network />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/duplicates"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Duplicates">
              <Suspense fallback={<PageLoading />}>
                <Duplicates />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/recheck-queue"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Re-check Queue">
              <Suspense fallback={<PageLoading />}>
                <ReCheckQueue />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/suggestions"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Suggestions">
              <Suspense fallback={<PageLoading />}>
                <Suggestions />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/bookmarks"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Bookmarks">
              <Suspense fallback={<PageLoading />}>
                <Bookmarks />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/bookmarks/:id"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="Bookmark Detail">
              <Suspense fallback={<PageLoading />}>
                <BookmarkDetail />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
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
          <AppLayout>
            <RouteErrorBoundary routeName="Settings">
              <Suspense fallback={<PageLoading />}>
                <Settings themeMode={themeMode} setThemeMode={setThemeMode} />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
      <Route
        path="/oauth/callback"
        element={
          <RouteErrorBoundary routeName="OAuth Callback">
            <Suspense fallback={<PageLoading />}>
              <OAuthCallback />
            </Suspense>
          </RouteErrorBoundary>
        }
      />
      {/* Development-only routes */}
      {process.env.NODE_ENV === 'development' && (
        <Route
          path="/dev/error-boundary-test"
          element={
            <AppLayout>
              <RouteErrorBoundary routeName="Error Boundary Test">
                <Suspense fallback={<PageLoading />}>
                  <ErrorBoundaryTest />
                </Suspense>
              </RouteErrorBoundary>
            </AppLayout>
          }
        />
      )}
      <Route
        path="*"
        element={
          <AppLayout>
            <RouteErrorBoundary routeName="404">
              <Suspense fallback={<PageLoading />}>
                <NotFound />
              </Suspense>
            </RouteErrorBoundary>
          </AppLayout>
        }
      />
    </Routes>
  );
};
