// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.3 — one shell for Classic pages.
 *
 * `AppShell` is the element of one pathless layout route, so the chrome
 * mounts once while the user moves between pages, and a page that throws or
 * is still loading stays inside `<main id="shell-main">` with the chrome
 * usable. The heavy chrome children are the shared stubs from
 * `helpers/shellStubs` (they count their mounts); the real zustand uiStore,
 * the real `SlotBoundary` and the real `RouteErrorBoundary` are exercised.
 *
 * Each other chrome region — the top bar, the side panels, the overlays —
 * sits in its own boundary (DW-233): a crash in one leaves the rest usable.
 *
 * Also keeps the double-submit regression pin (deferred-work 2026-08-09,
 * E-double-create) that lived in `AppLayout.test.tsx`: the global
 * contact-create callback is a pure post-create notification.
 */
import {
  shellMounts,
  resetShellMounts,
  shellFormCreate,
  shellRegionFailure,
  kgCreateCalls,
} from './helpers/shellStubs';
import React, { lazy, useState } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
} from '@testing-library/react';
import { MemoryRouter, Routes, Route, Link, useParams } from 'react-router-dom';
import '@testing-library/jest-dom';

// One TooltipProvider around the chrome: the stub makes it observable. The
// rest stays real — the frame's pin (Story 87.8) renders a tooltip.
vi.mock('../../../../src/renderer/src/ui/Tooltip', async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import('../../../../src/renderer/src/ui/Tooltip')
    >();
  return {
    ...actual,
    TooltipProvider: ({
      delayDuration,
      children,
    }: {
      delayDuration?: number;
      children: React.ReactNode;
    }) => (
      <div data-testid="tooltip-provider" data-delay={String(delayDuration)}>
        <actual.TooltipProvider delayDuration={delayDuration}>
          {children}
        </actual.TooltipProvider>
      </div>
    ),
  };
});

import { AppShell } from '../../../../src/renderer/src/layout/AppShell';
import { useClassicRouterRegistration } from '../../../../src/renderer/src/layout/useClassicRouterRegistration';
import { RouteErrorBoundary } from '../../../../src/renderer/src/components/ErrorBoundary/RouteErrorBoundary';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import { dataService } from '../../../../src/renderer/src/services/UnifiedDataService';
import { logger } from '../../../../src/renderer/src/utils/logger';
import type { ThemeMode } from '../../../../src/renderer/src/hooks/app/useTheme';

// ── Test pages ──────────────────────────────────────────────────────────────
const contactPageMounts = { count: 0 };

const ContactsPage: React.FC = () => (
  <div data-testid="contacts-page">
    <Link to="/contacts/1" data-testid="to-contact-1">
      contact 1
    </Link>
  </div>
);

const ContactPage: React.FC = () => {
  const { id } = useParams();
  React.useEffect(() => {
    contactPageMounts.count += 1;
  }, []);
  return (
    <div data-testid="contact-page" data-id={id}>
      <Link to="/contacts/2" data-testid="to-contact-2">
        contact 2
      </Link>
    </div>
  );
};

const ThrowingPage: React.FC = () => {
  throw new Error('page exploded');
};

const PendingPage = lazy(
  () => new Promise<{ default: React.FC }>(() => undefined)
);

interface ThemeProps {
  themeMode: ThemeMode;
  setThemeMode: (theme: ThemeMode) => void;
}

/** Stands in for Settings: it writes the theme through AppRoutes' setter. */
const SettingsPage: React.FC<ThemeProps> = ({ themeMode, setThemeMode }) => (
  <div data-testid="settings-page" data-theme-mode={themeMode}>
    <button
      type="button"
      data-testid="settings-theme-dark"
      onClick={() => setThemeMode('dark')}
    >
      dark
    </button>
  </div>
);

/**
 * Mirrors AppRoutes: one theme state, passed to the shell and to Settings,
 * and the router registration `navigateClassic` navigates through.
 */
