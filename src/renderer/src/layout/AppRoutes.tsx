import React, { useState, Suspense, lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router';

// Lazy load pages for better HMR performance
const Dashboard = lazy(() => import('../pages/Dashboard'));
const Contacts = lazy(() => import('../pages/Contacts'));
const Companies = lazy(() => import('../pages/Companies'));
const Settings = lazy(() => import('../pages/Settings'));
const NotFound = lazy(() => import('../pages/NotFound'));
const ContactDetail = lazy(() => import('../pages/ContactDetail'));
const Network = lazy(() => import('../pages/Network'));

// Layout
import { AppLayout } from './AppLayout';

// Hooks
import { useTheme } from '../hooks/app/useTheme';

// Lightweight loading component for faster initial render
const PageLoading = () => (
  <div className="flex items-center justify-center min-h-screen">
    <div className="animate-spin rounded-full h-6 w-6 border-2 border-blue-600 border-t-transparent"></div>
  </div>
);

export const AppRoutes: React.FC = () => {
  const [selectedData, setSelectedData] = useState<any>(null);
  const { themeMode, setThemeMode } = useTheme();

  return (
    <Routes>
      <Route
        path="/"
        element={
          <AppLayout
            selectedData={selectedData}
            setSelectedData={setSelectedData}
          >
            <Suspense fallback={<PageLoading />}>
              <Dashboard />
            </Suspense>
          </AppLayout>
        }
      />
      <Route
        path="/dashboard"
        element={
          <AppLayout
            selectedData={selectedData}
            setSelectedData={setSelectedData}
          >
            <Suspense fallback={<PageLoading />}>
              <Dashboard />
            </Suspense>
          </AppLayout>
        }
      />
      <Route
        path="/contacts"
        element={
          <AppLayout
            selectedData={selectedData}
            setSelectedData={setSelectedData}
          >
            <Suspense fallback={<PageLoading />}>
              <Contacts />
            </Suspense>
          </AppLayout>
        }
      />
      <Route
        path="/contacts/:id"
        element={
          <AppLayout
            selectedData={selectedData}
            setSelectedData={setSelectedData}
          >
            <Suspense fallback={<PageLoading />}>
              <ContactDetail setSelectedData={setSelectedData} />
            </Suspense>
          </AppLayout>
        }
      />
      <Route
        path="/companies"
        element={
          <AppLayout
            selectedData={selectedData}
            setSelectedData={setSelectedData}
          >
            <Suspense fallback={<PageLoading />}>
              <Companies />
            </Suspense>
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
          <AppLayout
            selectedData={selectedData}
            setSelectedData={setSelectedData}
          >
            <Suspense fallback={<PageLoading />}>
              <Network />
            </Suspense>
          </AppLayout>
        }
      />
      <Route
        path="/settings"
        element={
          <AppLayout
            selectedData={selectedData}
            setSelectedData={setSelectedData}
          >
            <Suspense fallback={<PageLoading />}>
              <Settings themeMode={themeMode} setThemeMode={setThemeMode} />
            </Suspense>
          </AppLayout>
        }
      />
      <Route
        path="*"
        element={
          <AppLayout
            selectedData={selectedData}
            setSelectedData={setSelectedData}
          >
            <Suspense fallback={<PageLoading />}>
              <NotFound />
            </Suspense>
          </AppLayout>
        }
      />
    </Routes>
  );
};
