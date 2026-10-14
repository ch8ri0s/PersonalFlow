/**
 * @vitest-environment happy-dom
 * Tests for onboarding routing gating in AppRoutes, and for which routes
 * render inside the one AppShell layout route (Story 86.3)
 */
import React, { useEffect } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Outlet, Link } from 'react-router-dom';
import '@testing-library/jest-dom';

const { shellMounts } = vi.hoisted(() => ({ shellMounts: { count: 0 } }));

// Mock useTheme
vi.mock('../../../src/renderer/src/hooks/app/useTheme', () => ({
  useTheme: () => ({ themeMode: 'light', setThemeMode: vi.fn() }),
}));

// Mock uiStore (graph mode off). AppRoutes also registers the router with
// the store (Story 86.6), so selectors run against a minimal state.
vi.mock('../../../src/renderer/src/stores/uiStore', () => {
  const state = {
    viewMode: 'classic',
    registerClassicRouter: () => () => undefined,
  };
  return {
    useUIStore: vi.fn((selector: (s: typeof state) => unknown) =>
      selector(state)
    ),
    selectViewMode: vi.fn((s: typeof state) => s.viewMode),
  };
});

// Mock AppShell: the layout route's element. It counts its mounts and links
// stand in for the rail.
vi.mock('../../../src/renderer/src/layout/AppShell', () => ({
  AppShell: () => {
    useEffect(() => {
      shellMounts.count += 1;
    }, []);
    return (
      <div data-testid="app-shell">
        <Link to="/contacts" data-testid="nav-contacts">
          contacts
        </Link>
        <Link to="/organizations" data-testid="nav-organizations">
          organizations
        </Link>
        <Link to="/no-such-page" data-testid="nav-unknown">
          unknown
        </Link>
        <Outlet />
      </div>
    );
  },
}));

// Mock RouteErrorBoundary
vi.mock('../../../src/renderer/src/components/ErrorBoundary', () => ({
  RouteErrorBoundary: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

// Mock pages
vi.mock('../../../src/renderer/src/pages/Dashboard', () => ({
  default: () => <div data-testid="dashboard">Dashboard</div>,
}));

vi.mock('../../../src/renderer/src/pages/Welcome', () => ({
  default: () => <div data-testid="welcome">Welcome</div>,
  Welcome: () => <div data-testid="welcome">Welcome</div>,
}));

vi.mock('../../../src/renderer/src/pages/Contacts', () => ({
  default: () => <div data-testid="contacts">Contacts</div>,
}));

vi.mock('../../../src/renderer/src/pages/Companies', () => ({
  default: () => <div data-testid="companies">Companies</div>,
}));

vi.mock('../../../src/renderer/src/pages/NotFound', () => ({
  default: () => <div data-testid="not-found">Not found</div>,
}));

vi.mock('../../../src/renderer/src/pages/onboarding/GmailOnboarding', () => ({
  GmailOnboarding: () => <div data-testid="gmail-onboarding">Gmail</div>,
}));

vi.mock('../../../src/renderer/src/pages/OAuthCallback', () => ({
  default: () => <div data-testid="oauth-callback">OAuth</div>,
}));

const mockOnboarding = (completed: boolean) => {
  window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
    success: true,
    data: { completed, step: 0 },
  });
};

const renderRoutesAt = async (path: string) => {
  const { AppRoutes } =
    await import('../../../src/renderer/src/layout/AppRoutes');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppRoutes />
    </MemoryRouter>
  );
};

describe('Onboarding routing gating', () => {
  beforeEach(async () => {
    vi.resetModules();
    shellMounts.count = 0;
    // Reset the module-level cache in useOnboarding
    const { _resetOnboardingCache } =
      await import('../../../src/renderer/src/hooks/app/useOnboarding');
    _resetOnboardingCache();
  });

  describe('AC4: Returning user bypass', () => {
    it('shows the dashboard inside the shell when onboarding is completed', async () => {
      mockOnboarding(true);
      await renderRoutesAt('/');

      const dashboard = await screen.findByTestId('dashboard');
      expect(screen.getByTestId('app-shell')).toContainElement(dashboard);
    });

    it('shows welcome page when onboarding is not completed', async () => {
      mockOnboarding(false);
      await renderRoutesAt('/');

      await waitFor(() => {
        expect(screen.getByTestId('welcome')).toBeInTheDocument();
      });
    });
  });

  describe('AC5: Welcome route exists', () => {
    it('renders welcome page at /welcome route', async () => {
      mockOnboarding(false);
      await renderRoutesAt('/welcome');

      await waitFor(() => {
        expect(screen.getByTestId('welcome')).toBeInTheDocument();
      });
    });
  });

  describe('Story 86.3: the onboarding gate runs before the shell', () => {
    it.each(['/', '/dashboard'])(
      'redirects %s to /welcome without ever mounting AppShell',
      async (path) => {
        mockOnboarding(false);
        await renderRoutesAt(path);

        expect(await screen.findByTestId('welcome')).toBeInTheDocument();
        expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();
        expect(shellMounts.count).toBe(0);
      }
    );

    it('renders other shell routes inside the shell while onboarding is incomplete', async () => {
      mockOnboarding(false);
      await renderRoutesAt('/contacts');

      const contacts = await screen.findByTestId('contacts');
      expect(screen.getByTestId('app-shell')).toContainElement(contacts);
    });
  });

  describe('Story 86.3: one shell route', () => {
    it.each([
      ['/welcome', 'welcome'],
      ['/onboarding/gmail', 'gmail-onboarding'],
      ['/oauth/callback', 'oauth-callback'],
    ])('renders %s without the shell', async (path, testId) => {
      mockOnboarding(false);
      await renderRoutesAt(path);

      expect(await screen.findByTestId(testId)).toBeInTheDocument();
      expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();
      expect(shellMounts.count).toBe(0);
    });

    it('keeps the shell mounted across Classic pages, redirect-only routes and *', async () => {
      mockOnboarding(true);
      await renderRoutesAt('/dashboard');
      await screen.findByTestId('dashboard');

      fireEvent.click(screen.getByTestId('nav-contacts'));
      expect(await screen.findByTestId('contacts')).toBeInTheDocument();
      // /organizations is a redirect-only route to /companies
      fireEvent.click(screen.getByTestId('nav-organizations'));
      expect(await screen.findByTestId('companies')).toBeInTheDocument();
      fireEvent.click(screen.getByTestId('nav-unknown'));
      const notFound = await screen.findByTestId('not-found');

      expect(screen.getByTestId('app-shell')).toContainElement(notFound);
      expect(screen.getAllByTestId('app-shell')).toHaveLength(1);
      expect(shellMounts.count).toBe(1);
    });
  });
});
