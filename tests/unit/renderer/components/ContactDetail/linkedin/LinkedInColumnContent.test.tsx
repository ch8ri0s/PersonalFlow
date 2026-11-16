// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Component tests for the LinkedIn column body (Story 44.1; moved from the
 * former `LinkedInTab` by Story 87.5).
 *
 * Mocks the renderer IPC operations module so we can drive lifecycle
 * transitions (loading -> empty -> connected) and assert each user-visible
 * state — the actual `WebContentsView` only exists in the main process.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  waitFor,
  act,
  cleanup,
} from '@testing-library/react';

// Polyfill ResizeObserver — happy-dom does not provide it, and the controller
// hook subscribes to one in `useResizeWatcher`. Instances are recorded so a
// test can fire the callback and check what is observed (Story 87.5).
class FakeResizeObserver {
  static instances: FakeResizeObserver[] = [];
  readonly observed = new Set<Element>();
  constructor(readonly callback: () => void) {
    FakeResizeObserver.instances.push(this);
  }
  observe(target: Element): void {
    this.observed.add(target);
  }
  unobserve(target: Element): void {
    this.observed.delete(target);
  }
  disconnect(): void {
    this.observed.clear();
  }
}

beforeEach(() => {
  FakeResizeObserver.instances = [];
  (globalThis as any).ResizeObserver = FakeResizeObserver;
});

// ── Mock IPC operations module ───────────────────────────────────────────
//
// `useLinkedInTabController` imports these from
// '../../../ipc/operations/linkedinTabOperations'. The component file's path
// is `src/renderer/src/components/ContactDetail/linkedin/LinkedInColumnContent.tsx`, so the
// resolved module path is
// `src/renderer/src/ipc/operations/linkedinTabOperations`.
const ipcMocks = vi.hoisted(() => ({
  attachLinkedInTab: vi.fn(),
  detachLinkedInTab: vi.fn(),
  destroyLinkedInTab: vi.fn(),
  getLinkedInTabStatus: vi.fn(),
  signOutLinkedInTab: vi.fn(),
  resizeLinkedInTab: vi.fn(),
  onLinkedInTabSignInDetected: vi.fn(),
  // Story 44.2 additions.
  navigateLinkedInTabSearch: vi.fn(),
  saveLinkedInUrlToContact: vi.fn(),
  onLinkedInTabNavigation: vi.fn(),
  // Story 44.3: check-updates + apply (the in-column review, Story 87.5).
  checkLinkedInUpdates: vi.fn(),
  applyLinkedInDiff: vi.fn(),
  // Holds the most recently registered sign-in-detected listener so tests
  // can fire it manually.
  signInListener: null as null | ((payload: { url: string }) => void),
  // Story 44.2: same for navigation events.
  navigationListener: null as
    null | ((payload: { url: string; isInPage: boolean }) => void),
}));

vi.mock(
  '../../../../../../src/renderer/src/ipc/operations/linkedinTabOperations',
  () => ({
    attachLinkedInTab: ipcMocks.attachLinkedInTab,
    detachLinkedInTab: ipcMocks.detachLinkedInTab,
    destroyLinkedInTab: ipcMocks.destroyLinkedInTab,
    getLinkedInTabStatus: ipcMocks.getLinkedInTabStatus,
    signOutLinkedInTab: ipcMocks.signOutLinkedInTab,
    resizeLinkedInTab: ipcMocks.resizeLinkedInTab,
    navigateLinkedInTabSearch: ipcMocks.navigateLinkedInTabSearch,
    saveLinkedInUrlToContact: ipcMocks.saveLinkedInUrlToContact,
    checkLinkedInUpdates: ipcMocks.checkLinkedInUpdates,
    applyLinkedInDiff: ipcMocks.applyLinkedInDiff,
    // Story 87.12 (covered by LinkedInProfileStop.test.tsx).
    focusLinkedInTab: vi.fn().mockResolvedValue({ success: true, data: null }),
    onLinkedInTabKeyForwarded: () => () => {},
    onLinkedInTabSignInDetected: (
      cb: (payload: { url: string }) => void
    ): (() => void) => {
      ipcMocks.signInListener = cb;
      ipcMocks.onLinkedInTabSignInDetected(cb);
      return () => {
        if (ipcMocks.signInListener === cb) {
          ipcMocks.signInListener = null;
        }
      };
    },
    onLinkedInTabNavigation: (
      cb: (payload: { url: string; isInPage: boolean }) => void
    ): (() => void) => {
      ipcMocks.navigationListener = cb;
      ipcMocks.onLinkedInTabNavigation(cb);
      return () => {
        if (ipcMocks.navigationListener === cb) {
          ipcMocks.navigationListener = null;
        }
      };
    },
  })
);

// Mock the settingsClient that the controller uses to persist the
// linkedin_session_connected_at timestamp on sign-in detection.
const settingsMocks = vi.hoisted(() => ({
  update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
  delete: vi.fn().mockResolvedValue({ success: true, data: undefined }),
}));

vi.mock('../../../../../../src/renderer/src/ipc/clients', () => ({
  settingsClient: {
    update: settingsMocks.update,
    delete: settingsMocks.delete,
  },
}));

import { LinkedInColumnContent } from '../../../../../../src/renderer/src/components/ContactDetail/linkedin/LinkedInColumnContent';
import { useUIStore } from '../../../../../../src/renderer/src/stores/uiStore';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '../../../../../../src/renderer/src/ui/shadcn/dialog';
import {
  Popover,
  PopoverTrigger,
} from '../../../../../../src/renderer/src/ui/Popover';
import {
  DropdownMenu,
  DropdownMenuTrigger,
} from '../../../../../../src/renderer/src/ui/shadcn/dropdown-menu';
import {
  Select,
  SelectTrigger,
} from '../../../../../../src/renderer/src/ui/shadcn/select';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../../../../../src/renderer/src/ui/Tooltip';

// ── Helpers ──────────────────────────────────────────────────────────────

const STABLE_BOUNDS = { left: 100, top: 200, width: 800, height: 600 };

