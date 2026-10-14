// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Command palette close focus (Story 86.4, AD-113, NFR-A4).
 *
 * - A selection that navigates (an entity, a navigation command) moves focus
 *   to `#shell-main`; without `#shell-main` Radix's default applies.
 * - Escape returns focus to the trigger (or the field ⌘K was pressed in).
 * - A create command that opens a modal leaves focus in that modal.
 * - A result picked in Graph mode opens its page in Classic mode, through
 *   `navigateClassic` (Story 86.9, AD-116), and still moves focus to
 *   `#shell-main`.
 *
 * The real palette, Radix dialog, router and uiStore are exercised — with
 * AppRoutes' router registration, which `navigateClassic` navigates through;
 * only the search and history data hooks are stubbed (with stable
 * references, so the palette's effects do not loop).
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  renderHook,
} from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import '@testing-library/jest-dom';

const stubs = vi.hoisted(() => ({
  search: {
    results: [],
    isSearching: false,
    setSearchQuery: () => undefined,
    clearSearch: () => undefined,
    hasSearched: false,
  },
  history: {
    recentEntries: [] as unknown[],
    frequentEntries: [],
    isLoading: false,
    error: null,
    fetchRecent: () => undefined,
    refresh: () => undefined,
  },
}));

vi.mock(
  '../../../../src/renderer/src/hooks/domain/useContactTextSearch',
  () => ({ useContactTextSearch: () => stubs.search })
);
vi.mock(
  '../../../../src/renderer/src/hooks/domain/useNavigationHistory',
  () => ({ useNavigationHistory: () => stubs.history })
);

import { CommandPalette } from '../../../../src/renderer/src/components/CommandPalette/CommandPalette';
import { usePaletteCloseFocus } from '../../../../src/renderer/src/components/CommandPalette/usePaletteCloseFocus';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../../../src/renderer/src/ui/shadcn/dialog';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';
import { initialGraphMode } from '../../../../src/renderer/src/stores/ui/graphSlice';
import { useShellShortcuts } from '../../../../src/renderer/src/hooks/ui/useShellShortcuts';
import { useClassicRouterRegistration } from '../../../../src/renderer/src/layout/useClassicRouterRegistration';

/** Blurs of the modal's field — a stolen-then-trapped focus shows up here. */
const modalFieldBlurs = { count: 0 };

const LocationProbe: React.FC = () => {
  const { pathname } = useLocation();
  return <div data-testid="location" data-pathname={pathname} />;
};

/** The global add-contact modal, as a real Radix dialog that takes focus. */
const AddContactModal: React.FC = () => {
  const open = useUIStore((state) => state.showGlobalAddModal);
  const setOpen = useUIStore((state) => state.setShowGlobalAddModal);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogTitle>add</DialogTitle>
        <DialogDescription>add a contact</DialogDescription>
        <input
          data-testid="modal-field"
          onBlur={() => {
            modalFieldBlurs.count += 1;
          }}
        />
      </DialogContent>
    </Dialog>
  );
};

/** Mirrors the shell: the trigger inside `<main id="shell-main">`. */
const Harness: React.FC<{ withMain: boolean }> = ({ withMain }) => {
  useClassicRouterRegistration();
  const open = useUIStore((state) => state.commandPaletteOpen);
  const setOpen = useUIStore((state) => state.setCommandPaletteOpen);
  const content = (
    <>
      <button type="button" data-testid="trigger" onClick={() => setOpen(true)}>
        open
      </button>
      <input data-testid="page-field" />
      <Routes>
        <Route path="*" element={<LocationProbe />} />
      </Routes>
    </>
  );
  return (
    <>
      {withMain ? (
        <main id="shell-main" tabIndex={-1} data-testid="shell-main">
          {content}
        </main>
      ) : (
        <div data-testid="graph-slot">{content}</div>
      )}
      <CommandPalette open={open} onOpenChange={setOpen} />
      <AddContactModal />
    </>
  );
};

const renderHarness = ({ withMain = true } = {}) =>
  render(
    <MemoryRouter initialEntries={['/dashboard']}>
      <Harness withMain={withMain} />
    </MemoryRouter>
  );

/** Opens the palette from the trigger, as a click does. */
const openFromTrigger = async () => {
  const trigger = screen.getByTestId('trigger');
  trigger.focus();
  fireEvent.click(trigger);
  const input = await screen.findByTestId('command-palette-input');
  await waitFor(() => expect(document.activeElement).toBe(input));
  return input;
};

const typeCommandMode = (input: HTMLElement) =>
  fireEvent.change(input, { target: { value: '/' } });

const waitForPaletteClosed = () =>
  waitFor(() =>
    expect(screen.queryByTestId('command-palette-input')).toBeNull()
  );

const location = () =>
  screen.getByTestId('location').getAttribute('data-pathname');

const RECENT_CONTACT = {
  entityId: 'c-1',
  entityType: 'Contact',
  entityName: 'Ada Lovelace',
  lastVisited: '2026-10-01T12:00:00Z',
  visitCount: 3,
};

