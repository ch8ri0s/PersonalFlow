// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.6 — the Graph-mode view-mode toggle leaves Graph mode through the
 * one store action, `navigateClassic()`.
 *
 * Mounts the same viewMode branch `AppRoutes` uses, with AppRoutes' router
 * registration (the shared `helpers/modeSwitchHarness`), and drives the real
 * uiStore. The top bar is the shared `helpers/shellStubs` stub, whose
 * `view-mode-classic` button calls the layout's `onViewModeChange('classic')`.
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

const renderInGraphModeAt = (path: string) =>
  renderModeSwitchHarness(
    path,
    <>
      <Route path="/contacts" element={<PageProbe />} />
      <Route path="/companies/:id" element={<PageProbe />} />
    </>
  );

const state = () => useUIStore.getState();
const realNavigateClassic = useUIStore.getState().navigateClassic;
const realSwitchToClassic = useUIStore.getState().switchToClassic;
const realRegister = useUIStore.getState().registerClassicRouter;
const navigateClassicSpy = vi.fn(realNavigateClassic);
const switchToClassicSpy = vi.fn(realSwitchToClassic);
const registerSpy = vi.fn(realRegister);

/** Spies on the `navigate` of the one router the harness registered. */
const spyOnRegisteredNavigate = () => {
  expect(registerSpy).toHaveBeenCalledTimes(1);
  const router: ClassicRouter = registerSpy.mock.calls[0]![0];
  return vi.spyOn(router, 'navigate');
};

describe('GraphLayout view-mode toggle leaves Graph mode (Story 86.6)', () => {
  beforeEach(() => {
    localStorage.clear();
    navigateClassicSpy.mockClear();
    switchToClassicSpy.mockClear();
    registerSpy.mockClear();
    useUIStore.setState({
      viewMode: 'graph',
      graphMode: { ...initialGraphMode, searchOverlayOpen: true },
      sidebarMode: 'pinned',
      aiAssistantOpen: false,
      drawerOpen: false,
      commandPaletteOpen: false,
      showGlobalAddModal: false,
      showGlobalAddCompanyModal: false,
      paginationState: { contacts: CONTACTS_PAGE, companies: COMPANIES_PAGE },
      navigateClassic: navigateClassicSpy,
      switchToClassic: switchToClassicSpy,
      registerClassicRouter: registerSpy,
    });
  });

  afterEach(() => {
    useUIStore.setState({
      navigateClassic: realNavigateClassic,
      switchToClassic: realSwitchToClassic,
      registerClassicRouter: realRegister,
    });
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('calls navigateClassic() and lands on the same /contacts route, contacts page index 0', async () => {
    renderInGraphModeAt('/contacts');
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
    renderInGraphModeAt('/companies/7');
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
});
