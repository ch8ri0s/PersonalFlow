// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.1 — sidebar state survives a mode switch; rewritten around
 * `AppShell` in Story 86.3.
 *
 * The Classic shell (`AppShell`, the element of AppRoutes' pathless layout
 * route) and `GraphLayout` (Graph mode, until Story 86.7) both read
 * `selectNavRailState` from the shared navRailSlice, and the top-bar Menu
 * button calls `togglePinned`. This test mounts the same viewMode branch
 * AppRoutes uses and drives the real uiStore through a mode round trip.
 *
 * The heavy children are the shared stubs from `helpers/shellStubs`: the top
 * bar keeps the real test ids (`sidebar-toggle-btn`, `view-mode-classic`,
 * `view-mode-graph`) and calls the props each layout passes, which is the
 * wiring under test; the sidebar stubs expose the `collapsed` prop.
 */
import './helpers/shellStubs';
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import '@testing-library/jest-dom';

import { AppShell } from '../../../../src/renderer/src/layout/AppShell';
import { GraphLayout } from '../../../../src/renderer/src/graph-mode/GraphLayout';
import {
  useUIStore,
  selectNavRailState,
  selectViewMode,
} from '../../../../src/renderer/src/stores/uiStore';

/** The same viewMode branch AppRoutes renders. */
const ModeSwitchHarness: React.FC = () => {
  const viewMode = useUIStore(selectViewMode);
  if (viewMode === 'graph') return <GraphLayout />;
  return (
    <Routes>
      <Route
        element={<AppShell themeMode="light" setThemeMode={() => undefined} />}
      >
        <Route path="/contacts" element={<div data-testid="page-content" />} />
      </Route>
    </Routes>
  );
};

const renderHarness = () =>
  render(
    <MemoryRouter initialEntries={['/contacts']}>
      <ModeSwitchHarness />
    </MemoryRouter>
  );

const clickMenu = () =>
  fireEvent.click(screen.getByTestId('sidebar-toggle-btn'));

describe('Sidebar state across a Classic ↔ Graph mode switch', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({
      viewMode: 'classic',
      lastClassicRoute: '/contacts',
      sidebarMode: 'pinned',
      aiAssistantOpen: false,
      drawerOpen: false,
      showGlobalAddModal: false,
      showGlobalAddCompanyModal: false,
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('a collapse in Classic is seen by the Graph sidebar and survives the round trip', async () => {
    renderHarness();
    await screen.findByTestId('page-content');
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'false'
    );

    clickMenu();
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
    expect(selectNavRailState(useUIStore.getState())).toBe('rail');
    expect(localStorage.getItem('personalflow:sidebarMode')).toBe('rail');

    fireEvent.click(screen.getByTestId('view-mode-graph'));
    expect(screen.queryByTestId('classic-sidebar')).not.toBeInTheDocument();
    expect(screen.getByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );

    fireEvent.click(screen.getByTestId('view-mode-classic'));
    expect(screen.queryByTestId('graph-sidebar')).not.toBeInTheDocument();
    expect(await screen.findByTestId('page-content')).toBeInTheDocument();
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );

    // The Menu button still flips the shared state after the round trip.
    clickMenu();
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'false'
    );
    expect(selectNavRailState(useUIStore.getState())).toBe('pinned');
  });

  it('a toggle in Graph mode is seen by the Classic sidebar', async () => {
    renderHarness();

    fireEvent.click(screen.getByTestId('view-mode-graph'));
    expect(screen.getByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'false'
    );

    clickMenu();
    expect(screen.getByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );

    fireEvent.click(screen.getByTestId('view-mode-classic'));
    expect(await screen.findByTestId('page-content')).toBeInTheDocument();
    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
    expect(localStorage.getItem('personalflow:sidebarMode')).toBe('rail');
  });

  it('renders a rail sidebarMode collapsed in both modes', () => {
    useUIStore.setState({ sidebarMode: 'rail' });
    renderHarness();

    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
    fireEvent.click(screen.getByTestId('view-mode-graph'));
    expect(screen.getByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
  });
});