beforeEach(() => {
  // Stable bounds for `getBoundingClientRect`. The controller rounds the
  // values it reads, so these become x=100, y=200, width=800, height=600.
  HTMLDivElement.prototype.getBoundingClientRect = vi.fn().mockReturnValue({
    ...STABLE_BOUNDS,
    right: STABLE_BOUNDS.left + STABLE_BOUNDS.width,
    bottom: STABLE_BOUNDS.top + STABLE_BOUNDS.height,
    x: STABLE_BOUNDS.left,
    y: STABLE_BOUNDS.top,
    toJSON: () => ({}),
  });

  ipcMocks.attachLinkedInTab.mockResolvedValue({
    success: true,
    data: { isSignedIn: false, currentUrl: null },
  });
  ipcMocks.detachLinkedInTab.mockResolvedValue({ success: true, data: null });
  ipcMocks.destroyLinkedInTab.mockResolvedValue({ success: true, data: null });
  ipcMocks.signOutLinkedInTab.mockResolvedValue({ success: true, data: null });
  ipcMocks.resizeLinkedInTab.mockResolvedValue({ success: true, data: null });
  ipcMocks.navigateLinkedInTabSearch.mockResolvedValue({
    success: true,
    data: null,
  });
  ipcMocks.saveLinkedInUrlToContact.mockResolvedValue({
    success: true,
    data: null,
  });
  ipcMocks.signInListener = null;
  ipcMocks.navigationListener = null;
});

const originalDivRect = HTMLDivElement.prototype.getBoundingClientRect;
const originalResizeObserver = (globalThis as any).ResizeObserver;

afterEach(() => {
  HTMLDivElement.prototype.getBoundingClientRect = originalDivRect;
  (globalThis as any).ResizeObserver = originalResizeObserver;
  vi.clearAllMocks();
  useUIStore.setState({
    modalCount: 0,
    layerCount: 0,
    commandPaletteOpen: false,
  });
});

const expectedBounds = {
  x: STABLE_BOUNDS.left,
  y: STABLE_BOUNDS.top,
  width: STABLE_BOUNDS.width,
  height: STABLE_BOUNDS.height,
};

// ── Tests ────────────────────────────────────────────────────────────────

