// SPDX-License-Identifier: EUPL-1.2
/**
 * The shell as `AppRoutes` renders it, for the shell tests (Stories 86.1,
 * 86.4, 86.6, 86.7): `AppShell` as the pathless layout route around the given
 * Classic routes — in both view modes, since Story 86.7 the shell's content
 * slot shows the graph in Graph mode — plus AppRoutes' router registration
 * for `navigateClassic`.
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

/** `children`: the Classic `<Route>`s rendered inside the shell. */
const ModeSwitchHarness: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  useClassicRouterRegistration();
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
