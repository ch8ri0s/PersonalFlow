// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * AppRoutes registers the router with viewModeSlice (Story 86.6, AD-116):
 * once, in either view mode and across a mode switch, with a pathname getter
 * that follows the router location — so the store's `navigateClassic` can
 * read where the user is and navigate. Unmounting unregisters it.
 *
 * The registration runs in the layout phase, so a descendant's mount
 * `useEffect` can already call `navigateClassic` (the OAuth callback, Story
 * 86.7), and a call after a location change goes through the router's
 * current `navigate`, not the one captured at registration.
 *
 * Both view modes route the same way (Story 86.7): the shell-less routes
 * render outside the shell even with a stored Graph mode, so the OAuth
 * callback and onboarding still run and finish in Classic through
 * `navigateClassic`; every other route renders the shell, whose slot shows
 * the graph in Graph mode.
 *
 * The real uiStore runs; the shell and the pages are stubs. The shell stub
 * branches its slot on `viewMode` the way the real `ShellContent` does.
 */
import React, { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Outlet, Link, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

import { AppRoutes } from '../AppRoutes';
import { useUIStore } from '../../stores/uiStore';
import type { ClassicRouter } from '../../stores/uiStore';
import { initialGraphMode } from '../../stores/ui/graphSlice';
import { logger } from '../../utils/logger';
import {
  setHiddenSourcesForTests,
  resetHiddenSourcesForTests,
} from '../../hooks/app/useHiddenSources';

const { navigateInstances, shellMountNavigation, onboarding } = vi.hoisted(
  () => ({
    /** `useOnboarding`'s answer; a test flips it to reach the onboarding pages. */
    onboarding: { isCompleted: true },
    /** Every `navigate` `useNavigate` handed out, with its pathname. */
    navigateInstances: [] as Array<{
      pathname: string;
      navigate: ReturnType<typeof vi.fn>;
    }>,
    /** When set, the shell stub calls `navigateClassic(path)` on mount. */
    shellMountNavigation: { path: null as string | null },
  })
);

// `useNavigate` hands out a new function per location; tag each with the
// pathname it was created at, so a test can tell which one a call went
// through. It wraps the real one, so navigation still happens.
vi.mock('react-router-dom', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  const { useMemo } = await import('react');
  return {
    ...actual,
    useNavigate: () => {
      const navigate = actual.useNavigate();
      const { pathname } = actual.useLocation();
      return useMemo(() => {
        const tagged = vi.fn(navigate);
        navigateInstances.push({ pathname, navigate: tagged });
        return tagged;
      }, [navigate]);
    },
  };
});

vi.mock('../../hooks/app/useTheme', () => ({
  useTheme: () => ({ themeMode: 'light', setThemeMode: vi.fn() }),
}));
vi.mock('../../hooks/app/useOnboarding', () => ({
  useOnboarding: () => ({
    isCompleted: onboarding.isCompleted,
    loading: false,
  }),
}));
vi.mock('../../components/ErrorBoundary', () => ({
  RouteErrorBoundary: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));
vi.mock('../AppShell', () => ({
  AppShell: () => {
    const { pathname } = useLocation();
    // A descendant of AppRoutes, mounted in the same commit: its mount
    // effect runs before any effect of AppRoutes itself.
    useEffect(() => {
      if (shellMountNavigation.path) {
        useUIStore.getState().navigateClassic(shellMountNavigation.path);
      }
    }, []);
    const viewMode = useUIStore((state) => state.viewMode);
    return (
      <div data-testid="app-shell" data-pathname={pathname}>
        <Link to="/companies" data-testid="nav-companies">
          companies
        </Link>
        {viewMode === 'graph' ? <div data-testid="graph-slot" /> : <Outlet />}
      </div>
    );
  },
}));
// Shell-less pages: each finishes through `navigateClassic`, like the real
// OAuth callback (to Settings) and onboarding exits (to the dashboard).
vi.mock('../../pages/OAuthCallback', () => ({
  default: () => (
    <button
      type="button"
      data-testid="oauth-callback-page"
      onClick={() => useUIStore.getState().navigateClassic('/settings')}
    >
      done
    </button>
  ),
}));
vi.mock('../../pages/Welcome', () => ({
  Welcome: () => (
    <button
      type="button"
      data-testid="welcome-page"
      onClick={() => useUIStore.getState().navigateClassic('/dashboard')}
    >
      skip
    </button>
  ),
}));
vi.mock('../../pages/Settings', () => ({
  default: () => <div data-testid="settings-page" />,
}));
vi.mock('../../pages/Dashboard', () => ({
  default: () => <div data-testid="dashboard-page" />,
}));
vi.mock('../../pages/Contacts', () => ({
  default: () => <div data-testid="contacts-page" />,
}));
vi.mock('../../pages/Companies', () => ({
  default: () => <div data-testid="companies-page" />,
}));
vi.mock('../../pages/NotFound', () => ({
  default: () => <div data-testid="not-found-page" />,
}));

const state = () => useUIStore.getState();
const realRegister = useUIStore.getState().registerClassicRouter;
const registerSpy = vi.fn(realRegister);

/** The router AppRoutes registered (the only one, asserted by each test). */
const registeredRouter = (): ClassicRouter => {
  expect(registerSpy).toHaveBeenCalledTimes(1);
  return registerSpy.mock.calls[0]![0];
};

const renderRoutesAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>
  );