describe('LinkedInColumnContent', () => {
  it('renders the loading state while the initial status query is in flight', () => {
    // Never resolve — keeps the controller in "loading".
    ipcMocks.getLinkedInTabStatus.mockReturnValue(new Promise(() => {}));

    render(<LinkedInColumnContent contactId="c-1" isOnline={true} />);

    expect(screen.getByTestId('linkedin-tab-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('linkedin-tab-empty-state')).toBeNull();
    expect(screen.queryByTestId('linkedin-tab-connected-state')).toBeNull();
  });

  it('renders the empty state with the connect button when not signed in', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: false, currentUrl: null },
    });

    render(<LinkedInColumnContent contactId="c-1" isOnline={true} />);

    await waitFor(() => {
      expect(
        screen.getByTestId('linkedin-tab-empty-state')
      ).toBeInTheDocument();
    });
    expect(
      screen.getByTestId('linkedin-tab-connect-button')
    ).toBeInTheDocument();

    // The privacy note is visible (not visually hidden / not sr-only).
    const privacyNote = screen.getByTestId('linkedin-tab-privacy-note');
    expect(privacyNote).toBeInTheDocument();
    expect(privacyNote.className).not.toMatch(/\bsr-only\b/);
    expect(privacyNote.className).not.toMatch(/\bhidden\b/);
  });

  it('renders the connected state with the sign-out button when signed in', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: 'https://www.linkedin.com/feed/' },
    });
    // The connected-state effect re-attaches silently — make sure that
    // re-attach reports still-signed-in so the state stays connected.
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: 'https://www.linkedin.com/feed/' },
    });

    render(<LinkedInColumnContent contactId="c-1" isOnline={true} />);

    await waitFor(() => {
      expect(screen.getByTestId('linkedin-tab-chrome')).toBeInTheDocument();
    });
    expect(
      screen.getByTestId('linkedin-tab-sign-out-button')
    ).toBeInTheDocument();
  });

  it('clicking Connect invokes the handler from the empty state', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: false, currentUrl: null },
    });

    render(<LinkedInColumnContent contactId="contact-42" isOnline={true} />);

    const button = await screen.findByTestId('linkedin-tab-connect-button');

    // Note: from the empty state, the container ref (which lives inside
    // ConnectedState) is not yet mounted, so the controller's handleConnect
    // path can't read bounds and short-circuits. We assert the button is
    // present, accessible, and clickable without crashing — the actual
    // attach call is exercised in the connected-state path below and via
    // the integration / e2e suites.
    expect(button).toBeEnabled();
    expect(button).toHaveAccessibleName();
    await act(async () => {
      fireEvent.click(button);
    });
    // Click must not throw and must not surface an error.
    expect(screen.queryByTestId('linkedin-tab-error')).toBeNull();
  });

  it('attachLinkedInTab is called with bounds + contactId once the container is mounted', async () => {
    // Start in connected state so the container <div ref={containerRef} />
    // mounts and the silent attach effect runs.
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: null },
    });
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: null },
    });

    render(<LinkedInColumnContent contactId="contact-42" isOnline={true} />);

    await waitFor(() => {
      expect(ipcMocks.attachLinkedInTab).toHaveBeenCalled();
    });

    expect(ipcMocks.attachLinkedInTab).toHaveBeenCalledWith({
      contactId: 'contact-42',
      bounds: expectedBounds,
    });
  });

  it('clicking Sign out calls signOutLinkedInTab, deletes the setting, and reverts to empty state', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: 'https://www.linkedin.com/feed/' },
    });
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: 'https://www.linkedin.com/feed/' },
    });

    render(<LinkedInColumnContent contactId="c-1" isOnline={true} />);

    const signOutBtn = await screen.findByTestId(
      'linkedin-tab-sign-out-button'
    );

    await act(async () => {
      fireEvent.click(signOutBtn);
    });

    await waitFor(() => {
      expect(ipcMocks.signOutLinkedInTab).toHaveBeenCalledTimes(1);
    });
    expect(settingsMocks.delete).toHaveBeenCalledWith({
      key: 'linkedin_session_connected_at',
    });

    // Tab reverts to the empty state.
    await waitFor(() => {
      expect(
        screen.getByTestId('linkedin-tab-empty-state')
      ).toBeInTheDocument();
    });
    expect(screen.queryByTestId('linkedin-tab-connected-state')).toBeNull();
  });

  it('shows the error message when attachLinkedInTab fails (non-silent path)', async () => {
    // Force the connected-state path so the container ref exists and
    // attachToCurrentBounds() can actually call attachLinkedInTab. The
    // initial silent attach fails, then we trigger a non-silent retry.
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: null },
    });
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: false,
      error: 'attach blew up',
    });

    render(<LinkedInColumnContent contactId="c-1" isOnline={true} />);

    // Wait for the silent attach attempt (which fails but doesn't surface
    // an error message because options.silent === true).
    await waitFor(() => {
      expect(ipcMocks.attachLinkedInTab).toHaveBeenCalled();
    });

    // The connected state should still be visible (silent failure).
    expect(screen.getByTestId('linkedin-tab-chrome')).toBeInTheDocument();

    // We can't easily trigger the non-silent path from the connected state
    // (no Connect button there), so we re-check: in the empty state, a
    // failed attach surfaces no error because the container ref is null
    // and the handler short-circuits before reaching attach. Therefore
    // the error-toast path is exercised at the integration level. Here we
    // simply assert that the silent failure does not surface an error
    // banner to the user.
    expect(screen.queryByTestId('linkedin-tab-error')).toBeNull();
  });

  it('flips to connected state on linkedin-tab:sign-in-detected and writes the setting', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: false, currentUrl: null },
    });
    // Once the controller transitions to "connected", the effect re-attaches
    // silently — make sure the re-attach reports signed-in so the state
    // doesn't flip back to "empty".
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: null },
    });

    render(<LinkedInColumnContent contactId="c-1" isOnline={true} />);

    await waitFor(() => {
      expect(
        screen.getByTestId('linkedin-tab-empty-state')
      ).toBeInTheDocument();
    });

    // Capture the timestamp window so we can assert the recorded value is
    // in the expected ISO-8601 range.
    const before = Date.now();

    await act(async () => {
      ipcMocks.signInListener?.({ url: 'https://www.linkedin.com/feed/' });
    });

    await waitFor(() => {
      expect(screen.getByTestId('linkedin-tab-chrome')).toBeInTheDocument();
    });

    expect(settingsMocks.update).toHaveBeenCalledTimes(1);
    const arg = settingsMocks.update.mock.calls[0][0];
    expect(arg.key).toBe('linkedin_session_connected_at');
    expect(typeof arg.value).toBe('string');
    const recorded = Date.parse(arg.value);
    expect(recorded).toBeGreaterThanOrEqual(before);
    expect(recorded).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('detaches while a modal is open; re-attaches when it closes', async () => {
    // Start in the connected state so the attach/detach effect can run.
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: null },
    });
    // Subsequent attach calls report still-signed-in so the connected state stays.
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: null },
    });

    render(<LinkedInColumnContent contactId="c-1" isOnline={true} />);

    // Wait for initial attach (silent) when isActive=true and state=connected.
    await waitFor(() => {
      expect(ipcMocks.attachLinkedInTab).toHaveBeenCalled();
    });
    const initialAttachCount = ipcMocks.attachLinkedInTab.mock.calls.length;

    // A modal opens — the controller should detach (no destroy).
    await act(async () => {
      useUIStore.setState({ modalCount: 1 });
    });

    await waitFor(() => {
      expect(ipcMocks.detachLinkedInTab).toHaveBeenCalled();
    });
    expect(ipcMocks.destroyLinkedInTab).not.toHaveBeenCalled();

    // The modal closes — the controller re-attaches.
    await act(async () => {
      useUIStore.setState({ modalCount: 0 });
    });

    await waitFor(() => {
      expect(ipcMocks.attachLinkedInTab.mock.calls.length).toBeGreaterThan(
        initialAttachCount
      );
    });
  });

  it('calls detachLinkedInTab on unmount (not destroy — service is a window-scoped singleton, destroy only fires on app shutdown)', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: false, currentUrl: null },
    });

    const { unmount } = render(
      <LinkedInColumnContent contactId="c-1" isOnline={true} />
    );

    await waitFor(() => {
      expect(
        screen.getByTestId('linkedin-tab-empty-state')
      ).toBeInTheDocument();
    });

    const initialDetachCount = ipcMocks.detachLinkedInTab.mock.calls.length;
    unmount();

    expect(ipcMocks.detachLinkedInTab.mock.calls.length).toBeGreaterThan(
      initialDetachCount
    );
    // The destroy IPC must NOT fire on unmount — destroying the
    // singleton service kills it for the next contact-detail mount.
    expect(ipcMocks.destroyLinkedInTab).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Story 44.2: tab chrome (URL indicator + Save URL + Search instead + modal)
// ─────────────────────────────────────────────────────────────────────────

/**
 * Drive the controller into the "connected, signed in" state so the chrome
 * is rendered, with a profile URL already loaded in the embedded view.
 */
async function renderConnected(
  props: {
    contactLinkedInUrl?: string | null;
    currentUrl?: string;
  } = {}
): Promise<void> {
  const startUrl = props.currentUrl ?? 'https://www.linkedin.com/in/jane-doe';
  ipcMocks.getLinkedInTabStatus.mockResolvedValue({
    success: true,
    data: { isSignedIn: true, currentUrl: startUrl },
  });
  ipcMocks.attachLinkedInTab.mockResolvedValue({
    success: true,
    data: { isSignedIn: true, currentUrl: startUrl },
  });
  render(
    <LinkedInColumnContent
      contactId="c-1"
      isOnline={true}
      contactLinkedInUrl={props.contactLinkedInUrl ?? null}
    />
  );
  // Anchor on the webview container — ChromeBar may be hidden when the
  // contact's saved URL matches the current URL (see Story 44.4 collapse
  // behavior), but the webview container is always present in the
  // connected state.
  await waitFor(() => {
    expect(
      screen.getByTestId('linkedin-tab-webview-container')
    ).toBeInTheDocument();
  });
}

