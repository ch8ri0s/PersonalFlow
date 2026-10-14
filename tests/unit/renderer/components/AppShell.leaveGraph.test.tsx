// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Stories 86.6, 86.7 — the Graph-mode view-mode toggle leaves Graph mode
 * through the one store action, `navigateClassic()`. Moved from the deleted
 * `GraphLayout` to the shell's top bar (`ShellTopBar`), which handles both
 * directions.
 *
 * Mounts `AppShell` the way `AppRoutes` does, with AppRoutes' router
 * registration (the shared `helpers/modeSwitchHarness`), and drives the real
 * uiStore. The top bar is the shared `helpers/shellStubs` stub, whose
 * `view-mode-classic` button calls the shell's `onViewModeChange('classic')`.
 *
 * The toggle calls `navigateClassic()` with no path — never
 * `switchToClassic` — so it lands on the route the URL already holds (the
 * registered router's `navigate` is never called) with that table's page
 * index reset, sort and size kept.
 */
import { renderModeSwitchHarness } from './helpers/modeSwitchHarness';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import type {
  ClassicRouter,
  TablePaginationState,
} from '../../../../src/renderer/src/stores/uiStore';
import { initialGraphMode } from '../../../../src/renderer/src/stores/ui/graphSlice';
import { resetShellState, spyOnNavigateClassic } from './helpers/shellStore';

const CONTACTS_PAGE: TablePaginationState = {
  pageIndex: 5,
  pageSize: 50,
  sort: { field: 'last_name', direction: 'asc' },
};
const COMPANIES_PAGE: TablePaginationState = {
  pageIndex: 3,
  pageSize: 100,
  sort: { field: 'name', direction: 'desc' },
};

/** The page, with the router pathname it rendered at. */
const PageProbe: React.FC = () => {
  const { pathname } = useLocation();
  return <div data-testid="page-content" data-pathname={pathname} />;
};

const renderShellAt = (path: string) =>
  renderModeSwitchHarness(
    path,
    <>
      <Route path="/contacts" element={<PageProbe />} />
      <Route path="/companies/:id" element={<PageProbe />} />
    </>
  );

const state = () => useUIStore.getState();
const realSwitchToClassic = useUIStore.getState().switchToClassic;
const realRegister = useUIStore.getState().registerClassicRouter;
const realSwitchToGraph = useUIStore.getState().switchToGraph;
const switchToClassicSpy = vi.fn(realSwitchToClassic);
const registerSpy = vi.fn(realRegister);
const switchToGraphSpy = vi.fn(realSwitchToGraph);

/** The one router the harness registered. */
const registeredRouter = (): ClassicRouter => {
  expect(registerSpy).toHaveBeenCalledTimes(1);
  return registerSpy.mock.calls[0]![0];
};

/** Spies on the `navigate` of the one router the harness registered. */
const spyOnRegisteredNavigate = () => vi.spyOn(registeredRouter(), 'navigate');

describe('AppShell view-mode toggle leaves Graph mode (Stories 86.6, 86.7)', () => {
  let navigateClassicSpy: ReturnType<typeof spyOnNavigateClassic>;

  beforeEach(() => {
    switchToClassicSpy.mockClear();
    registerSpy.mockClear();
    switchToGraphSpy.mockClear();
    resetShellState({
      viewMode: 'graph',
      graphMode: { ...initialGraphMode, searchOverlayOpen: true },
      paginationState: { contacts: CONTACTS_PAGE, companies: COMPANIES_PAGE },
      switchToClassic: switchToClassicSpy,
      registerClassicRouter: registerSpy,
      switchToGraph: switchToGraphSpy,
    });
    navigateClassicSpy = spyOnNavigateClassic({ callThrough: true });
  });

  afterEach(() => {
    useUIStore.setState({
      switchToClassic: realSwitchToClassic,
      registerClassicRouter: realRegister,
      switchToGraph: realSwitchToGraph,
    });
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('calls navigateClassic() and lands on the same /contacts route, contacts page index 0', async () => {
    renderShellAt('/contacts');
    await screen.findByTestId('mock-graph-canvas');
    const routerNavigate = spyOnRegisteredNavigate();

    fireEvent.click(screen.getByTestId('view-mode-classic'));

    const page = await screen.findByTestId('page-content');
    expect(navigateClassicSpy).toHaveBeenCalledTimes(1);
    expect(navigateClassicSpy).toHaveBeenCalledWith();
    expect(switchToClassicSpy).not.toHaveBeenCalled();
    expect(routerNavigate).not.toHaveBeenCalled();
    expect(state().viewMode).toBe('classic');
    expect(state().graphMode.searchOverlayOpen).toBe(false);
    expect(page).toHaveAttribute('data-pathname', '/contacts');
    expect(state().paginationState.contacts).toEqual({
      ...CONTACTS_PAGE,
      pageIndex: 0,
    });
    expect(state().paginationState.companies).toEqual(COMPANIES_PAGE);
  });

  it('on a company route, resets the companies page index only', async () => {
    renderShellAt('/companies/7');
    await screen.findByTestId('mock-graph-canvas');
    const routerNavigate = spyOnRegisteredNavigate();

    fireEvent.click(screen.getByTestId('view-mode-classic'));

    const page = await screen.findByTestId('page-content');
    expect(navigateClassicSpy).toHaveBeenCalledWith();
    expect(routerNavigate).not.toHaveBeenCalled();
    expect(page).toHaveAttribute('data-pathname', '/companies/7');
    expect(state().paginationState.companies).toEqual({
      ...COMPANIES_PAGE,
      pageIndex: 0,
    });
    expect(state().paginationState.contacts).toEqual(CONTACTS_PAGE);
  });

  it('entering Graph mode does not navigate: switchToGraph(pathname), URL unchanged', async () => {
    useUIStore.setState({ viewMode: 'classic' });
    renderShellAt('/contacts');
    await screen.findByTestId('page-content');
    const routerNavigate = spyOnRegisteredNavigate();

    fireEvent.click(screen.getByTestId('view-mode-graph'));

    await screen.findByTestId('mock-graph-canvas');
    expect(switchToGraphSpy).toHaveBeenCalledTimes(1);
    expect(switchToGraphSpy).toHaveBeenCalledWith('/contacts');
    expect(navigateClassicSpy).not.toHaveBeenCalled();
    expect(routerNavigate).not.toHaveBeenCalled();
    expect(state().viewMode).toBe('graph');
    expect(registeredRouter().getPathname()).toBe('/contacts');
  });
});
