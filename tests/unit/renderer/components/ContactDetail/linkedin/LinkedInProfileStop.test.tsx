// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 87.12 — keyboard into and out of the LinkedIn profile view.
 *
 * Integration test of the real column (owner, column, body, controller and
 * operations) with the native view and IPC stubbed at `window.kg`: the
 * "LinkedIn profile" stop invokes `kg:linkedin-tab:focus`; each key the main
 * process forwards over `linkedin-tab:key-forwarded` runs its action;
 * `escape` then a second Esc closes the column with focus on "Enrich"; a
 * detach while the view holds focus moves focus to the stop. Not an e2e: the
 * connected state needs a live LinkedIn cookie.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
  cleanup,
} from '@testing-library/react';

const network = vi.hoisted(() => ({ isOnline: true }));
vi.mock('../../../../../../src/renderer/src/hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: network.isOnline, isLoading: false }),
}));

import { LinkedInColumn } from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/LinkedInColumn';
import { useLinkedInColumn } from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/useLinkedInColumn';
import { rememberLinkedInColumn } from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/linkedInColumnSession';
import { useUIStore } from '../../../../../../src/renderer/src/stores/uiStore';
import { TooltipProvider } from '../../../../../../src/renderer/src/ui/Tooltip';
import {
  LINKEDIN_TAB_FOCUS_CHANNEL,
  LINKEDIN_TAB_KEY_FORWARDED_CHANNEL,
  onLinkedInTabKeyForwarded,
} from '../../../../../../src/renderer/src/ipc/operations/linkedinTabOperations';

// ── Stubbed IPC (`window.kg`) ─────────────────────────────────────────────
type Listener = (data: unknown) => void;
const ipc = {
  listeners: new Map<string, Set<Listener>>(),
  focusResult: { success: true, data: null } as Record<string, unknown>,
  /** When set, the focus invoke resolves only when this is called. */
  focusPending: null as null | ((value: unknown) => void),
  deferFocus: false,
  invoke: vi.fn(),
};
const connected = {
  success: true,
  data: { isSignedIn: true, currentUrl: 'https://www.linkedin.com/in/jane' },
};
const emit = (channel: string, data: unknown) => {
  act(() => {
    for (const cb of ipc.listeners.get(channel) ?? []) cb(data);
  });
};
const forward = (key: string) =>
  emit(LINKEDIN_TAB_KEY_FORWARDED_CHANNEL, { key });

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const originalMatchMedia = globalThis.window.matchMedia;
const originalRect = HTMLElement.prototype.getBoundingClientRect;
const originalResizeObserver = (globalThis as any).ResizeObserver;

beforeEach(() => {
  ipc.listeners.clear();
  ipc.focusResult = { success: true, data: null };
  ipc.focusPending = null;
  ipc.deferFocus = false;
  network.isOnline = true;
  ipc.invoke.mockReset().mockImplementation(async (channel: string) => {
    if (channel === 'kg:linkedin-tab:status') return connected;
    if (channel === 'kg:linkedin-tab:attach') return connected;
    if (channel === LINKEDIN_TAB_FOCUS_CHANNEL) {
      if (!ipc.deferFocus) return ipc.focusResult;
      return new Promise((resolve) => {
        ipc.focusPending = resolve;
      });
    }
    if (channel === 'kg:linkedin-tab:check-updates') {
      return {
        success: true,
        data: { diff: [{ field: 'headline', stored: 'Old', linkedin: 'New' }] },
      };
    }
    return { success: true, data: null };
  });
  (globalThis.window as any).kg = {
    invoke: ipc.invoke,
    on: (channel: string, cb: Listener) => {
      if (!ipc.listeners.has(channel)) ipc.listeners.set(channel, new Set());
      ipc.listeners.get(channel)!.add(cb);
    },
    off: (channel: string, cb: Listener) => {
      ipc.listeners.get(channel)?.delete(cb);
    },
  };
  globalThis.window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: true, // reduced motion: a close unmounts at once
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
  (globalThis as any).ResizeObserver = FakeResizeObserver;
  HTMLElement.prototype.getBoundingClientRect = function () {
    return {
      left: 0,
      x: 0,
      top: 0,
      y: 0,
      width: 300,
      height: 400,
      right: 300,
      bottom: 400,
      toJSON: () => ({}),
    } as DOMRect;
  };
  useUIStore.getState().viewportResized(1440);
  rememberLinkedInColumn(false);
  useUIStore.setState({
    aiAssistantOpen: false,
    enhancementSidebarOpen: false,
    commandPaletteOpen: false,
  });
});

afterEach(() => {
  cleanup();
  rememberLinkedInColumn(false);
  delete (globalThis.window as any).kg;
  globalThis.window.matchMedia = originalMatchMedia;
  HTMLElement.prototype.getBoundingClientRect = originalRect;
  (globalThis as any).ResizeObserver = originalResizeObserver;
  useUIStore.setState({ aiAssistantOpen: false, commandPaletteOpen: false });
});