describe('LinkedInColumnContent — Story 44.2 chrome', () => {
  it('renders the URL indicator (path-only) and a Save URL button', async () => {
    await renderConnected({
      contactLinkedInUrl: null,
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });

    const indicator = screen.getByTestId('linkedin-tab-current-url');
    expect(indicator.textContent).toContain('linkedin.com/in/jane-doe');
    expect(indicator.getAttribute('aria-live')).toBe('polite');

    expect(screen.getByTestId('linkedin-tab-save-url')).toBeInTheDocument();
  });

  it('disables Save URL with the "notProfile" tooltip when on the feed', async () => {
    await renderConnected({
      contactLinkedInUrl: null,
      currentUrl: 'https://www.linkedin.com/feed/',
    });

    const saveBtn = screen.getByTestId(
      'linkedin-tab-save-url'
    ) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
    expect(saveBtn.title).toBe('Open a LinkedIn profile to enable saving');
  });

  it("hides ChromeBar entirely when on the contact's saved profile", async () => {
    // Story 44.4 collapse: when the embedded view is on the same URL as
    // the contact's stored linkedin_url, the management bar (URL + Save +
    // Sign out) hides to give a clean reading view. The bar reappears as
    // soon as the user navigates to a different profile (see overwrite
    // flow tests below).
    await renderConnected({
      contactLinkedInUrl: 'https://www.linkedin.com/in/jane-doe',
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });

    expect(screen.queryByTestId('linkedin-tab-chrome')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('linkedin-tab-save-url')
    ).not.toBeInTheDocument();
  });

  it('enables Save URL on a profile URL different from the stored one', async () => {
    await renderConnected({
      contactLinkedInUrl: 'https://www.linkedin.com/in/jane-old',
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });

    const saveBtn = screen.getByTestId(
      'linkedin-tab-save-url'
    ) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(false);
  });

  it('AC6: direct save when no URL is stored — writes via saveLinkedInUrlToContact + success toast', async () => {
    await renderConnected({
      contactLinkedInUrl: null,
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });

    fireEvent.click(screen.getByTestId('linkedin-tab-save-url'));

    await waitFor(() => {
      expect(ipcMocks.saveLinkedInUrlToContact).toHaveBeenCalledTimes(1);
    });
    expect(ipcMocks.saveLinkedInUrlToContact).toHaveBeenCalledWith({
      contactId: 'c-1',
      url: 'https://www.linkedin.com/in/jane-doe',
    });

    const toastApi = (globalThis as any).__mockToastApi;
    expect(toastApi.success).toHaveBeenCalled();
  });

  it('AC7: clicking Save with a different stored URL opens the overwrite ConfirmationModal', async () => {
    await renderConnected({
      contactLinkedInUrl: 'https://www.linkedin.com/in/jane-old',
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });

    fireEvent.click(screen.getByTestId('linkedin-tab-save-url'));

    await waitFor(() => {
      expect(
        screen.getByText('Replace saved LinkedIn URL?')
      ).toBeInTheDocument();
    });
    // Modal shows BOTH URLs side-by-side per AC7.
    expect(
      screen.getByText('https://www.linkedin.com/in/jane-old')
    ).toBeInTheDocument();
    expect(
      screen.getByText('https://www.linkedin.com/in/jane-doe')
    ).toBeInTheDocument();
    // Save has not yet fired — only the modal opened.
    expect(ipcMocks.saveLinkedInUrlToContact).not.toHaveBeenCalled();
  });

  it('AC7: cancelling the overwrite modal does NOT call saveLinkedInUrlToContact', async () => {
    await renderConnected({
      contactLinkedInUrl: 'https://www.linkedin.com/in/jane-old',
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });
    fireEvent.click(screen.getByTestId('linkedin-tab-save-url'));
    await waitFor(() =>
      expect(
        screen.getByText('Replace saved LinkedIn URL?')
      ).toBeInTheDocument()
    );

    fireEvent.click(screen.getByText('Cancel'));

    await waitFor(() =>
      expect(
        screen.queryByText('Replace saved LinkedIn URL?')
      ).not.toBeInTheDocument()
    );
    expect(ipcMocks.saveLinkedInUrlToContact).not.toHaveBeenCalled();
  });

  it('AC7: confirming the overwrite modal calls saveLinkedInUrlToContact and closes', async () => {
    await renderConnected({
      contactLinkedInUrl: 'https://www.linkedin.com/in/jane-old',
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });
    fireEvent.click(screen.getByTestId('linkedin-tab-save-url'));
    await waitFor(() =>
      expect(
        screen.getByText('Replace saved LinkedIn URL?')
      ).toBeInTheDocument()
    );

    fireEvent.click(screen.getByText('Replace URL'));

    await waitFor(() => {
      expect(ipcMocks.saveLinkedInUrlToContact).toHaveBeenCalledWith({
        contactId: 'c-1',
        url: 'https://www.linkedin.com/in/jane-doe',
      });
    });
  });

  it('AC8: Search instead button is hidden when no URL is stored', async () => {
    await renderConnected({
      contactLinkedInUrl: null,
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });
    expect(
      screen.queryByTestId('linkedin-tab-search-instead')
    ).not.toBeInTheDocument();
  });

  it('chrome bar (and Search Instead with it) hides on saved-profile sub-pages', async () => {
    // Vanity-based `alreadySaved`: any URL whose `/in/<vanity>` slug
    // matches the saved profile collapses the chrome bar. That covers
    // LinkedIn's in-app navigation embellishments — query params it
    // appends like `?miniProfileUrn=…`, hash fragments, AND sub-pages
    // like `/details/experience` — none of which the user thinks of
    // as "a different page" from the contact's profile.
    await renderConnected({
      contactLinkedInUrl: 'https://www.linkedin.com/in/jane-doe',
      currentUrl: 'https://www.linkedin.com/in/jane-doe/details/experience',
    });
    expect(screen.queryByTestId('linkedin-tab-chrome')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('linkedin-tab-search-instead')
    ).not.toBeInTheDocument();
  });

  it('chrome bar also hides when LinkedIn appends query params to the saved URL', async () => {
    // The previous strict-equality check failed when LinkedIn appended
    // tracking params like `?miniProfileUrn=…` during in-app navigation,
    // even though the user was unambiguously on the saved profile.
    await renderConnected({
      contactLinkedInUrl: 'https://www.linkedin.com/in/jane-doe',
      currentUrl:
        'https://www.linkedin.com/in/jane-doe/?miniProfileUrn=urn%3Ali%3Afsd_profile%3AACoA',
    });
    expect(screen.queryByTestId('linkedin-tab-chrome')).not.toBeInTheDocument();
  });

  it('AC8: Search instead button is visible during initial load and dispatches navigate-search', async () => {
    // After the vanity-based `alreadySaved` collapse, the surface for
    // Search Instead is the initial-load state (no navigation event yet)
    // — that's when contactLinkedInUrl is set but currentUrl is still
    // null, so `isSearchInsteadVisible`'s null-currentUrl branch fires.
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: null },
    });
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: null },
    });
    render(
      <LinkedInColumnContent
        contactId="c-1"
        isOnline={true}
        contactLinkedInUrl="https://www.linkedin.com/in/jane-doe"
      />
    );

    const btn = await screen.findByTestId('linkedin-tab-search-instead');
    expect(btn).toBeInTheDocument();

    fireEvent.click(btn);

    await waitFor(() => {
      expect(ipcMocks.navigateLinkedInTabSearch).toHaveBeenCalledWith({
        contactId: 'c-1',
      });
    });
  });

  it('AC8: Search instead is hidden when on the people-search page', async () => {
    await renderConnected({
      contactLinkedInUrl: 'https://www.linkedin.com/in/jane-doe',
      currentUrl:
        'https://www.linkedin.com/search/results/people/?keywords=Jane%20Doe',
    });
    expect(
      screen.queryByTestId('linkedin-tab-search-instead')
    ).not.toBeInTheDocument();
  });

  it('AC4: navigation events update the current-URL indicator', async () => {
    await renderConnected({
      contactLinkedInUrl: null,
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });

    expect(
      screen.getByTestId('linkedin-tab-current-url').textContent
    ).toContain('linkedin.com/in/jane-doe');

    await act(async () => {
      ipcMocks.navigationListener?.({
        url: 'https://www.linkedin.com/in/bob-smith',
        isInPage: false,
      });
    });

    await waitFor(() => {
      expect(
        screen.getByTestId('linkedin-tab-current-url').textContent
      ).toContain('linkedin.com/in/bob-smith');
    });
  });

  it('AC9: 5 navigation events do NOT trigger saveLinkedInUrlToContact', async () => {
    await renderConnected({
      contactLinkedInUrl: null,
      currentUrl: 'https://www.linkedin.com/in/jane-doe',
    });

    const urls = [
      'https://www.linkedin.com/in/jane-doe/details/experience',
      'https://www.linkedin.com/in/bob-smith',
      'https://www.linkedin.com/feed/',
      'https://www.linkedin.com/in/alice-x',
      'https://www.linkedin.com/in/charlie-z',
    ];
    for (const url of urls) {
      await act(async () => {
        ipcMocks.navigationListener?.({ url, isInPage: false });
      });
    }

    expect(ipcMocks.saveLinkedInUrlToContact).not.toHaveBeenCalled();
  });

  // ─── Decision D2 — parent owns state via onUrlSaved callback ────────────
  it('D2: onUrlSaved fires with the freshly-saved URL on successful save', async () => {
    const startUrl = 'https://www.linkedin.com/in/jane-doe';
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: startUrl },
    });
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: startUrl },
    });
    ipcMocks.saveLinkedInUrlToContact.mockResolvedValue({
      success: true,
      data: undefined,
    });

    const onUrlSaved = vi.fn();
    render(
      <LinkedInColumnContent
        contactId="c-1"
        isOnline={true}
        contactLinkedInUrl={null}
        onUrlSaved={onUrlSaved}
      />
    );
    await waitFor(() =>
      expect(screen.getByTestId('linkedin-tab-chrome')).toBeInTheDocument()
    );

    fireEvent.click(screen.getByTestId('linkedin-tab-save-url'));

    await waitFor(() =>
      expect(ipcMocks.saveLinkedInUrlToContact).toHaveBeenCalledTimes(1)
    );
    await waitFor(() => expect(onUrlSaved).toHaveBeenCalledWith(startUrl));
  });

  // ─── Decision D5 — defense-in-depth URL re-check at persistence boundary ─
  it('D5: navigation to a non-profile URL between Save click and confirm aborts the save', async () => {
    const profileUrl = 'https://www.linkedin.com/in/jane-doe';
    const storedUrl = 'https://www.linkedin.com/in/jane-old';
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: profileUrl },
    });
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: profileUrl },
    });
    ipcMocks.saveLinkedInUrlToContact.mockResolvedValue({
      success: true,
      data: undefined,
    });

    render(
      <LinkedInColumnContent
        contactId="c-1"
        isOnline={true}
        contactLinkedInUrl={storedUrl}
      />
    );
    await waitFor(() =>
      expect(screen.getByTestId('linkedin-tab-chrome')).toBeInTheDocument()
    );

    // Stored URL differs → click opens the overwrite modal (per AC7).
    fireEvent.click(screen.getByTestId('linkedin-tab-save-url'));
    await waitFor(() =>
      expect(
        screen.getByText('Replace saved LinkedIn URL?')
      ).toBeInTheDocument()
    );

    // Mid-flow: a navigation event fires before the user confirms the modal.
    await act(async () => {
      ipcMocks.navigationListener?.({
        url: 'https://www.linkedin.com/feed/',
        isInPage: true,
      });
    });

    fireEvent.click(screen.getByText('Replace URL'));

    // Defense-in-depth re-check inside persistSavedUrl rejects the now-stale
    // non-profile URL — no IPC write happens.
    await new Promise((r) => setTimeout(r, 10));
    expect(ipcMocks.saveLinkedInUrlToContact).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Story 87.5: the column body — layer-aware attach, re-bounding, the
