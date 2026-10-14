// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 86.4 — shell-owned shortcuts and page context.
 *
 * Mounts the shell the way `AppRoutes` does (`AppShell` as the pathless
 * layout route, in both view modes since Story 86.7 — the shared
 * `helpers/modeSwitchHarness`) and drives the real uiStore:
 *
 * - exactly one shell `keydown` listener exists, in either mode and across a
 *   switch: one ⌘K press toggles the palette once;
 * - ⌘K / ⌘⇧A fire from text fields, and not for a key content consumed;
 * - the AI panel and the rail get their page context from `useShellContext`
 *   (Graph mode: `graph` and the selected node);
 * - rail and view-mode-toggle navigation never move focus.
 *
 * The chrome children are the shared stubs from `helpers/shellStubs`.
 */
import { renderModeSwitchHarness } from './helpers/modeSwitchHarness';
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, act } from '@testing-library/react';
import { Route } from 'react-router-dom';
import '@testing-library/jest-dom';

import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import { initialGraphMode } from '../../../../src/renderer/src/stores/ui/graphSlice';

/** A page with text fields, and one that consumes ⌘K itself. */
const ContactsPage: React.FC = () => (
  <div data-testid="contacts-page">
    <input data-testid="page-input" />
    <textarea data-testid="page-textarea" />
    <div
      data-testid="page-consumer"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'k') event.preventDefault();
      }}
    />
  </div>
);

/** The Classic pages the shell renders. */
const classicRoutes = (
  <>
    <Route path="/" element={<div data-testid="home-page" />} />
    <Route path="/contacts" element={<ContactsPage />} />
    <Route path="/contacts/:id" element={<div data-testid="contact-page" />} />
    <Route path="/companies" element={<div data-testid="companies-page" />} />
  </>
);

const renderHarness = (initialPath: string) =>
  renderModeSwitchHarness(initialPath, classicRoutes);

const press = (target: Element | Window, init: KeyboardEventInit) =>
  fireEvent.keyDown(target, init);
const cmdK = (target: Element | Window = window) =>
  press(target, { key: 'k', metaKey: true });
const cmdShiftA = (target: Element | Window = window) =>
  press(target, { key: 'A', metaKey: true, shiftKey: true });

const paletteOpen = () => useUIStore.getState().commandPaletteOpen;

const keydownListenerCount = (spy: ReturnType<typeof vi.spyOn>) =>
  spy.mock.calls.filter(([type]) => type === 'keydown').length;