const ShellRoutes: React.FC = () => {
  const [themeMode, setThemeMode] = useState<ThemeMode>('light');
  useClassicRouterRegistration();
  return (
    <Routes>
      <Route
        element={<AppShell themeMode={themeMode} setThemeMode={setThemeMode} />}
      >
        <Route path="/" element={<div data-testid="home-page" />} />
        <Route
          path="/settings"
          element={
            <SettingsPage themeMode={themeMode} setThemeMode={setThemeMode} />
          }
        />
        <Route
          path="/contacts"
          element={
            <RouteErrorBoundary routeName="Contacts">
              <ContactsPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/contacts/:id"
          element={
            <RouteErrorBoundary routeName="Contact Detail">
              <ContactPage />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/companies"
          element={
            <RouteErrorBoundary routeName="Companies">
              <div data-testid="companies-page" />
            </RouteErrorBoundary>
          }
        />
        <Route
          path="/broken"
          element={
            <RouteErrorBoundary routeName="Broken">
              <ThrowingPage />
            </RouteErrorBoundary>
          }
        />
        <Route path="/unguarded" element={<ThrowingPage />} />
        <Route path="/pending" element={<PendingPage />} />
      </Route>
    </Routes>
  );
};

const renderShell = (initialPath: string) =>
  render(
    <MemoryRouter initialEntries={[initialPath]}>
      <ShellRoutes />
    </MemoryRouter>
  );

const getMain = () => screen.getByRole('main');

/** Waits for the lazy overlays (palette, modals, widgets) to resolve. */
const waitForOverlays = async () => {
  await screen.findByTestId('mock-command-palette');
  await screen.findByTestId('mock-feedback-widget');
  await screen.findByTestId('mock-update-notification');
  await screen.findByTestId('mock-company-modal');
  await screen.findByTestId('mock-contact-modal');
};

describe('AppShell — one shell for Classic pages', () => {
  beforeEach(() => {
    resetShellMounts();
    contactPageMounts.count = 0;
    localStorage.clear();
    vi.mocked(dataService.query).mockReset();
    useUIStore.setState({
      viewMode: 'classic',
      sidebarMode: 'pinned',
      aiAssistantOpen: false,
      commandPaletteOpen: false,
      showGlobalAddModal: false,
      showGlobalAddCompanyModal: false,
      globalAddModalInitialData: {},
      globalAddCompanyModalInitialData: {},
    });
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.body.className = '';
  });

  describe('markup', () => {
    it('renders <main id="shell-main" tabIndex=-1>, unpadded, with no palette trigger inside it', async () => {
      renderShell('/contacts');
      await screen.findByTestId('contacts-page');

      const main = getMain();
      expect(main).toHaveAttribute('id', 'shell-main');
      expect(main).toHaveAttribute('tabindex', '-1');
      expect(main.className).not.toMatch(/\bp-4\b/);
      expect(main.className).not.toMatch(/main-content-wrapper/);
      // Column flex: the slot fills <main>'s height, so a short page does
      // not scroll and a page's own h-full still resolves.
      expect(main).toHaveClass('flex', 'flex-col');

      const slot = main.querySelector('[data-slot-mode="classic"]');
      expect(slot).not.toBeNull();
      expect(slot).toHaveClass('p-4', 'flex-1', 'min-h-0');
      expect(slot).not.toHaveClass('h-full');
      expect(slot).toContainElement(screen.getByTestId('contacts-page'));
      // Story 87.9: the slot is <main>'s only child — the trigger moved to
      // the top bar (the pill), and its legacy id with it.
      expect(main.children).toHaveLength(1);
      expect(main).not.toContainElement(
        screen.getByTestId('topbar-command-pill')
      );
      expect(screen.getByTestId('mock-topbar')).toContainElement(
        screen.getByTestId('content-command-palette-trigger')
      );
      expect(screen.getAllByRole('main')).toHaveLength(1);
    });

    it('renders the skip link first, and activating it focuses <main>', async () => {
      renderShell('/contacts');
      await screen.findByTestId('contacts-page');

      const skip = screen.getByTestId('skip-to-content');
      expect(skip).toHaveTextContent('Skip to content');
      expect(skip).toHaveClass('not-focus:sr-only');
      // The first focusable element of the shell.
      const focusable = document.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      expect(focusable[0]).toBe(skip);
      expect(
        skip.compareDocumentPosition(screen.getByTestId('mock-topbar')) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();

      skip.focus();
      fireEvent.click(skip);
      expect(document.activeElement).toBe(getMain());
      // Hash routing: the link never navigates.
      expect(window.location.hash).not.toBe('#shell-main');
    });

    it('wraps the chrome in one TooltipProvider with a 300 ms delay', async () => {
      renderShell('/contacts');
      await waitForOverlays();

      const providers = screen.getAllByTestId('tooltip-provider');
      expect(providers).toHaveLength(1);
      expect(providers[0]).toHaveAttribute('data-delay', '300');
      for (const testId of [
        'mock-topbar',
        'classic-sidebar',
        'mock-command-palette',
        'mock-feedback-widget',
      ]) {
        expect(providers[0]).toContainElement(screen.getByTestId(testId));
      }
      expect(providers[0]).toContainElement(getMain());
    });

    it('renders the classic rail from the registry inside the sidebar frame: shared rail state, active nav route', async () => {
      renderShell('/contacts');
      const sidebar = await screen.findByTestId('classic-sidebar');
      expect(sidebar).toHaveAttribute('data-collapsed', 'false');
      expect(sidebar).toHaveAttribute('data-active-nav-route', '/contacts');
      const frame = screen.getByTestId('sidebar');
      expect(
        screen.getByRole('navigation', { name: 'Navigation' })
      ).toContainElement(sidebar);
      expect(frame).toHaveAttribute('data-state', 'pinned');
      expect(frame).toHaveClass('w-shell-pinned-width');

      fireEvent.click(screen.getByTestId('sidebar-toggle-btn'));
      expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
        'data-collapsed',
        'true'
      );
      // Pinning widens the same <aside>; it never remounts.
      expect(screen.getByTestId('sidebar')).toBe(frame);
      expect(frame).toHaveAttribute('data-state', 'rail');
      expect(frame).toHaveClass('w-shell-rail-width');

      fireEvent.click(screen.getByTestId('nav-companies'));
      await screen.findByTestId('companies-page');
      expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
        'data-active-nav-route',
        '/companies'
      );
    });

    it('opens the command palette from the top-bar pill', async () => {
      renderShell('/contacts');
      await waitForOverlays();

      fireEvent.click(screen.getByTestId('topbar-command-pill'));
      expect(useUIStore.getState().commandPaletteOpen).toBe(true);
      expect(screen.getByTestId('mock-command-palette')).toHaveAttribute(
        'data-open',
        'true'
      );
    });
  });

  describe('the shared sidebar root ref (Story 87.6)', () => {
    /** `:focus-visible` as a keyboard focus would report it. */
    const mockFocusVisible = () => {
      const real = Element.prototype.matches;
      vi.spyOn(Element.prototype, 'matches').mockImplementation(function (
        this: Element,
        selector: string
      ) {
        return selector === ':focus-visible' ? true : real.call(this, selector);
      });
    };

    beforeEach(() => {
      useUIStore.setState({
        sidebarMode: 'rail',
        hoverExpanded: false,
        focusLatch: false,
        focusInside: false,
        pointerInside: false,
        transitioning: false,
        expandOnHover: true,
        modalCount: 0,
        layerCount: 0,
      });
    });

    it('keyboard entry expands the rail; Escape collapses it with focus kept', async () => {
      renderShell('/contacts');
      await screen.findByTestId('contacts-page');
      const frame = screen.getByTestId('sidebar');
      expect(frame).toHaveAttribute('data-state', 'rail');

      act(() => getMain().focus());
      mockFocusVisible();
      const item = screen.getByTestId('nav-contacts');
      act(() => item.focus());
      expect(frame).toHaveAttribute('data-state', 'hover-expanded');

      fireEvent.keyDown(item, { key: 'Escape' });
      expect(frame).toHaveAttribute('data-state', 'rail');
      expect(item).toHaveFocus();
    });

    it('a root width transitionstart sets data-sidebar-transitioning', async () => {
      renderShell('/contacts');
      await screen.findByTestId('contacts-page');
      const frame = screen.getByTestId('sidebar');
      expect(frame).not.toHaveAttribute('data-sidebar-transitioning');

      const start = new Event('transitionstart', { bubbles: true });
      Object.defineProperty(start, 'propertyName', { value: 'width' });
      act(() => {
        frame.dispatchEvent(start);
      });
      expect(frame).toHaveAttribute('data-sidebar-transitioning');

      const end = new Event('transitionend', { bubbles: true });
      Object.defineProperty(end, 'propertyName', { value: 'width' });
      act(() => {
        frame.dispatchEvent(end);
      });
      expect(frame).not.toHaveAttribute('data-sidebar-transitioning');
    });
  });

  describe('navigation keeps the chrome mounted', () => {
    it('mounts the top bar, rail, palette, panels and overlays once across /contacts → /companies → /contacts/:id', async () => {
      useUIStore.setState({ aiAssistantOpen: true });
      renderShell('/contacts');
      await waitForOverlays();
      await screen.findByTestId('contacts-page');
      const main = getMain();

      fireEvent.click(screen.getByTestId('nav-companies'));
      await screen.findByTestId('companies-page');
      fireEvent.click(screen.getByTestId('nav-contacts'));
      await screen.findByTestId('contacts-page');
      fireEvent.click(screen.getByTestId('to-contact-1'));
      await screen.findByTestId('contact-page');

      expect(getMain()).toBe(main);
      for (const name of [
        'topBar',
        'sidebar',
        'commandPalette',
        'aiChat',
        'feedbackWidget',
        'updateNotification',
        'contactModal',
        'companyModal',
      ]) {
        expect(shellMounts[name], name).toBe(1);
      }
    });

    it('feeds the AI panel the page context of the current route', async () => {
      useUIStore.setState({ aiAssistantOpen: true });
      renderShell('/contacts');
      await screen.findByTestId('mock-ai-chat');

      expect(screen.getByTestId('mock-ai-chat')).toHaveAttribute(
        'data-current-page',
        'dashboard'
      );

      fireEvent.click(screen.getByTestId('to-contact-1'));
      await screen.findByTestId('contact-page');
      expect(screen.getByTestId('mock-ai-chat')).toHaveAttribute(
        'data-current-page',
        'contact-detail'
      );
      expect(screen.getByTestId('mock-ai-chat')).toHaveAttribute(
        'data-entity-id',
        '1'
      );
      // Nothing is set on <body> any more (the old body-class effect).
      expect(document.body.className).toBe('');

      fireEvent.click(screen.getByTestId('nav-companies'));
      await screen.findByTestId('companies-page');
      expect(screen.getByTestId('mock-ai-chat')).toHaveAttribute(
        'data-current-page',
        'companies'
      );
    });

    it('does not remount a healthy page on a param change (/contacts/1 → /contacts/2)', async () => {
      renderShell('/contacts/1');
      expect(await screen.findByTestId('contact-page')).toHaveAttribute(
        'data-id',
        '1'
      );

      fireEvent.click(screen.getByTestId('to-contact-2'));
      await waitFor(() => {
        expect(screen.getByTestId('contact-page')).toHaveAttribute(
          'data-id',
          '2'
        );
      });
      expect(contactPageMounts.count).toBe(1);
    });
  });

  describe('errors and loading stay inside <main>', () => {
    it('renders a throwing page’s route fallback inside <main> while the chrome stays usable', async () => {
      renderShell('/broken');

      const fallback = await screen.findByTestId('route-error-fallback');
      expect(getMain()).toContainElement(fallback);
      expect(fallback).toHaveClass('h-full');
      expect(screen.getByTestId('mock-topbar')).toBeInTheDocument();

      // The top bar and rail still work.
      fireEvent.click(screen.getByTestId('sidebar-toggle-btn'));
      expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
        'data-collapsed',
        'true'
      );
    });

    it('renders the next page when the user navigates away from a page error', async () => {
      renderShell('/broken');
      await screen.findByTestId('route-error-fallback');

      fireEvent.click(screen.getByTestId('nav-companies'));

      expect(await screen.findByTestId('companies-page')).toBeInTheDocument();
      expect(
        screen.queryByTestId('route-error-fallback')
      ).not.toBeInTheDocument();
    });

    it('catches an error no route boundary caught in the slot, and resets it on navigation', async () => {
      renderShell('/unguarded');

      const fallback = await screen.findByTestId('shell-slot-error');
      expect(getMain()).toContainElement(fallback);
      expect(screen.getByTestId('classic-sidebar')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('nav-contacts'));
      expect(await screen.findByTestId('contacts-page')).toBeInTheDocument();
      expect(screen.queryByTestId('shell-slot-error')).not.toBeInTheDocument();
    });

    it('Go home in the slot fallback navigates through navigateClassic to /', async () => {
      const hrefBefore = window.location.href;
      renderShell('/unguarded');

      fireEvent.click(await screen.findByTestId('shell-slot-go-home'));

      expect(await screen.findByTestId('home-page')).toBeInTheDocument();
      expect(window.location.href).toBe(hrefBefore);
    });

    it('shows the slot spinner inside <main> while a lazy page loads, chrome visible', async () => {
      renderShell('/pending');

      const spinner = await screen.findByTestId('shell-slot-loading');
      expect(getMain()).toContainElement(spinner);
      expect(spinner).toHaveClass('h-full');
      expect(screen.getByTestId('mock-topbar')).toBeInTheDocument();
      expect(screen.getByTestId('classic-sidebar')).toBeInTheDocument();
    });
  });

  describe('a crash in one shell region stays in that region (DW-233)', () => {
    const REGION_FAILED = 'This part of the window failed to load.';

    it('shows the translated fallback in the panel slot when the AI chat throws, with the top bar, rail and page usable', async () => {
      shellRegionFailure.aiChat = true;
      useUIStore.setState({ aiAssistantOpen: true });
      renderShell('/contacts');

      const fallback = await screen.findByTestId(
        'shell-region-error-side-panels'
      );
      expect(fallback).toHaveAttribute('role', 'alert');
      expect(fallback).toHaveTextContent(REGION_FAILED);
      expect(screen.queryByTestId('mock-ai-chat')).not.toBeInTheDocument();
      expect(getMain()).not.toContainElement(fallback);
      expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
        'Shell side-panels error',
        expect.objectContaining({ errorType: 'Error' })
      );

      // The top bar, the rail and the page content still work.
      fireEvent.click(screen.getByTestId('sidebar-toggle-btn'));
      expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
        'data-collapsed',
        'true'
      );
      fireEvent.click(screen.getByTestId('to-contact-1'));
      expect(await screen.findByTestId('contact-page')).toBeInTheDocument();
      expect(screen.getByTestId('mock-topbar')).toBeInTheDocument();
    });

    it('closing the AI chat with the top-bar toggle removes the panel fallback', async () => {
      shellRegionFailure.aiChat = true;
      useUIStore.setState({ aiAssistantOpen: true });
      renderShell('/contacts');
      await screen.findByTestId('shell-region-error-side-panels');

      fireEvent.click(screen.getByTestId('mock-ai-toggle'));

      expect(useUIStore.getState().aiAssistantOpen).toBe(false);
      expect(
        screen.queryByTestId('shell-region-error-side-panels')
      ).not.toBeInTheDocument();
    });

    it('Retry remounts the side panels once the cause is gone', async () => {
      shellRegionFailure.aiChat = true;
      useUIStore.setState({ aiAssistantOpen: true });
      renderShell('/contacts');
      await screen.findByTestId('shell-region-error-side-panels');

      shellRegionFailure.aiChat = false;
      fireEvent.click(screen.getByTestId('shell-region-retry-side-panels'));

      expect(await screen.findByTestId('mock-ai-chat')).toBeInTheDocument();
      expect(
        screen.queryByTestId('shell-region-error-side-panels')
      ).not.toBeInTheDocument();
    });

    it('shows a compact fallback in the top-bar slot when the top bar throws; rail, content and panels keep working', async () => {
      shellRegionFailure.topBar = true;
      useUIStore.setState({ aiAssistantOpen: true });
      renderShell('/contacts');

      const fallback = await screen.findByTestId('shell-region-error-top-bar');
      expect(fallback).toHaveTextContent(REGION_FAILED);
      expect(fallback).toHaveTextContent('Try Again');
      expect(screen.queryByTestId('mock-topbar')).not.toBeInTheDocument();
      expect(screen.getByTestId('contacts-page')).toBeInTheDocument();
      expect(screen.getByTestId('mock-ai-chat')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('nav-companies'));
      expect(await screen.findByTestId('companies-page')).toBeInTheDocument();
    });

    it('clears a region error on navigation', async () => {
      shellRegionFailure.topBar = true;
      renderShell('/contacts');
      await screen.findByTestId('shell-region-error-top-bar');

      shellRegionFailure.topBar = false;
      fireEvent.click(screen.getByTestId('nav-companies'));

      expect(await screen.findByTestId('mock-topbar')).toBeInTheDocument();
    });

    it('renders no overlays after an overlay throws, keeps the window working, and brings them back on the next navigation', async () => {
      shellRegionFailure.overlay = true;
      renderShell('/contacts');
      await screen.findByTestId('contacts-page');

      await waitFor(() =>
        expect(vi.mocked(logger.error)).toHaveBeenCalledWith(
          'Shell overlays error',
          expect.anything()
        )
      );
      expect(
        screen.queryByTestId('mock-feedback-widget')
      ).not.toBeInTheDocument();
      expect(
        screen.queryByTestId('shell-region-error-overlays')
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(screen.getByTestId('mock-topbar')).toBeInTheDocument();

      shellRegionFailure.overlay = false;
      fireEvent.click(screen.getByTestId('nav-companies'));
      await screen.findByTestId('companies-page');
      await waitForOverlays();
    });
  });

  describe('theme', () => {
    it('gives the top bar the theme Settings writes, through the one AppRoutes state', async () => {
      renderShell('/settings');
      await screen.findByTestId('settings-page');
      expect(screen.getByTestId('mock-topbar')).toHaveAttribute(
        'data-theme-mode',
        'light'
      );

      fireEvent.click(screen.getByTestId('settings-theme-dark'));
      expect(screen.getByTestId('mock-topbar')).toHaveAttribute(
        'data-theme-mode',
        'dark'
      );

      // And the other way round: the top bar's setter reaches Settings.
      fireEvent.click(screen.getByTestId('mock-topbar-theme-light'));
      expect(screen.getByTestId('settings-page')).toHaveAttribute(
        'data-theme-mode',
        'light'
      );
    });
  });

  describe('AI chat panel', () => {
    it('returns focus to the top-bar AI toggle when the panel closes (Story 38.5 AC #6)', async () => {
      renderShell('/contacts');
      await screen.findByTestId('contacts-page');
      const toggle = screen.getByTestId('mock-ai-toggle');

      fireEvent.click(toggle);
      const close = await screen.findByTestId('mock-ai-chat-close');
      close.focus();
      expect(document.activeElement).toBe(close);

      fireEvent.click(close);

      expect(screen.queryByTestId('mock-ai-chat')).not.toBeInTheDocument();
      expect(useUIStore.getState().aiAssistantOpen).toBe(false);
      expect(document.activeElement).toBe(toggle);
    });
  });

  describe('global add modals', () => {
    it('opens the add-company modal with its prefill, and close clears the store flag', async () => {
      useUIStore.setState({
        showGlobalAddCompanyModal: true,
        globalAddCompanyModalInitialData: { name: 'Acme' },
      });
      renderShell('/contacts');

      const modal = await screen.findByTestId('mock-company-modal');
      expect(modal).toHaveAttribute('data-open', 'true');
      expect(
        screen.getByTestId('mock-company-modal-prefill')
      ).toHaveTextContent('Acme');

      fireEvent.click(screen.getByTestId('mock-company-modal-close'));

      expect(useUIStore.getState().showGlobalAddCompanyModal).toBe(false);
      expect(screen.getByTestId('mock-company-modal')).toHaveAttribute(
        'data-open',
        'false'
      );
    });

    it('opens the add-contact modal with its prefill, and close clears the store flag', async () => {
      useUIStore.setState({
        showGlobalAddModal: true,
        globalAddModalInitialData: { firstName: 'Ada' },
      });
      renderShell('/contacts');

      const modal = await screen.findByTestId('mock-contact-modal');
      expect(modal).toHaveAttribute('data-open', 'true');
      expect(
        screen.getByTestId('mock-contact-modal-prefill')
      ).toHaveTextContent('Ada');

      fireEvent.click(screen.getByTestId('mock-contact-modal-close'));

      expect(useUIStore.getState().showGlobalAddModal).toBe(false);
      expect(screen.getByTestId('mock-contact-modal')).toHaveAttribute(
        'data-open',
        'false'
      );
    });
  });

  describe('global contact-create callback', () => {
    it('only closes the modal — FormVariant owns creation, no second create', async () => {
      shellFormCreate.mockClear();
      useUIStore.setState({ showGlobalAddModal: true });
      renderShell('/contacts');

      const submit = await screen.findByTestId('mock-contact-modal-submit');
      const createsBefore = kgCreateCalls();
      fireEvent.click(submit);

      await waitFor(() => {
        expect(useUIStore.getState().showGlobalAddModal).toBe(false);
      });
      expect(
        screen.queryByTestId('mock-contact-modal-submit')
      ).not.toBeInTheDocument();
      expect(dataService.query).not.toHaveBeenCalled();
      // One create per submit: the form's own, and no other path (86.5).
      expect(shellFormCreate).toHaveBeenCalledTimes(1);
      expect(kgCreateCalls()).toEqual(createsBefore);
    });
  });
});
