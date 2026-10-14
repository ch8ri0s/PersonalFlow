// SPDX-License-Identifier: EUPL-1.2
/**
 * The viewMode branch `AppRoutes` renders, for the shell tests (Stories
 * 86.1, 86.4, 86.6): `GraphLayout` in Graph mode (until Story 86.7),
 * otherwise `AppShell` as the pathless layout route around the given
 * Classic routes — plus AppRoutes' router registration for
 * `navigateClassic`, which runs in both modes.
 *
 * Importing this module registers the `shellStubs` mocks first, so import it
 * BEFORE the modules under test.
 */
import './shellStubs';
import React from 'react';
import { render } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import { AppShell } from '../../../../../src/renderer/src/layout/AppShell';
import { useClassicRouterRegistration } from '../../../../../src/renderer/src/layout/useClassicRouterRegistration';
import { GraphLayout } from '../../../../../src/renderer/src/graph-mode/GraphLayout';
import {
  useUIStore,
  selectViewMode,
} from '../../../../../src/renderer/src/stores/uiStore';

/** `children`: the Classic `<Route>`s rendered inside the shell. */
const ModeSwitchHarness: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const viewMode = useUIStore(selectViewMode);
  useClassicRouterRegistration();
  if (viewMode === 'graph') return <GraphLayout />;
  return (
    <Routes>
      <Route
        element={<AppShell themeMode="light" setThemeMode={() => undefined} />}
      >
        {children}
      </Route>
    </Routes>
  );
};

/** Renders the harness at `initialPath` with `classicRoutes` in the shell. */
const renderModeSwitchHarness = (
  initialPath: string,
  classicRoutes: React.ReactNode
) =>
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <ModeSwitchHarness>{classicRoutes}</ModeSwitchHarness>
    </MemoryRouter>
  );

export { ModeSwitchHarness, renderModeSwitchHarness };
