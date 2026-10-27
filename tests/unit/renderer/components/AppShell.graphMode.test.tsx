// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.7 — Graph mode inside the same shell.
 *
 * `AppShell` renders in both view modes; a switch swaps the rail frame's
 * content and the content slot's, and nothing else. Mounts the shell the way
 * `AppRoutes` does (the shared `helpers/modeSwitchHarness`) with the shared
 * `helpers/shellStubs` chrome, and drives the real uiStore:
 *
 * - the Graph slot: `data-slot-mode="graph"`, unpadded and `relative` (the
 *   load-error panel is positioned inside it), holding the lazy canvas; no
 *   Classic page, no drawer; the top-bar command pill shows (Story 87.9);
 * - a Classic → Graph → Classic round trip keeps the top bar, the rail
 *   frame, `<main>`, the AI panel (and its typed draft) and the overlays
 *   mounted once — only the rail content remounts — and the URL where it
 *   was; a switch onto a still-loading page unmounts the graph at once;
 * - a Graph rail that throws is caught by the rail boundary, with the chrome
 *   usable and Back to Classic;
 * - one create per submit from the global add-contact modal in Graph mode
 *   (Story 86.5's pin, moved here from the deleted `GraphLayout`).
 */
import { renderModeSwitchHarness } from './helpers/modeSwitchHarness';
import {
  shellMounts,
  resetShellMounts,
  shellFormCreate,
  shellRailFailure,
  kgCreateCalls,
} from './helpers/shellStubs';
import { resetShellState } from './helpers/shellStore';
import React, { lazy } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import { dataService } from '../../../../src/renderer/src/services/UnifiedDataService';

const pageMounts = { count: 0 };

/** The Classic page, with the pathname it rendered at. */
const ContactsPage: React.FC = () => {
  const { pathname } = useLocation();
  React.useEffect(() => {
    pageMounts.count += 1;
  }, []);
  return <div data-testid="contacts-page" data-pathname={pathname} />;
};

/** A lazy page that never finishes loading. */
const PendingPage = lazy(
  () => new Promise<{ default: React.FC }>(() => undefined)
);

const renderShellAt = (path: string) =>
  renderModeSwitchHarness(
    path,
    <>
      <Route path="/contacts" element={<ContactsPage />} />
      <Route path="/pending" element={<PendingPage />} />
    </>
  );

const getMain = () => screen.getByRole('main');
const slotOf = (mode: 'classic' | 'graph') =>
  getMain().querySelector(`[data-slot-mode="${mode}"]`);

/** Waits for the lazy overlays (palette, modals, widgets) to resolve. */
const waitForOverlays = async () => {
  await screen.findByTestId('mock-command-palette');
  await screen.findByTestId('mock-feedback-widget');
  await screen.findByTestId('mock-update-notification');
  await screen.findByTestId('mock-company-modal');
  await screen.findByTestId('mock-contact-modal');
};

describe('AppShell in Graph mode (Story 86.7)', () => {
  beforeEach(() => {
    resetShellMounts();
    pageMounts.count = 0;
    shellFormCreate.mockClear();
    vi.mocked(dataService.query).mockReset();
    resetShellState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('the Graph slot', () => {
    it('renders the canvas in an unpadded, relative data-slot-mode="graph" slot, with no Classic page and the top-bar pill still shown', async () => {
      useUIStore.setState({ viewMode: 'graph' });
      renderShellAt('/contacts');

      const canvas = await screen.findByTestId('mock-graph-canvas');
      const slot = slotOf('graph');
      expect(slot).not.toBeNull();
      expect(slot).toContainElement(canvas);
      expect(slot).not.toHaveClass('p-4');
      // The canvas-load-error panel is `absolute inset-0`: positioned inside
      // the slot, it never covers the chrome.
      expect(slot).toHaveClass('relative', 'flex-1', 'min-h-0');
      expect(slotOf('classic')).toBeNull();
      expect(getMain()).toHaveAttribute('id', 'shell-main');
      expect(screen.getAllByRole('main')).toHaveLength(1);

      expect(screen.queryByTestId('contacts-page')).not.toBeInTheDocument();
      expect(pageMounts.count).toBe(0);
      // Story 87.9 (UX-DR84 overridden): the pill shows in Graph mode too,
      // in the top bar, and opens the same palette.
      const pill = screen.getByTestId('topbar-command-pill');
      expect(getMain()).not.toContainElement(pill);
      fireEvent.click(pill);
      expect(useUIStore.getState().commandPaletteOpen).toBe(true);
    });

    it('renders the top bar, the Graph rail in the sidebar frame and the overlays around it', async () => {
      useUIStore.setState({ viewMode: 'graph' });
      renderShellAt('/contacts');
      await waitForOverlays();

      expect(screen.getByTestId('sidebar')).toContainElement(
        await screen.findByTestId('graph-sidebar')
      );
      // Graph mode (until 87.10): the frame shows the rail content alone.
      expect(screen.queryByTestId('sidebar-brand')).not.toBeInTheDocument();
      expect(screen.queryByTestId('mock-rail-footer')).not.toBeInTheDocument();
      expect(screen.getByTestId('mock-topbar')).toBeInTheDocument();
      expect(screen.queryByTestId('classic-sidebar')).not.toBeInTheDocument();
    });

    it('shows a drawer opened in Classic beside Classic pages only', async () => {
      useUIStore.setState({ drawerOpen: true });
      renderShellAt('/contacts');
      expect(await screen.findByTestId('mock-drawer')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('view-mode-graph'));
      await screen.findByTestId('mock-graph-canvas');
      expect(screen.queryByTestId('mock-drawer')).not.toBeInTheDocument();
      expect(useUIStore.getState().drawerOpen).toBe(true);

      fireEvent.click(screen.getByTestId('view-mode-classic'));
      expect(await screen.findByTestId('mock-drawer')).toBeInTheDocument();
    });
  });

  describe('a mode round trip keeps the chrome', () => {
    it('mounts the top bar, the sidebar frame, <main>, the AI panel and the overlays once, keeps the chat draft, and remounts only the rail content', async () => {
      useUIStore.setState({ aiAssistantOpen: true });
      renderShellAt('/contacts');
      await waitForOverlays();
      await screen.findByTestId('contacts-page');
      const main = getMain();
      const frame = screen.getByTestId('sidebar');
      const draft =
        screen.getByTestId<HTMLTextAreaElement>('mock-ai-chat-draft');
      fireEvent.change(draft, { target: { value: 'Who works at Acme?' } });

      fireEvent.click(screen.getByTestId('view-mode-graph'));
      await screen.findByTestId('mock-graph-canvas');
      await screen.findByTestId('graph-sidebar');
      expect(screen.getByTestId('sidebar')).toBe(frame);
      expect(
        screen.getByTestId<HTMLTextAreaElement>('mock-ai-chat-draft')
      ).toBe(draft);

      fireEvent.click(screen.getByTestId('view-mode-classic'));
      await screen.findByTestId('contacts-page');

      expect(getMain()).toBe(main);
      expect(screen.getByTestId('sidebar')).toBe(frame);
      expect(frame).toContainElement(screen.getByTestId('classic-sidebar'));
      expect(screen.getByTestId('mock-ai-chat-draft')).toBe(draft);
      expect(draft.value).toBe('Who works at Acme?');
      for (const name of [
        'topBar',
        'aiChat',
        'commandPalette',
        'feedbackWidget',
        'updateNotification',
        'contactModal',
        'companyModal',
      ]) {
        expect(shellMounts[name], name).toBe(1);
      }
      // The rail content swaps with the mode: Classic, Graph, Classic again.
      expect(shellMounts.sidebar).toBe(2);
      expect(shellMounts.graphSidebar).toBe(1);
    });

    it('keeps the URL: Graph mode shows the canvas over /contacts, and Classic returns to it', async () => {
      renderShellAt('/contacts');
      await screen.findByTestId('contacts-page');

      fireEvent.click(screen.getByTestId('view-mode-graph'));
      await screen.findByTestId('mock-graph-canvas');
      expect(useUIStore.getState().viewMode).toBe('graph');

      fireEvent.click(screen.getByTestId('view-mode-classic'));

      expect(await screen.findByTestId('contacts-page')).toHaveAttribute(
        'data-pathname',
        '/contacts'
      );
      expect(useUIStore.getState().viewMode).toBe('classic');
      expect(slotOf('classic')).toHaveClass('p-4');
      expect(screen.getByTestId('topbar-command-pill')).toBeInTheDocument();
      expect(getMain()).not.toContainElement(
        screen.getByTestId('topbar-command-pill')
      );
    });

    it('unmounts the graph at once when switching to a page that is still loading', async () => {
      useUIStore.setState({ viewMode: 'graph' });
      renderShellAt('/pending');
      await screen.findByTestId('mock-graph-canvas');

      fireEvent.click(screen.getByTestId('view-mode-classic'));

      // Not kept mounted and hidden behind the spinner: gone.
      expect(screen.queryByTestId('mock-graph-canvas')).not.toBeInTheDocument();
      expect(slotOf('graph')).toBeNull();
      expect(slotOf('classic')).toContainElement(
        screen.getByTestId('shell-slot-loading')
      );
    });
  });

  describe('a Graph rail that throws', () => {
    it('is caught by the rail boundary inside the sidebar frame nav; the chrome stays, and Back to Classic returns to the Classic rail', async () => {
      shellRailFailure.graph = true;
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      useUIStore.setState({ viewMode: 'graph' });
      renderShellAt('/contacts');

      const fallback = await screen.findByTestId('shell-rail-error');
      expect(screen.getByRole('navigation')).toContainElement(fallback);
      expect(screen.getByTestId('sidebar')).toContainElement(fallback);
      expect(screen.getByTestId('mock-topbar')).toBeInTheDocument();
      expect(getMain()).toContainElement(
        await screen.findByTestId('mock-graph-canvas')
      );

      fireEvent.click(screen.getByTestId('shell-rail-back-to-classic'));

      expect(await screen.findByTestId('contacts-page')).toBeInTheDocument();
      expect(useUIStore.getState().viewMode).toBe('classic');
      expect(screen.getByTestId('classic-sidebar')).toBeInTheDocument();
      expect(screen.queryByTestId('shell-rail-error')).not.toBeInTheDocument();
    });
  });

  describe('global contact-create callback in Graph mode (Story 86.5)', () => {
    it('creates once, through the form, and only closes the modal', async () => {
      useUIStore.setState({ viewMode: 'graph', showGlobalAddModal: true });
      renderShellAt('/contacts');

      const submit = await screen.findByTestId('mock-contact-modal-submit');
      const createsBefore = kgCreateCalls();
      fireEvent.click(submit);

      await waitFor(() => {
        expect(useUIStore.getState().showGlobalAddModal).toBe(false);
      });
      expect(screen.getByTestId('mock-contact-modal')).toHaveAttribute(
        'data-open',
        'false'
      );
      expect(shellFormCreate).toHaveBeenCalledTimes(1);
      expect(dataService.query).not.toHaveBeenCalled();
      expect(kgCreateCalls()).toEqual(createsBefore);
      expect(shellMounts.contactModal).toBe(1);
    });
  });
});