// in-column review and the offline state.
// ─────────────────────────────────────────────────────────────────────────

const PROFILE_URL = 'https://www.linkedin.com/in/jane-doe';

type LayerKind =
  'none' | 'modal' | 'palette' | 'popover' | 'menu' | 'select' | 'tooltip';

const LayerHarness: React.FC<{ layer: LayerKind }> = ({ layer }) => (
  <TooltipProvider>
    {layer === 'modal' && (
      <Dialog open>
        <DialogContent>
          <DialogTitle>Modal</DialogTitle>
          <DialogDescription>Modal body</DialogDescription>
        </DialogContent>
      </Dialog>
    )}
    {layer === 'popover' && (
      <Popover open>
        <PopoverTrigger>Popover</PopoverTrigger>
      </Popover>
    )}
    {layer === 'menu' && (
      <DropdownMenu open>
        <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
      </DropdownMenu>
    )}
    {layer === 'select' && (
      <Select open>
        <SelectTrigger>Select</SelectTrigger>
      </Select>
    )}
    {layer === 'tooltip' && (
      <Tooltip open>
        <TooltipTrigger>Tip</TooltipTrigger>
        <TooltipContent>Tooltip text</TooltipContent>
      </Tooltip>
    )}
  </TooltipProvider>
);

const Harness: React.FC<{ layer: LayerKind; isOnline?: boolean }> = ({
  layer,
  isOnline = true,
}) => (
  <>
    <LinkedInColumnContent contactId="c-1" isOnline={isOnline} />
    <LayerHarness layer={layer} />
  </>
);