describe('CommandPalette close focus', () => {
  beforeEach(() => {
    stubs.history.recentEntries = [];
    modalFieldBlurs.count = 0;
    useUIStore.setState({
      viewMode: 'classic',
      graphMode: initialGraphMode,
      commandPaletteOpen: false,
      showGlobalAddModal: false,
      modalCount: 0,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Escape returns focus to the trigger', async () => {
    renderHarness();
    const input = await openFromTrigger();

    fireEvent.keyDown(input, { key: 'Escape' });
    await waitForPaletteClosed();

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('trigger'))
    );
    expect(location()).toBe('/dashboard');
  });

  it('Escape after ⌘K in a page field returns focus to that field', async () => {
    renderHarness();
    const field = screen.getByTestId('page-field');
    field.focus();

    // ⌘K writes the same slice the shell's listener toggles.
    useUIStore.getState().setCommandPaletteOpen(true);
    const input = await screen.findByTestId('command-palette-input');
    await waitFor(() => expect(document.activeElement).toBe(input));

    fireEvent.keyDown(input, { key: 'Escape' });
    await waitForPaletteClosed();

    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('a navigation command moves focus to #shell-main', async () => {
    renderHarness();
    const input = await openFromTrigger();
    typeCommandMode(input);

    fireEvent.click(await screen.findByTestId('command-item-contacts'));
    await waitForPaletteClosed();

    expect(location()).toBe('/contacts');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('shell-main'))
    );
  });

  it('selecting an entity moves focus to #shell-main', async () => {
    stubs.history.recentEntries = [RECENT_CONTACT];
    renderHarness();
    await openFromTrigger();

    fireEvent.click(await screen.findByTestId('recent-item-c-1'));
    await waitForPaletteClosed();

    expect(location()).toBe('/contacts/c-1');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('shell-main'))
    );
  });

  it('a result picked in Graph mode opens its page in Classic, resets that table and focuses #shell-main', async () => {
    stubs.history.recentEntries = [RECENT_CONTACT];
    const { companies } = useUIStore.getState().paginationState;
    useUIStore.setState({
      viewMode: 'graph',
      paginationState: {
        contacts: { pageIndex: 5, pageSize: 50, sort: null },
        companies: { ...companies, pageIndex: 3 },
      },
    });
    renderHarness();
    await openFromTrigger();

    fireEvent.click(await screen.findByTestId('recent-item-c-1'));
    await waitForPaletteClosed();

    expect(location()).toBe('/contacts/c-1');
    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(useUIStore.getState().paginationState.contacts).toEqual({
      pageIndex: 0,
      pageSize: 50,
      sort: null,
    });
    expect(useUIStore.getState().paginationState.companies.pageIndex).toBe(3);
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('shell-main'))
    );
  });

  it('a navigation command in Classic leaves the page index alone', async () => {
    const { companies } = useUIStore.getState().paginationState;
    useUIStore.setState({
      paginationState: {
        contacts: { pageIndex: 5, pageSize: 50, sort: null },
        companies,
      },
    });
    renderHarness();
    const input = await openFromTrigger();
    typeCommandMode(input);

    fireEvent.click(await screen.findByTestId('command-item-settings'));
    await waitForPaletteClosed();

    expect(location()).toBe('/settings');
    expect(useUIStore.getState().viewMode).toBe('classic');
    expect(useUIStore.getState().paginationState.contacts.pageIndex).toBe(5);
  });

  it('without #shell-main a navigation keeps Radix’s default', async () => {
    renderHarness({ withMain: false });
    const input = await openFromTrigger();
    typeCommandMode(input);

    fireEvent.click(await screen.findByTestId('command-item-settings'));
    await waitForPaletteClosed();
    // Let the focus scope's unmount auto-focus run.
    await new Promise((resolve) => setTimeout(resolve, 10));

    expect(location()).toBe('/settings');
    expect(document.getElementById('shell-main')).toBeNull();
    // Not returned to the trigger: a navigating close never does that.
    expect(document.activeElement).not.toBe(screen.getByTestId('trigger'));
    expect(document.activeElement).toBe(document.body);
  });

  it('a create command leaves focus in the modal it opens', async () => {
    renderHarness();
    const input = await openFromTrigger();
    typeCommandMode(input);

    fireEvent.click(await screen.findByTestId('command-item-create-contact'));
    await waitForPaletteClosed();

    const modalField = await screen.findByTestId('modal-field');
    await waitFor(() => expect(document.activeElement).toBe(modalField));
    // The palette's close focus has run (it is queued behind the unmount)
    // and did not pull focus out of the modal, not even for a moment.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(document.activeElement).toBe(modalField);
    expect(modalFieldBlurs.count).toBe(0);
    expect(location()).toBe('/dashboard');
  });
});

/** The shell's one shortcut listener, mounted beside the real palette. */
const ShellShortcuts: React.FC = () => {
  useShellShortcuts();
  return null;
};