const Harness: React.FC = () => {
  const column = useLinkedInColumn();
  return (
    <TooltipProvider>
      <button
        type="button"
        ref={column.enrichButtonRef}
        onClick={column.toggle}
        data-testid="enrich"
      >
        Enrich
      </button>
      {column.isMounted && (
        <LinkedInColumn
          column={column}
          contactId="c-1"
          contactLinkedInUrl="https://www.linkedin.com/in/jane"
          onUrlSaved={vi.fn()}
          onContactRefreshed={vi.fn()}
        />
      )}
    </TooltipProvider>
  );
};

const keyForwardedSubscribers = () =>
  ipc.listeners.get(LINKEDIN_TAB_KEY_FORWARDED_CHANNEL)?.size ?? 0;

/** Open the column and wait for the connected profile view and its stop. */
let rerenderHarness: () => void = () => {};
const openConnected = async () => {
  const { rerender } = render(<Harness />);
  rerenderHarness = () => rerender(<Harness />);
  fireEvent.click(screen.getByTestId('enrich'));
  return screen.findByTestId('linkedin-profile-stop');
};

/**
 * Activate the stop and simulate the native view taking keyboard focus:
 * the app document's focused element is left (`<body>`), with no `focusin`.
 */
const enterView = async (stop: HTMLElement) => {
  stop.focus();
  fireEvent.click(stop);
  await waitFor(() =>
    expect(ipc.invoke).toHaveBeenCalledWith(LINKEDIN_TAB_FOCUS_CHANNEL, {})
  );
  // Let the focus result settle before the view "holds" focus.
  await act(async () => {});
  stop.blur();
};

describe('LinkedIn profile stop (Story 87.12)', () => {
  it('renders a named stop right before the profile view container', async () => {
    const stop = await openConnected();
    expect(stop.tagName).toBe('BUTTON');
    expect(stop).toHaveTextContent('LinkedIn profile');
    const container = screen.getByTestId('linkedin-tab-webview-container');
    expect(stop.nextElementSibling).toBe(container);
  });

  it('activating the stop invokes kg:linkedin-tab:focus', async () => {
    const stop = await openConnected();
    fireEvent.click(stop);
    await waitFor(() =>
      expect(ipc.invoke).toHaveBeenCalledWith(LINKEDIN_TAB_FOCUS_CHANNEL, {})
    );
  });

  it('keeps focus on the stop when the view is not attached', async () => {
    ipc.focusResult = { success: false, error: 'NOT_ATTACHED' };
    const stop = await openConnected();
    stop.focus();
    fireEvent.click(stop);
    await waitFor(() =>
      expect(ipc.invoke).toHaveBeenCalledWith(LINKEDIN_TAB_FOCUS_CHANNEL, {})
    );
    await act(async () => {});
    expect(document.activeElement).toBe(stop);
    // Not holding focus: a later detach does not move focus.
    screen.getByTestId('enrich').focus();
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    expect(document.activeElement).toBe(screen.getByTestId('enrich'));
  });

  it('escape focuses the stop; a second Esc closes the column, focus on Enrich', async () => {
    const stop = await openConnected();
    await enterView(stop);
    forward('escape');
    expect(document.activeElement).toBe(stop);

    fireEvent.keyDown(stop, { key: 'Escape' });
    await waitFor(() =>
      expect(screen.queryByTestId('linkedin-column')).not.toBeInTheDocument()
    );
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByTestId('enrich'))
    );
  });

  it('cmd-k focuses the stop and opens the command palette', async () => {
    const stop = await openConnected();
    await enterView(stop);
    forward('cmd-k');
    expect(document.activeElement).toBe(stop);
    expect(useUIStore.getState().commandPaletteOpen).toBe(true);
    // "Opens", not the shell's toggle: a second one keeps it open.
    forward('cmd-k');
    expect(useUIStore.getState().commandPaletteOpen).toBe(true);
  });

  it('cmd-shift-a focuses the stop and toggles the AI panel', async () => {
    const stop = await openConnected();
    await enterView(stop);
    forward('cmd-shift-a');
    expect(useUIStore.getState().aiAssistantOpen).toBe(true);
    expect(document.activeElement).toBe(stop);
    forward('cmd-shift-a');
    expect(useUIStore.getState().aiAssistantOpen).toBe(false);
  });

  it('ignores unknown or malformed forwarded payloads', async () => {
    const stop = await openConnected();
    await enterView(stop);
    forward('cmd-b');
    emit(LINKEDIN_TAB_KEY_FORWARDED_CHANNEL, null);
    emit(LINKEDIN_TAB_KEY_FORWARDED_CHANNEL, { key: 42 });
    expect(document.activeElement).not.toBe(stop);
    expect(useUIStore.getState().commandPaletteOpen).toBe(false);
    expect(useUIStore.getState().aiAssistantOpen).toBe(false);
  });

  it('a detach while the view holds focus moves focus to the stop', async () => {
    const stop = await openConnected();
    await enterView(stop);
    expect(document.activeElement).toBe(document.body);
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    expect(document.activeElement).toBe(stop);
  });

  it('a detach after focus came back to the app does not move focus', async () => {
    const stop = await openConnected();
    await enterView(stop);
    // A focusin in the app document: the view no longer holds focus.
    screen.getByTestId('enrich').focus();
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    expect(document.activeElement).toBe(screen.getByTestId('enrich'));
  });

  it('subscribes once while mounted and unsubscribes on unmount', async () => {
    await openConnected();
    expect(keyForwardedSubscribers()).toBe(1);
    fireEvent.click(screen.getByTestId('linkedin-column-close'));
    await waitFor(() =>
      expect(screen.queryByTestId('linkedin-column')).not.toBeInTheDocument()
    );
    expect(keyForwardedSubscribers()).toBe(0);
  });
});