describe('AppRoutes — router registration for navigateClassic (Story 86.6)', () => {
  beforeEach(() => {
    // The OAuth callback is pinned with the hidden-sources list inactive
    // (Story 89.2 redirects it while Gmail is hidden).
    setHiddenSourcesForTests([]);
    localStorage.clear();
    registerSpy.mockClear();
    navigateInstances.length = 0;
    shellMountNavigation.path = null;
    onboarding.isCompleted = true;
    useUIStore.setState({
      viewMode: 'classic',
      graphMode: initialGraphMode,
      registerClassicRouter: registerSpy,
      paginationState: {
        contacts: { pageIndex: 2, pageSize: 20, sort: null },
        companies: { pageIndex: 4, pageSize: 20, sort: null },
      },
    });
  });

  afterEach(() => {
    resetHiddenSourcesForTests();
    useUIStore.setState({ registerClassicRouter: realRegister });
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('registers once in Classic mode, and the getter follows the location', async () => {
    renderRoutesAt('/contacts');
    await screen.findByTestId('contacts-page');
    expect(registeredRouter().getPathname()).toBe('/contacts');

    fireEvent.click(screen.getByTestId('nav-companies'));
    await screen.findByTestId('companies-page');

    expect(registeredRouter().getPathname()).toBe('/companies');
  });

  it('keeps the one registration across a switch to Graph mode and back through it', async () => {
    renderRoutesAt('/companies');
    await screen.findByTestId('companies-page');

    act(() => state().switchToGraph());
    await screen.findByTestId('graph-slot');
    expect(registeredRouter().getPathname()).toBe('/companies');

    act(() => state().navigateClassic('/contacts'));

    expect(await screen.findByTestId('contacts-page')).toBeInTheDocument();
    expect(screen.getByTestId('app-shell')).toHaveAttribute(
      'data-pathname',
      '/contacts'
    );
    expect(registeredRouter().getPathname()).toBe('/contacts');
  });

  it('registers in Graph mode too: navigateClassic() lands on the current route', async () => {
    useUIStore.setState({ viewMode: 'graph' });
    renderRoutesAt('/companies');
    await screen.findByTestId('graph-slot');
    expect(registeredRouter().getPathname()).toBe('/companies');

    act(() => state().navigateClassic());

    expect(await screen.findByTestId('companies-page')).toBeInTheDocument();
    expect(state().paginationState.companies.pageIndex).toBe(0);
    expect(state().paginationState.contacts.pageIndex).toBe(2);
  });

  it('a descendant mount effect calling navigateClassic(path) navigates', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    shellMountNavigation.path = '/companies';

    renderRoutesAt('/contacts');

    expect(await screen.findByTestId('companies-page')).toBeInTheDocument();
    expect(warn).not.toHaveBeenCalled();
  });

  it('navigateClassic(path) after a location change goes through the current navigate', async () => {
    renderRoutesAt('/contacts');
    await screen.findByTestId('contacts-page');
    fireEvent.click(screen.getByTestId('nav-companies'));
    await screen.findByTestId('companies-page');

    const handedOut = [...navigateInstances];
    const current = handedOut.at(-1)!;
    // The location change handed out a new navigate.
    expect(handedOut.length).toBeGreaterThan(1);
    expect(current.pathname).toBe('/companies');

    act(() => state().navigateClassic('/contacts'));

    expect(await screen.findByTestId('contacts-page')).toBeInTheDocument();
    expect(current.navigate).toHaveBeenCalledWith('/contacts');
    for (const stale of handedOut.slice(0, -1)) {
      expect(stale.navigate).not.toHaveBeenCalled();
    }
    expect(registerSpy).toHaveBeenCalledTimes(1);
  });

  it('unregisters on unmount', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => {});
    const { unmount } = renderRoutesAt('/contacts');
    await screen.findByTestId('contacts-page');
    const router = registeredRouter();
    const navigate = vi.spyOn(router, 'navigate');

    unmount();
    state().navigateClassic('/companies');

    expect(navigate).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  describe('a stored Graph mode (Story 86.7)', () => {
    beforeEach(() => {
      useUIStore.setState({ viewMode: 'graph' });
    });

    it('renders the shell with the graph slot on a shell route', async () => {
      renderRoutesAt('/contacts');

      expect(await screen.findByTestId('graph-slot')).toBeInTheDocument();
      expect(screen.getByTestId('app-shell')).toHaveAttribute(
        'data-pathname',
        '/contacts'
      );
      expect(screen.queryByTestId('contacts-page')).not.toBeInTheDocument();
    });

    it('renders the OAuth callback outside the shell, which then lands on Settings in Classic', async () => {
      renderRoutesAt('/oauth/callback?code=abc&state=xyz');

      const callback = await screen.findByTestId('oauth-callback-page');
      expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();
      expect(screen.queryByTestId('graph-slot')).not.toBeInTheDocument();

      fireEvent.click(callback);

      expect(await screen.findByTestId('settings-page')).toBeInTheDocument();
      expect(state().viewMode).toBe('classic');
      expect(screen.getByTestId('app-shell')).toHaveAttribute(
        'data-pathname',
        '/settings'
      );
    });

    it('renders /welcome outside the shell, and finishing lands on the dashboard in Classic', async () => {
      onboarding.isCompleted = false;
      renderRoutesAt('/welcome');

      const welcome = await screen.findByTestId('welcome-page');
      expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();

      // Onboarding marks itself complete before it navigates.
      onboarding.isCompleted = true;
      fireEvent.click(welcome);

      expect(await screen.findByTestId('dashboard-page')).toBeInTheDocument();
      expect(state().viewMode).toBe('classic');
    });
  });
});