describe('CommandPalette ⌘K / Ctrl+K close (with the shell listener)', () => {
  const renderWithShell = () =>
    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <ShellShortcuts />
        <Harness withMain />
      </MemoryRouter>
    );

  beforeEach(() => {
    stubs.history.recentEntries = [];
    useUIStore.setState({
      commandPaletteOpen: false,
      showGlobalAddModal: false,
      modalCount: 0,
    });
  });

  it.each([
    ['Ctrl+K', { key: 'k', ctrlKey: true }],
    ['⌘K', { key: 'k', metaKey: true }],
  ])(
    '%s in the palette input closes the open palette',
    async (_label, init) => {
      renderWithShell();
      const input = await openFromTrigger();

      fireEvent.keyDown(input, init);

      expect(useUIStore.getState().commandPaletteOpen).toBe(false);
      await waitForPaletteClosed();
    }
  );

  it('a held Ctrl+K (auto-repeat) in the palette input does not close it', async () => {
    renderWithShell();
    const input = await openFromTrigger();

    fireEvent.keyDown(input, { key: 'k', ctrlKey: true, repeat: true });

    expect(useUIStore.getState().commandPaletteOpen).toBe(true);
    expect(screen.getByTestId('command-palette-input')).toBeInTheDocument();
  });

  it('⌘K from the page opens the palette, and ⌘K again closes it', async () => {
    renderWithShell();
    await screen.findByTestId('trigger');

    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const input = await screen.findByTestId('command-palette-input');
    fireEvent.keyDown(input, { key: 'k', metaKey: true });

    expect(useUIStore.getState().commandPaletteOpen).toBe(false);
    await waitForPaletteClosed();
  });
});

describe('usePaletteCloseFocus', () => {
  const closeEvent = () =>
    new Event('focusScope.autoFocusOnUnmount', {
      cancelable: true,
    });

  const mount = (id: string) => {
    const element = document.createElement('button');
    element.id = id;
    document.body.appendChild(element);
    return element;
  };

  afterEach(() => {
    document.body.replaceChildren();
  });

  it('a navigated close focuses #shell-main and prevents the default', () => {
    const main = mount('shell-main');
    const { result } = renderHook(() => usePaletteCloseFocus(true));
    const event = closeEvent();

    result.current.markNavigated();
    result.current.handleCloseAutoFocus(event);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(main);
  });

  it('a navigated close without #shell-main leaves the default alone', () => {
    const { result } = renderHook(() => usePaletteCloseFocus(true));
    const event = closeEvent();

    result.current.markNavigated();
    result.current.handleCloseAutoFocus(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it('a plain close returns focus to the element focused at open', () => {
    const trigger = mount('trigger');
    trigger.focus();
    const { result } = renderHook(() => usePaletteCloseFocus(true));
    trigger.blur();
    const event = closeEvent();

    result.current.handleCloseAutoFocus(event);

    expect(event.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(trigger);
  });

  it('a plain close leaves the default alone when that element is gone', () => {
    const trigger = mount('trigger');
    trigger.focus();
    const { result } = renderHook(() => usePaletteCloseFocus(true));
    trigger.remove();
    const event = closeEvent();

    result.current.handleCloseAutoFocus(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it('a plain close leaves focus another element took meanwhile', () => {
    const trigger = mount('trigger');
    trigger.focus();
    const { result } = renderHook(() => usePaletteCloseFocus(true));
    const other = mount('other');
    other.focus();
    const event = closeEvent();

    result.current.handleCloseAutoFocus(event);

    expect(event.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(other);
  });

  it('a plain close with nothing focused at open leaves the default alone', () => {
    const { result } = renderHook(() => usePaletteCloseFocus(true));
    const event = closeEvent();

    result.current.handleCloseAutoFocus(event);

    expect(event.defaultPrevented).toBe(false);
  });

  it('forgets a navigation once the close is handled, and on reopen', () => {
    mount('shell-main');
    const trigger = mount('trigger');
    const { result, rerender } = renderHook(
      ({ open }) => usePaletteCloseFocus(open),
      { initialProps: { open: true } }
    );

    result.current.markNavigated();
    result.current.handleCloseAutoFocus(closeEvent());
    // The next close did not navigate.
    trigger.focus();
    rerender({ open: false });
    rerender({ open: true });
    trigger.blur();
    result.current.handleCloseAutoFocus(closeEvent());
    expect(document.activeElement).toBe(trigger);

    // A flag set while closed is cleared when the palette reopens.
    result.current.markNavigated();
    rerender({ open: false });
    trigger.focus();
    rerender({ open: true });
    trigger.blur();
    result.current.handleCloseAutoFocus(closeEvent());
    expect(document.activeElement).toBe(trigger);
  });

  it('returns stable handlers', () => {
    const { result, rerender } = renderHook(() => usePaletteCloseFocus(true));
    const first = result.current;

    rerender();

    expect(result.current).toBe(first);
  });
});