describe('onLinkedInTabKeyForwarded', () => {
  it('is a no-op without the event API', () => {
    delete (globalThis.window as any).kg;
    const cb = vi.fn();
    const off = onLinkedInTabKeyForwarded(cb);
    expect(() => off()).not.toThrow();
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('LinkedIn profile stop — fallbacks and focus tracking (Story 87.12)', () => {
  const heading = () => screen.getByRole('heading', { name: 'LinkedIn' });

  it('a review opening while the view holds focus moves focus to the heading', async () => {
    const stop = await openConnected();
    await enterView(stop);
    // fireEvent.click does not move focus: the view still holds it.
    fireEvent.click(screen.getByTestId('linkedin-tab-check-updates-button'));
    await screen.findByTestId('linkedin-tab-check-updates-preview');
    expect(screen.queryByTestId('linkedin-profile-stop')).toBeNull();
    expect(document.activeElement).toBe(heading());
  });

  it('going offline while the view holds focus moves focus to the heading', async () => {
    const stop = await openConnected();
    await enterView(stop);
    network.isOnline = false;
    act(() => rerenderHarness());
    expect(screen.getByTestId('linkedin-column-offline')).toBeInTheDocument();
    expect(document.activeElement).toBe(heading());
  });

  it('a forwarded key with no stop rendered focuses the heading', async () => {
    const stop = await openConnected();
    await enterView(stop);
    network.isOnline = false;
    act(() => rerenderHarness());
    document.body.focus();
    (document.activeElement as HTMLElement | null)?.blur();
    forward('cmd-k');
    expect(document.activeElement).toBe(heading());
    expect(useUIStore.getState().commandPaletteOpen).toBe(true);
  });

  it('does not take focus from an overlay that trapped it outside the column', async () => {
    const stop = await openConnected();
    const overlay = document.createElement('button');
    // An overlay whose focus does not reach the document (no focusin).
    overlay.addEventListener('focusin', (e) => e.stopPropagation());
    document.body.appendChild(overlay);
    await enterView(stop);
    overlay.focus();
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    expect(document.activeElement).toBe(overlay);
    overlay.remove();
  });

  it('a focusin before the focus invoke resolves wins', async () => {
    ipc.deferFocus = true;
    const stop = await openConnected();
    stop.focus();
    fireEvent.click(stop);
    await waitFor(() => expect(ipc.focusPending).not.toBeNull());
    screen.getByTestId('enrich').focus();
    await act(async () => {
      ipc.focusPending?.({ success: true, data: null });
    });
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    expect(document.activeElement).toBe(screen.getByTestId('enrich'));
  });

  it('a window focus before the focus invoke resolves wins', async () => {
    ipc.deferFocus = true;
    const stop = await openConnected();
    fireEvent.click(stop);
    await waitFor(() => expect(ipc.focusPending).not.toBeNull());
    act(() => {
      globalThis.window.dispatchEvent(new Event('focus'));
    });
    await act(async () => {
      ipc.focusPending?.({ success: true, data: null });
    });
    // Focus stays where the column open put it (the heading), not the stop.
    expect(document.activeElement).toBe(heading());
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    expect(document.activeElement).toBe(heading());
    expect(document.activeElement).not.toBe(stop);
  });

  it('a window blur while attached (a click into the view) counts as the view holding focus', async () => {
    const stop = await openConnected();
    await waitFor(() =>
      expect(ipc.invoke).toHaveBeenCalledWith(
        'kg:linkedin-tab:attach',
        expect.anything()
      )
    );
    act(() => {
      globalThis.window.dispatchEvent(new Event('blur'));
    });
    expect(ipc.invoke).not.toHaveBeenCalledWith(LINKEDIN_TAB_FOCUS_CHANNEL, {});
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    expect(document.activeElement).toBe(stop);
  });

  it('a window blur followed by focus back in the document is cleared', async () => {
    await openConnected();
    act(() => {
      globalThis.window.dispatchEvent(new Event('blur'));
    });
    screen.getByTestId('enrich').focus();
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    expect(document.activeElement).toBe(screen.getByTestId('enrich'));
  });

  it('a window blur while not attached marks nothing', async () => {
    const stop = await openConnected();
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    act(() => {
      globalThis.window.dispatchEvent(new Event('blur'));
    });
    act(() => useUIStore.setState({ commandPaletteOpen: false }));
    act(() => useUIStore.setState({ commandPaletteOpen: true }));
    expect(document.activeElement).not.toBe(stop);
  });
});