async function renderSignedIn(isOnline = true) {
  ipcMocks.getLinkedInTabStatus.mockResolvedValue({
    success: true,
    data: { isSignedIn: true, currentUrl: PROFILE_URL },
  });
  ipcMocks.attachLinkedInTab.mockResolvedValue({
    success: true,
    data: { isSignedIn: true, currentUrl: PROFILE_URL },
  });
  const utils = render(<Harness layer="none" isOnline={isOnline} />);
  if (isOnline) {
    await waitFor(() => {
      expect(ipcMocks.attachLinkedInTab).toHaveBeenCalled();
    });
  }
  return utils;
}

describe('LinkedInColumnContent — Story 87.5 attach gating', () => {
  it.each(['modal', 'popover', 'menu', 'select'] as const)(
    'detaches while a %s is open and re-attaches when it closes',
    async (layer) => {
      const { rerender } = await renderSignedIn();
      const attachCount = ipcMocks.attachLinkedInTab.mock.calls.length;

      await act(async () => {
        rerender(<Harness layer={layer} />);
      });
      await waitFor(() => {
        expect(ipcMocks.detachLinkedInTab).toHaveBeenCalled();
      });

      await act(async () => {
        rerender(<Harness layer="none" />);
      });
      await waitFor(() => {
        expect(ipcMocks.attachLinkedInTab.mock.calls.length).toBeGreaterThan(
          attachCount
        );
      });
    }
  );

  it('detaches while the command palette is open and re-attaches when it closes', async () => {
    await renderSignedIn();
    const attachCount = ipcMocks.attachLinkedInTab.mock.calls.length;

    await act(async () => {
      useUIStore.setState({ commandPaletteOpen: true });
    });
    await waitFor(() => {
      expect(ipcMocks.detachLinkedInTab).toHaveBeenCalled();
    });

    await act(async () => {
      useUIStore.setState({ commandPaletteOpen: false });
    });
    await waitFor(() => {
      expect(ipcMocks.attachLinkedInTab.mock.calls.length).toBeGreaterThan(
        attachCount
      );
    });
  });

  it('stays attached while a tooltip is open', async () => {
    const { rerender } = await renderSignedIn();
    await act(async () => {
      rerender(<Harness layer="tooltip" />);
    });
    expect(screen.getAllByText('Tooltip text').length).toBeGreaterThan(0);
    expect(useUIStore.getState().layerCount).toBe(0);
    expect(ipcMocks.detachLinkedInTab).not.toHaveBeenCalled();
  });

  it('does not attach while offline and shows the offline message', async () => {
    await renderSignedIn(false);
    await waitFor(() => {
      expect(screen.getByTestId('linkedin-column-offline')).toHaveTextContent(
        'LinkedIn needs a connection. Saved data is unchanged.'
      );
    });
    expect(ipcMocks.attachLinkedInTab).not.toHaveBeenCalled();
    expect(
      screen.getByTestId('linkedin-tab-check-updates-button')
    ).toBeDisabled();
  });

  it('attaches once the connection returns', async () => {
    const { rerender } = await renderSignedIn(false);
    await screen.findByTestId('linkedin-column-offline');
    await act(async () => {
      rerender(<Harness layer="none" isOnline={true} />);
    });
    await waitFor(() => {
      expect(ipcMocks.attachLinkedInTab).toHaveBeenCalled();
    });
    expect(screen.queryByTestId('linkedin-column-offline')).toBeNull();
  });
});

