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

vi.mock('../../../src/renderer/src/pages/onboarding/AskYourContacts', () => ({
  AskYourContacts: () => (
    <div data-testid="ask-your-contacts">Ask your contacts</div>
  ),
}));

vi.mock(
  '../../../src/renderer/src/pages/onboarding/OnboardingComplete',
  () => ({
    OnboardingComplete: () => (
      <div data-testid="onboarding-complete">Setup complete</div>
    ),
  })
);

vi.mock(
  '../../../src/renderer/src/pages/onboarding/OnboardingLocalAiGuide',
  () => ({
    OnboardingLocalAiGuide: () => <div data-testid="guide-localAi">Guide</div>,
  })
);

vi.mock(
  '../../../src/renderer/src/pages/onboarding/OnboardingAssistantGuide',
  () => ({
    OnboardingAssistantGuide: () => (
      <div data-testid="guide-assistant">Guide</div>
    ),
  })
);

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

vi.mock(
  '../../../src/renderer/src/pages/onboarding/LinkedInOnboarding',
  () => ({
    LinkedInOnboarding: () => (
      <div data-testid="linkedin-onboarding">LinkedIn</div>
    ),
  })
);

vi.mock('../../../src/renderer/src/pages/OAuthCallback', () => ({
  default: () => <div data-testid="oauth-callback">OAuth</div>,
}));

