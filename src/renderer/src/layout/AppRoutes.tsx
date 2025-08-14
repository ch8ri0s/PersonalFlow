import React, { useState } from 'react';
import { Routes, Route, Navigate } from 'react-router';

// Pages
import Dashboard from '../pages/Dashboard';
import Contacts from '../pages/Contacts';
import Companies from '../pages/Companies';
import Settings from '../pages/Settings';
import { NotFound } from '../pages/NotFound';
import ContactDetail from '../pages/ContactDetail';
import Network from '../pages/Network';

// Layout
import { AppLayout } from './AppLayout';

// Hooks
import { useTheme } from '../hooks/app/useTheme';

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
            <Dashboard />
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
            <Dashboard />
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
            <Contacts />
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
            <ContactDetail setSelectedData={setSelectedData} />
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
            <Companies />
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
            <Network />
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
            <Settings themeMode={themeMode} setThemeMode={setThemeMode} />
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
            <NotFound />
          </AppLayout>
        }
      />
    </Routes>
  );
};
