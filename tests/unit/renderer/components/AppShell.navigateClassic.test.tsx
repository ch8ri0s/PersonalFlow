// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.9 — one way out of Graph mode, in the shell as `AppRoutes` mounts
 * it (the shared `helpers/modeSwitchHarness`, with AppRoutes' router
 * registration) over the real uiStore.
 *
 * - No stale page: `navigateClassic(path)` from Graph mode lands the router
 *   on `path` before the slot switches to Classic, so the page at the
 *   previous URL never mounts — only the destination does.
 * - Pagination (AR16): in Classic mode, opening Settings through a
 *   `navigateClassic` caller (the command palette's Settings command) and
 *   coming back keeps the contacts page index.
 * - From a shell-less route under a stored Graph mode (the OAuth callback,
 *   onboarding) nothing is deferred: it leaves Graph mode first, so the
 *   shell mounts straight into Classic — no Graph slot, rail or canvas ever
 *   mounts.
 */
import { renderModeSwitchHarness } from './helpers/modeSwitchHarness';
import { shellMounts, resetShellMounts } from './helpers/shellStubs';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

// The palette logic's data hooks, with stable references so its effects do
// not loop; nothing here searches.
const paletteData = vi.hoisted(() => ({
  search: {
    results: [],
    isSearching: false,
    setSearchQuery: () => undefined,
    clearSearch: () => undefined,
    hasSearched: false,
  },
  history: { recentEntries: [], refresh: () => undefined },
}));
vi.mock(
  '../../../../src/renderer/src/hooks/domain/useContactTextSearch',
  () => ({ useContactTextSearch: () => paletteData.search })
);
vi.mock(
  '../../../../src/renderer/src/hooks/domain/useNavigationHistory',
  () => ({ useNavigationHistory: () => paletteData.history })
);

import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import type { TablePaginationState } from '../../../../src/renderer/src/stores/uiStore';
import { initialGraphMode } from '../../../../src/renderer/src/stores/ui/graphSlice';
import {
  COMMANDS,
  useCommandPaletteLogic,
} from '../../../../src/renderer/src/components/CommandPalette/useCommandPaletteLogic';
import { resetShellState } from './helpers/shellStore';
import { AppShell } from '../../../../src/renderer/src/layout/AppShell';
import { useClassicRouterRegistration } from '../../../../src/renderer/src/layout/useClassicRouterRegistration';

const CONTACTS_PAGE_5: TablePaginationState = {
  pageIndex: 5,
  pageSize: 50,
  sort: { field: 'last_name', direction: 'asc' },
};

/** Mount count per page, and the pathname each mount saw. */
const pageMounts: Record<string, string[]> = {};

/** A page that records its mounts and shows the contacts page index. */
const PageProbe: React.FC<{ name: string }> = ({ name }) => {
  const { pathname } = useLocation();
  const contactsPageIndex = useUIStore(
    (state) => state.paginationState.contacts.pageIndex
  );
  React.useEffect(() => {
    (pageMounts[name] ??= []).push(pathname);
    // Mount only: a remount, not a re-render, is what counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div
      data-testid={`${name}-page`}
      data-pathname={pathname}
      data-contacts-page-index={contactsPageIndex}
    />
  );
};

/** The command palette's Settings command — a `navigateClassic` caller. */
const PaletteSettingsCommand: React.FC = () => {
  const { handleSelectCommand } = useCommandPaletteLogic(
    false,
    () => undefined
  );
  const settings = COMMANDS.find((command) => command.id === 'settings')!;
  return (
    <button
      type="button"
      data-testid="palette-settings"
      onClick={() => handleSelectCommand(settings)}
    >
      settings
    </button>
  );
};

const renderShellAt = (path: string) =>
  renderModeSwitchHarness(
    path,
    <>
      <Route
        path="/contacts"
        element={
          <>
            <PageProbe name="contacts" />
            <PaletteSettingsCommand />
          </>
        }
      />
      <Route path="/companies" element={<PageProbe name="companies" />} />
      <Route path="/settings" element={<PageProbe name="settings" />} />
    </>
  );

const state = () => useUIStore.getState();

describe('AppShell — navigateClassic, the one way out of Graph mode (Story 86.9)', () => {
  beforeEach(() => {
    for (const name of Object.keys(pageMounts)) delete pageMounts[name];
    resetShellState({ graphMode: initialGraphMode });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('no stale page: Graph at /companies, navigateClassic("/contacts") mounts only Contacts', async () => {
    useUIStore.setState({
      viewMode: 'graph',
      graphMode: { ...initialGraphMode, nodeDetailOpen: true },
    });
    renderShellAt('/companies');
    await screen.findByTestId('mock-graph-canvas');

    act(() => state().navigateClassic('/contacts'));

    const page = await screen.findByTestId('contacts-page');
    expect(page).toHaveAttribute('data-pathname', '/contacts');
    expect(state().viewMode).toBe('classic');
    expect(state().graphMode.nodeDetailOpen).toBe(false);
    expect(pageMounts).toEqual({ contacts: ['/contacts'] });
    expect(screen.queryByTestId('companies-page')).not.toBeInTheDocument();
    expect(screen.queryByTestId('mock-graph-canvas')).not.toBeInTheDocument();
  });

  it('to the URL it is already on: still lands in Classic, the page mounted once', async () => {
    useUIStore.setState({ viewMode: 'graph' });
    renderShellAt('/companies');
    await screen.findByTestId('mock-graph-canvas');

    // A new navigation even to the same path: the router reports it.
    act(() => state().navigateClassic('/companies'));

    expect(await screen.findByTestId('companies-page')).toHaveAttribute(
      'data-pathname',
      '/companies'
    );
    expect(state().viewMode).toBe('classic');
    expect(pageMounts).toEqual({ companies: ['/companies'] });
  });

  it('page 5 kept: Classic contacts page 5 → Settings through the palette → back to /contacts', async () => {
    useUIStore.setState({
      paginationState: {
        contacts: CONTACTS_PAGE_5,
        companies: { pageIndex: 2, pageSize: 20, sort: null },
      },
    });
    renderShellAt('/contacts');
    await screen.findByTestId('contacts-page');

    fireEvent.click(screen.getByTestId('palette-settings'));
    expect(await screen.findByTestId('settings-page')).toHaveAttribute(
      'data-pathname',
      '/settings'
    );
    expect(state().paginationState.contacts).toEqual(CONTACTS_PAGE_5);

    // Back through the Classic sidebar's contacts link.
    fireEvent.click(screen.getByTestId('nav-contacts'));

    const page = await screen.findByTestId('contacts-page');
    expect(page).toHaveAttribute('data-contacts-page-index', '5');
    expect(state().paginationState.contacts).toEqual(CONTACTS_PAGE_5);
    expect(state().paginationState.companies.pageIndex).toBe(2);
    expect(state().viewMode).toBe('classic');
  });
});

/** A shell-less page that finishes through `navigateClassic(path)`. */
const ShellLessExit: React.FC<{ to: string }> = ({ to }) => (
  <button
    type="button"
    data-testid="shell-less-exit"
    onClick={() => useUIStore.getState().navigateClassic(to)}
  >
    done
  </button>
);

/**
 * AppRoutes' shape: the shell-less routes beside the one shell layout route,
 * with the router registration above both.
 */
const ShellLessHarness: React.FC = () => {
  useClassicRouterRegistration();
  return (
    <Routes>
      <Route
        path="/oauth/callback"
        element={<ShellLessExit to="/settings" />}
      />
      <Route path="/welcome" element={<ShellLessExit to="/dashboard" />} />
      <Route
        element={<AppShell themeMode="light" setThemeMode={() => undefined} />}
      >
        <Route path="/settings" element={<PageProbe name="settings" />} />
        <Route path="/dashboard" element={<PageProbe name="dashboard" />} />
      </Route>
    </Routes>
  );
};

/** Graph-mode content: the slot, the Graph rail, the canvas. */
const GRAPH_CONTENT_SELECTOR =
  '[data-slot-mode="graph"], [data-testid="graph-sidebar"], [data-testid="mock-graph-canvas"]';

describe('AppShell — navigateClassic from a shell-less route under a stored Graph mode (Story 86.9)', () => {
  let graphContentSeen: string[];
  let observer: MutationObserver;

  beforeEach(() => {
    for (const name of Object.keys(pageMounts)) delete pageMounts[name];
    resetShellMounts();
    resetShellState({ viewMode: 'graph', graphMode: initialGraphMode });
    // Records any Graph content added to the DOM, even for one commit.
    graphContentSeen = [];
    observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          const matches = [
            ...(node.matches(GRAPH_CONTENT_SELECTOR) ? [node] : []),
            ...node.querySelectorAll(GRAPH_CONTENT_SELECTOR),
          ];
          for (const match of matches) {
            graphContentSeen.push(match.outerHTML.slice(0, 60));
          }
        }
      }
    });
    observer.observe(document.body, { childList: true, subtree: true });
  });

  afterEach(() => {
    observer.disconnect();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it.each([
    ['the OAuth callback', '/oauth/callback', 'settings', '/settings'],
    ['onboarding', '/welcome', 'dashboard', '/dashboard'],
  ])(
    '%s exit (%s) mounts the shell straight into Classic',
    async (_name, from, page, to) => {
      render(
        <MemoryRouter initialEntries={[from]}>
          <ShellLessHarness />
        </MemoryRouter>
      );
      fireEvent.click(await screen.findByTestId('shell-less-exit'));

      expect(await screen.findByTestId(`${page}-page`)).toHaveAttribute(
        'data-pathname',
        to
      );
      expect(state().viewMode).toBe('classic');
      expect(screen.getByTestId('classic-sidebar')).toBeInTheDocument();
      // Let any queued mutation records and mount effects arrive.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(graphContentSeen).toEqual([]);
      expect(shellMounts.graphCanvas).toBeUndefined();
      expect(shellMounts.graphSidebar).toBeUndefined();
      expect(pageMounts).toEqual({ [page]: [to] });
    }
  );
});