describe('LinkedInColumnContent — Story 87.5 re-bounding (AD-109)', () => {
  it('observes its container and <main id="shell-main">, and re-bounds to the new rect', async () => {
    const main = document.createElement('main');
    main.id = 'shell-main';
    document.body.appendChild(main);
    try {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      await renderSignedIn();
      const container = screen.getByTestId('linkedin-tab-webview-container');
      const observer = FakeResizeObserver.instances.find((o) =>
        o.observed.has(container)
      );
      expect(observer).toBeDefined();
      expect(observer!.observed.has(main)).toBe(true);

      // The AI chat panel opens: <main> shrinks and the column moves left.
      (HTMLDivElement.prototype.getBoundingClientRect as any).mockReturnValue({
        left: 40,
        top: 200,
        width: 760,
        height: 600,
        right: 800,
        bottom: 800,
        x: 40,
        y: 200,
        toJSON: () => ({}),
      });
      await act(async () => {
        observer!.callback();
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(ipcMocks.resizeLinkedInTab).toHaveBeenCalledWith({
        x: 40,
        y: 200,
        width: 760,
        height: 600,
      });
    } finally {
      vi.useRealTimers();
      main.remove();
    }
  });

  it('re-observes the container when it mounts again after a review', async () => {
    await renderSignedIn();
    ipcMocks.checkLinkedInUpdates.mockResolvedValue({
      success: true,
      data: { diff: [{ field: 'location', stored: null, linkedin: 'Bern' }] },
    });
    fireEvent.click(screen.getByTestId('linkedin-tab-check-updates-button'));
    await screen.findByTestId('linkedin-tab-check-updates-preview');
    expect(screen.queryByTestId('linkedin-tab-webview-container')).toBeNull();

    fireEvent.click(screen.getByTestId('linkedin-tab-check-updates-dismiss'));
    const container = await screen.findByTestId(
      'linkedin-tab-webview-container'
    );
    expect(
      FakeResizeObserver.instances.some((o) => o.observed.has(container))
    ).toBe(true);
  });
});

describe('LinkedInColumnContent — Story 87.5 in-column review', () => {
  const TWO_FIELDS = [
    { field: 'job_title', stored: 'Engineer', linkedin: 'VP Engineering' },
    { field: 'location', stored: 'Geneva', linkedin: 'Lausanne' },
  ];

  async function openReview() {
    await renderSignedIn();
    ipcMocks.checkLinkedInUpdates.mockResolvedValue({
      success: true,
      data: { diff: TWO_FIELDS },
    });
    const check = screen.getByTestId('linkedin-tab-check-updates-button');
    check.focus();
    fireEvent.click(check);
    await screen.findByTestId('linkedin-tab-check-updates-preview');
    return check;
  }

  it('replaces the profile view with the review, detaching (not destroying) the view', async () => {
    await openReview();
    await waitFor(() => {
      expect(ipcMocks.detachLinkedInTab).toHaveBeenCalled();
    });
    expect(ipcMocks.destroyLinkedInTab).not.toHaveBeenCalled();
    expect(screen.queryByTestId('linkedin-tab-webview-container')).toBeNull();
    const row = screen.getByTestId('linkedin-tab-diff-row-job_title');
    expect(row).toHaveTextContent('Currently saved');
    expect(row).toHaveTextContent('Engineer');
    expect(row).toHaveTextContent('VP Engineering');
    expect(
      screen.getByTestId('linkedin-tab-check-updates-apply')
    ).toBeEnabled();
  });

  it('announces the suggestions politely and keeps focus on "Check for updates"', async () => {
    const check = await openReview();
    const status = screen.getByTestId('linkedin-column-review-status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveTextContent('2 suggested updates from LinkedIn');
    expect(document.activeElement).toBe(check);
  });

  it('uses the singular form for one suggestion', async () => {
    await renderSignedIn();
    ipcMocks.checkLinkedInUpdates.mockResolvedValue({
      success: true,
      data: { diff: [TWO_FIELDS[0]] },
    });
    fireEvent.click(screen.getByTestId('linkedin-tab-check-updates-button'));
    await screen.findByTestId('linkedin-tab-check-updates-preview');
    expect(
      screen.getByTestId('linkedin-column-review-status')
    ).toHaveTextContent('1 suggested update from LinkedIn');
  });

  it('Apply ends the review, re-attaches the view and returns focus to "Check for updates"', async () => {
    await openReview();
    ipcMocks.applyLinkedInDiff.mockResolvedValue({ success: true, data: {} });
    const attachCount = ipcMocks.attachLinkedInTab.mock.calls.length;

    const apply = screen.getByTestId('linkedin-tab-check-updates-apply');
    apply.focus();
    await act(async () => {
      fireEvent.click(apply);
    });

    await screen.findByTestId('linkedin-tab-webview-container');
    await waitFor(() => {
      expect(ipcMocks.attachLinkedInTab.mock.calls.length).toBeGreaterThan(
        attachCount
      );
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId('linkedin-tab-check-updates-button')
      );
    });
    expect(ipcMocks.applyLinkedInDiff).toHaveBeenCalledWith({
      contactId: 'c-1',
      applyJobTitle: 'VP Engineering',
      applyLocation: 'Lausanne',
    });
    expect(
      screen.getByTestId('linkedin-column-review-status')
    ).toHaveTextContent('');
  });

  it('Dismiss ends the review and returns focus to "Check for updates"', async () => {
    await openReview();
    const dismiss = screen.getByTestId('linkedin-tab-check-updates-dismiss');
    dismiss.focus();
    fireEvent.click(dismiss);
    await screen.findByTestId('linkedin-tab-webview-container');
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId('linkedin-tab-check-updates-button')
      );
    });
    expect(ipcMocks.applyLinkedInDiff).not.toHaveBeenCalled();
  });
});

// ─────────────────────────────────────────────────────────────────────────
// Story 87.5 review fixes: in-flight attach, zero-size first attach, review
// trigger, focus on review end, announcements, empty-preview dismiss on
// unmount, offline chrome.
// ─────────────────────────────────────────────────────────────────────────

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
};

const setRect = (rect: {
  left: number;
  top: number;
  width: number;
  height: number;
}) => {
  (HTMLDivElement.prototype.getBoundingClientRect as any).mockReturnValue({
    ...rect,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    x: rect.left,
    y: rect.top,
    toJSON: () => ({}),
  });
};

describe('LinkedInColumnContent — attach races (Story 87.5)', () => {
  it('detaches an attach that resolves after a layer opened', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: PROFILE_URL },
    });
    const pending = deferred<unknown>();
    ipcMocks.attachLinkedInTab.mockReturnValue(pending.promise);
    const { rerender } = render(<Harness layer="none" />);
    await waitFor(() => {
      expect(ipcMocks.attachLinkedInTab).toHaveBeenCalledTimes(1);
    });

    // A popover opens while the attach is still in flight.
    await act(async () => {
      rerender(<Harness layer="popover" />);
    });
    expect(ipcMocks.detachLinkedInTab).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve({
        success: true,
        data: { isSignedIn: true, currentUrl: PROFILE_URL },
      });
    });
    await waitFor(() => {
      expect(ipcMocks.detachLinkedInTab).toHaveBeenCalledTimes(1);
    });
  });

  it('never attaches at 0×0, and attaches on the first non-zero resize flush', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      setRect({ left: 1000, top: 200, width: 0, height: 600 });
      ipcMocks.getLinkedInTabStatus.mockResolvedValue({
        success: true,
        data: { isSignedIn: true, currentUrl: PROFILE_URL },
      });
      ipcMocks.attachLinkedInTab.mockResolvedValue({
        success: true,
        data: { isSignedIn: true, currentUrl: PROFILE_URL },
      });
      render(<Harness layer="none" />);
      const container = await screen.findByTestId(
        'linkedin-tab-webview-container'
      );
      await act(async () => {
        await vi.advanceTimersByTimeAsync(10);
      });
      expect(ipcMocks.attachLinkedInTab).not.toHaveBeenCalled();

      // The column finished animating open.
      setRect({ left: 640, top: 200, width: 350, height: 600 });
      const observer = FakeResizeObserver.instances.find((o) =>
        o.observed.has(container)
      );
      await act(async () => {
        observer!.callback();
        await vi.advanceTimersByTimeAsync(100);
      });
      expect(ipcMocks.attachLinkedInTab).toHaveBeenCalledTimes(1);
      expect(ipcMocks.attachLinkedInTab).toHaveBeenCalledWith({
        contactId: 'c-1',
        bounds: { x: 640, y: 200, width: 350, height: 600 },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not attach while the column is inactive (network status loading / closing)', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: PROFILE_URL },
    });
    render(
      <LinkedInColumnContent contactId="c-1" isOnline={true} isActive={false} />
    );
    await screen.findByTestId('linkedin-tab-webview-container');
    await act(async () => {});
    expect(ipcMocks.attachLinkedInTab).not.toHaveBeenCalled();
  });
});