describe('Shell shortcuts and page context (Story 86.4)', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({
      viewMode: 'classic',
      lastClassicRoute: '/contacts',
      sidebarMode: 'pinned',
      aiAssistantOpen: false,
      drawerOpen: false,
      commandPaletteOpen: false,
      modalCount: 0,
      showGlobalAddModal: false,
      showGlobalAddCompanyModal: false,
      graphMode: initialGraphMode,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  describe('one listener', () => {
    it('AppShell registers exactly one window keydown listener', async () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      renderHarness('/contacts');
      await screen.findByTestId('contacts-page');
      await screen.findByTestId('mock-command-palette');

      expect(keydownListenerCount(addSpy)).toBe(1);
    });

    it('AppShell in Graph mode registers exactly one window keydown listener', async () => {
      useUIStore.setState({ viewMode: 'graph' });
      const addSpy = vi.spyOn(window, 'addEventListener');
      renderHarness('/contacts');
      await screen.findByTestId('mock-graph-canvas');
      await screen.findByTestId('mock-command-palette');

      expect(keydownListenerCount(addSpy)).toBe(1);
    });

    it('keeps the one listener across a switch to Graph mode and back', async () => {
      const addSpy = vi.spyOn(window, 'addEventListener');
      const removeSpy = vi.spyOn(window, 'removeEventListener');
      renderHarness('/contacts');
      await screen.findByTestId('contacts-page');

      fireEvent.click(screen.getByTestId('view-mode-graph'));
      await screen.findByTestId('mock-graph-canvas');
      fireEvent.click(screen.getByTestId('view-mode-classic'));
      await screen.findByTestId('contacts-page');

      expect(keydownListenerCount(addSpy)).toBe(1);
      expect(keydownListenerCount(removeSpy)).toBe(0);
    });

    it('one ⌘K press toggles the palette once in Classic, in Graph mode and back', async () => {
      renderHarness('/contacts');
      await screen.findByTestId('contacts-page');

      cmdK();
      expect(paletteOpen()).toBe(true);
      cmdK();
      expect(paletteOpen()).toBe(false);

      fireEvent.click(screen.getByTestId('view-mode-graph'));
      expect(
        await screen.findByTestId('mock-graph-canvas')
      ).toBeInTheDocument();
      cmdK();
      expect(paletteOpen()).toBe(true);
      expect(await screen.findByTestId('mock-command-palette')).toHaveAttribute(
        'data-open',
        'true'
      );
      cmdK();
      expect(paletteOpen()).toBe(false);

      fireEvent.click(screen.getByTestId('view-mode-classic'));
      await screen.findByTestId('contacts-page');
      cmdK();
      expect(paletteOpen()).toBe(true);
    });

    it('one ⌘⇧A press toggles the AI panel once in either mode', async () => {
      renderHarness('/contacts');
      await screen.findByTestId('contacts-page');

      cmdShiftA();
      expect(await screen.findByTestId('mock-ai-chat')).toBeInTheDocument();

      fireEvent.click(screen.getByTestId('view-mode-graph'));
      await screen.findByTestId('mock-graph-canvas');
      cmdShiftA();
      expect(useUIStore.getState().aiAssistantOpen).toBe(false);
      expect(screen.queryByTestId('mock-ai-chat')).not.toBeInTheDocument();
    });
  });

  describe('from any target', () => {
    it('⌘K in a text input opens the palette and prevents default', async () => {
      renderHarness('/contacts');
      const input = await screen.findByTestId('page-input');
      input.focus();

      const notCanceled = cmdK(input);

      expect(notCanceled).toBe(false);
      expect(paletteOpen()).toBe(true);
      expect(screen.getByTestId('mock-command-palette')).toHaveAttribute(
        'data-open',
        'true'
      );
    });

    it('⌘⇧A in a textarea toggles the AI panel', async () => {
      renderHarness('/contacts');
      const textarea = await screen.findByTestId('page-textarea');
      textarea.focus();

      cmdShiftA(textarea);

      expect(await screen.findByTestId('mock-ai-chat')).toBeInTheDocument();
    });

    it('a ⌘K the page content consumed does not toggle the palette', async () => {
      renderHarness('/contacts');
      const consumer = await screen.findByTestId('page-consumer');

      cmdK(consumer);

      expect(paletteOpen()).toBe(false);
    });
  });

  describe('page context', () => {
    it('Classic /contacts/42: AI panel on contact-detail for 42, rail on /contacts', async () => {
      useUIStore.setState({ aiAssistantOpen: true });
      renderHarness('/contacts/42');
      await screen.findByTestId('contact-page');

      const chat = screen.getByTestId('mock-ai-chat');
      expect(chat).toHaveAttribute('data-current-page', 'contact-detail');
      expect(chat).toHaveAttribute('data-entity-id', '42');
      expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
        'data-active-nav-route',
        '/contacts'
      );
    });

    it('Classic /: no active nav route, dashboard page, no entity', async () => {
      useUIStore.setState({ aiAssistantOpen: true });
      renderHarness('/');
      await screen.findByTestId('home-page');

      const chat = screen.getByTestId('mock-ai-chat');
      expect(chat).toHaveAttribute('data-current-page', 'dashboard');
      expect(chat).toHaveAttribute('data-entity-id', '');
      expect(screen.getByTestId('classic-sidebar')).toHaveAttribute(
        'data-active-nav-route',
        'null'
      );
    });

    it('Graph mode with contact node n7 open on /contacts/42: AI panel on graph, targeting n7', async () => {
      useUIStore.setState({ viewMode: 'graph', aiAssistantOpen: true });
      useUIStore.getState().openNodeDetail('n7', 'Ada Lovelace', 'Contact');
      renderHarness('/contacts/42');

      const chat = await screen.findByTestId('mock-ai-chat');
      expect(chat).toHaveAttribute('data-current-page', 'graph');
      expect(chat).toHaveAttribute('data-entity-id', 'n7');
    });

    it('Graph mode with an organization node open: AI panel on graph, no target (enrichment is contact-only)', async () => {
      useUIStore.setState({ viewMode: 'graph', aiAssistantOpen: true });
      useUIStore.getState().openNodeDetail('o1', 'Acme', 'Company');
      renderHarness('/contacts/42');

      const chat = await screen.findByTestId('mock-ai-chat');
      expect(chat).toHaveAttribute('data-current-page', 'graph');
      expect(chat).toHaveAttribute('data-entity-id', '');
    });

    it('Graph mode after the node detail closes: no target', async () => {
      useUIStore.setState({ viewMode: 'graph', aiAssistantOpen: true });
      useUIStore.getState().openNodeDetail('n7', 'Ada Lovelace', 'Contact');
      renderHarness('/contacts/42');
      expect(await screen.findByTestId('mock-ai-chat')).toHaveAttribute(
        'data-entity-id',
        'n7'
      );

      act(() => {
        useUIStore.getState().closeNodeDetail();
      });

      expect(screen.getByTestId('mock-ai-chat')).toHaveAttribute(
        'data-entity-id',
        ''
      );
    });

    it('Graph mode with no node selected: AI panel on graph, no entity from the pathname', async () => {
      useUIStore.setState({ viewMode: 'graph', aiAssistantOpen: true });
      renderHarness('/contacts/42');

      const chat = await screen.findByTestId('mock-ai-chat');
      expect(chat).toHaveAttribute('data-current-page', 'graph');
      expect(chat).toHaveAttribute('data-entity-id', '');
    });
  });

  describe('focus', () => {
    it('a rail click navigates and leaves focus on the clicked item', async () => {
      renderHarness('/contacts');
      await screen.findByTestId('contacts-page');
      const companies = screen.getByTestId('nav-companies');
      companies.focus();

      fireEvent.click(companies);

      expect(await screen.findByTestId('companies-page')).toBeInTheDocument();
      expect(document.activeElement).toBe(companies);
    });

    it('the view-mode toggle back to Classic does not move focus to #shell-main', async () => {
      useUIStore.setState({ viewMode: 'graph' });
      renderHarness('/contacts');
      await screen.findByTestId('mock-graph-canvas');

      fireEvent.click(screen.getByTestId('view-mode-classic'));
      await screen.findByTestId('contacts-page');

      expect(document.activeElement).not.toBe(
        document.getElementById('shell-main')
      );
    });
  });
});