const mockOnboarding = (completed: boolean, step = 1) => {
  window.kg.user.getOnboarding = vi.fn().mockResolvedValue({
    success: true,
    data: completed
      ? { state: 'completed', step: 3, completed: true }
      : { state: step === 1 ? 'not_started' : 'in_progress', step, completed },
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
      // Story 93.6: the old create-a-contact page redirects to step 1.
      ['/onboarding/manual', 'welcome'],
    ])('renders %s without the shell', async (path, testId) => {
      mockOnboarding(false);
      await renderRoutesAt(path);

      expect(await screen.findByTestId(testId)).toBeInTheDocument();
      expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();
      expect(shellMounts.count).toBe(0);
    });

    it('redirects /onboarding/manual to the dashboard once onboarding is completed (Story 93.6)', async () => {
      mockOnboarding(true);
      await renderRoutesAt('/onboarding/manual');

      expect(await screen.findByTestId('dashboard')).toBeInTheDocument();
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

  describe('Story 93.1: resume and the onboarding frame', () => {
    it.each([
      [1, '/', 'welcome'],
      [2, '/', 'ask-your-contacts'],
      [3, '/', 'onboarding-complete'],
      [2, '/dashboard', 'ask-your-contacts'],
    ])(
      'stored step %i: %s redirects to the resume step',
      async (step, path, testId) => {
        mockOnboarding(false, step);
        await renderRoutesAt(path);

        expect(await screen.findByTestId(testId)).toBeInTheDocument();
        expect(screen.getByTestId('onboarding-frame')).toBeInTheDocument();
        expect(shellMounts.count).toBe(0);
      }
    );

    it('a relaunch with a guide open from step 3 resumes at step 3, not the guide', async () => {
      // A guide records nothing, so the stored step is still the opener's.
      mockOnboarding(false, 3);
      await renderRoutesAt('/');

      expect(
        await screen.findByTestId('onboarding-complete')
      ).toBeInTheDocument();
      expect(screen.queryByTestId('guide-localAi')).not.toBeInTheDocument();
      expect(screen.queryByTestId('guide-assistant')).not.toBeInTheDocument();
    });

    it.each([
      ['/welcome', 'welcome'],
      ['/onboarding/ai', 'ask-your-contacts'],
      ['/onboarding/complete', 'onboarding-complete'],
      ['/onboarding/local-ai', 'guide-localAi'],
      ['/onboarding/assistant', 'guide-assistant'],
    ])(
      'renders %s inside the one frame, outside the shell',
      async (path, testId) => {
        mockOnboarding(false, 2);
        await renderRoutesAt(path);

        const page = await screen.findByTestId(testId);
        expect(screen.getByTestId('onboarding-frame')).toContainElement(page);
        expect(screen.getAllByTestId('onboarding-frame')).toHaveLength(1);
        expect(screen.getAllByTestId('onboarding-live-region')).toHaveLength(1);
        expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();
        expect(shellMounts.count).toBe(0);
      }
    );

    it.each([
      '/welcome',
      '/onboarding/ai',
      '/onboarding/complete',
      '/onboarding/local-ai',
    ])(
      'sends %s to the dashboard once onboarding is completed',
      async (path) => {
        mockOnboarding(true);
        await renderRoutesAt(path);

        expect(await screen.findByTestId('dashboard')).toBeInTheDocument();
        expect(
          screen.queryByTestId('onboarding-frame')
        ).not.toBeInTheDocument();
      }
    );
  });

  // Story 89.2 (AD-31): the OAuth callback page only completes a Gmail
  // connect. The route stays registered either way (never the shell's `*`).
  describe('Story 89.2: /oauth/callback follows the hidden list', () => {
    const setHidden = async (list: readonly string[]) => {
      const { setHiddenSourcesForTests } =
        await import('../../../src/renderer/src/hooks/app/useHiddenSources');
      setHiddenSourcesForTests(list);
    };

    it('renders /oauth/callback without the shell while the list is inactive', async () => {
      await setHidden([]);
      mockOnboarding(false);
      await renderRoutesAt('/oauth/callback');

      expect(await screen.findByTestId('oauth-callback')).toBeInTheDocument();
      expect(screen.queryByTestId('app-shell')).not.toBeInTheDocument();
      expect(shellMounts.count).toBe(0);
    });

    it('redirects /oauth/callback home, never mounting OAuthCallback, while the full list is active', async () => {
      await setHidden(['gmail', 'linkedin', 'calendar', 'outlook']);
      mockOnboarding(true);
      await renderRoutesAt('/oauth/callback');

      expect(await screen.findByTestId('dashboard')).toBeInTheDocument();
      expect(screen.queryByTestId('oauth-callback')).not.toBeInTheDocument();
      expect(screen.queryByTestId('not-found')).not.toBeInTheDocument();
    });

    it('redirects /oauth/callback while Gmail alone is hidden (calendar visible)', async () => {
      await setHidden(['gmail']);
      mockOnboarding(true);
      await renderRoutesAt('/oauth/callback');

      expect(await screen.findByTestId('dashboard')).toBeInTheDocument();
      expect(screen.queryByTestId('oauth-callback')).not.toBeInTheDocument();
    });

    it('keeps the callback while Gmail is visible, even with calendar hidden', async () => {
      await setHidden(['calendar']);
      mockOnboarding(false);
      await renderRoutesAt('/oauth/callback');

      expect(await screen.findByTestId('oauth-callback')).toBeInTheDocument();
    });
  });

  describe('Story 93.3: hidden legacy routes (AD-31)', () => {
    it.each(['/onboarding/gmail', '/onboarding/linkedin'])(
      'redirects %s to step 1 while its source is hidden',
      async (path) => {
        mockOnboarding(false);
        await renderRoutesAt(path);

        expect(await screen.findByTestId('welcome')).toBeInTheDocument();
        expect(
          screen.queryByTestId('gmail-onboarding')
        ).not.toBeInTheDocument();
        expect(
          screen.queryByTestId('linkedin-onboarding')
        ).not.toBeInTheDocument();
        expect(shellMounts.count).toBe(0);
      }
    );

    it.each(['/onboarding/gmail', '/onboarding/linkedin'])(
      'redirects %s to the dashboard once onboarding is completed',
      async (path) => {
        mockOnboarding(true);
        await renderRoutesAt(path);

        expect(await screen.findByTestId('dashboard')).toBeInTheDocument();
        expect(
          screen.queryByTestId('gmail-onboarding')
        ).not.toBeInTheDocument();
      }
    );
  });
});
