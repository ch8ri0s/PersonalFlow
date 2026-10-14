// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.1 — sidebar state survives a mode switch; rewritten around
 * `AppShell` in Stories 86.3 and 86.7.
 *
 * `AppShell` (the element of AppRoutes' pathless layout route) renders in
 * both view modes; its rail comes from `railRegistry` — the Classic sidebar,
 * or the lazy Graph rail — and both read `selectNavRailState` from the shared
 * navRailSlice, while the top-bar Menu button calls `togglePinned`. This test
 * mounts the shell the way AppRoutes does and drives the real uiStore through
 * a mode round trip.
 *
 * The harness is the shared `helpers/modeSwitchHarness`, and the heavy
 * children are the shared stubs from `helpers/shellStubs`: the top bar keeps
 * the real test ids (`sidebar-toggle-btn`, `view-mode-classic`,
 * `view-mode-graph`) and calls the props each layout passes, which is the
 * wiring under test; the sidebar stubs expose the `collapsed` prop.
 */
import { renderModeSwitchHarness } from './helpers/modeSwitchHarness';
import React from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { Route } from 'react-router-dom';
import '@testing-library/jest-dom';

import {
  useUIStore,
  selectNavRailState,
} from '../../../../src/renderer/src/stores/uiStore';

const renderHarness = () =>
  renderModeSwitchHarness(
    '/contacts',
    <Route path="/contacts" element={<div data-testid="page-content" />} />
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
    // While the lazy Graph rail loads, React keeps the outgoing rail hidden;
    // it unmounts once the Graph rail commits.
    expect(await screen.findByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
    expect(screen.queryByTestId('classic-sidebar')).not.toBeInTheDocument();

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
    expect(await screen.findByTestId('graph-sidebar')).toHaveAttribute(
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

  it('renders a rail sidebarMode collapsed in both modes', async () => {
    useUIStore.setState({ sidebarMode: 'rail' });
    renderHarness();

    expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
    fireEvent.click(screen.getByTestId('view-mode-graph'));
    expect(await screen.findByTestId('graph-sidebar')).toHaveAttribute(
      'data-collapsed',
      'true'
    );
  });
});