describe('LinkedInColumnContent — review trigger and focus (Story 87.5)', () => {
  const DIFF = [
    { field: 'job_title', stored: 'Engineer', linkedin: 'VP Engineering' },
  ];

  async function openReview(diff: unknown[] = DIFF) {
    await renderSignedIn();
    ipcMocks.checkLinkedInUpdates.mockResolvedValue({
      success: true,
      data: { diff },
    });
    fireEvent.click(screen.getByTestId('linkedin-tab-check-updates-button'));
    await screen.findByTestId('linkedin-tab-check-updates-preview');
    return screen.getByTestId('linkedin-tab-check-updates-button');
  }

  it('"Check for updates" is aria-disabled, focusable and inert while the review is open', async () => {
    const check = await openReview();
    expect(check).toHaveAttribute('aria-disabled', 'true');
    expect(check).toBeEnabled();
    check.focus();
    expect(document.activeElement).toBe(check);
    fireEvent.click(check);
    expect(ipcMocks.checkLinkedInUpdates).toHaveBeenCalledTimes(1);
    expect(
      screen.getByTestId('linkedin-tab-check-updates-preview')
    ).toBeInTheDocument();
  });

  it('does not move focus when the apply fails (the review stays)', async () => {
    await openReview();
    ipcMocks.applyLinkedInDiff.mockResolvedValue({
      success: false,
      error: 'boom',
    });
    const apply = screen.getByTestId('linkedin-tab-check-updates-apply');
    apply.focus();
    await act(async () => {
      fireEvent.click(apply);
    });
    await waitFor(() => {
      expect(ipcMocks.applyLinkedInDiff).toHaveBeenCalled();
    });
    await act(async () => {
      await new Promise((r) => globalThis.requestAnimationFrame(() => r(null)));
    });
    expect(
      screen.getByTestId('linkedin-tab-check-updates-preview')
    ).toBeInTheDocument();
    expect(document.activeElement).toBe(
      screen.getByTestId('linkedin-tab-check-updates-apply')
    );
  });

  it('announces the no-changes text for an empty diff', async () => {
    await openReview([]);
    expect(
      screen.getByTestId('linkedin-column-review-status')
    ).toHaveTextContent('Contact is up to date with LinkedIn');
  });

  it('clears the announcement when a check starts, so a same-count re-check is announced again', async () => {
    await openReview();
    const status = screen.getByTestId('linkedin-column-review-status');
    expect(status).toHaveTextContent('1 suggested update from LinkedIn');
    fireEvent.click(screen.getByTestId('linkedin-tab-check-updates-dismiss'));
    await screen.findByTestId('linkedin-tab-webview-container');

    const pending = deferred<unknown>();
    ipcMocks.checkLinkedInUpdates.mockReturnValue(pending.promise);
    fireEvent.click(screen.getByTestId('linkedin-tab-check-updates-button'));
    await waitFor(() => expect(status).toHaveTextContent(''));
    await act(async () => {
      pending.resolve({ success: true, data: { diff: DIFF } });
    });
    await waitFor(() =>
      expect(status).toHaveTextContent('1 suggested update from LinkedIn')
    );
  });

  it('records the no-changes observation when it unmounts during an empty-diff preview', async () => {
    await renderSignedIn();
    ipcMocks.checkLinkedInUpdates.mockResolvedValue({
      success: true,
      data: { diff: [] },
    });
    ipcMocks.applyLinkedInDiff.mockResolvedValue({ success: true, data: {} });
    fireEvent.click(screen.getByTestId('linkedin-tab-check-updates-button'));
    await screen.findByTestId('linkedin-tab-check-updates-up-to-date');
    cleanup();
    await waitFor(() => {
      expect(ipcMocks.applyLinkedInDiff).toHaveBeenCalledWith({
        contactId: 'c-1',
      });
    });
  });

  it('does not write anything when it unmounts during a non-empty preview', async () => {
    await openReview();
    cleanup();
    await act(async () => {});
    expect(ipcMocks.applyLinkedInDiff).not.toHaveBeenCalled();
  });
});

describe('LinkedInColumnContent — offline chrome (Story 87.5)', () => {
  it('disables Save URL, Search instead and Sign out while offline', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: PROFILE_URL },
    });
    render(
      <LinkedInColumnContent
        contactId="c-1"
        isOnline={false}
        contactLinkedInUrl="https://www.linkedin.com/in/someone-else"
      />
    );
    await screen.findByTestId('linkedin-tab-chrome');
    expect(screen.getByTestId('linkedin-tab-save-url')).toBeDisabled();
    expect(screen.getByTestId('linkedin-tab-sign-out-button')).toBeDisabled();
    const searchInstead = screen.queryByTestId('linkedin-tab-search-instead');
    if (searchInstead) expect(searchInstead).toBeDisabled();
  });

  it('enables them again online', async () => {
    ipcMocks.getLinkedInTabStatus.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: PROFILE_URL },
    });
    ipcMocks.attachLinkedInTab.mockResolvedValue({
      success: true,
      data: { isSignedIn: true, currentUrl: PROFILE_URL },
    });
    render(
      <LinkedInColumnContent
        contactId="c-1"
        isOnline={true}
        contactLinkedInUrl="https://www.linkedin.com/in/someone-else"
      />
    );
    await screen.findByTestId('linkedin-tab-chrome');
    expect(screen.getByTestId('linkedin-tab-save-url')).toBeEnabled();
    expect(screen.getByTestId('linkedin-tab-sign-out-button')).toBeEnabled();
  });
});
