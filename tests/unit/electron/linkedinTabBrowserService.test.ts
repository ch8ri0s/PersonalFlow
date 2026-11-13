// SPDX-License-Identifier: EUPL-1.2
// @vitest-environment node
/**
 * Unit tests for `LinkedInTabBrowserService` (Story 44.1).
 *
 * The service wraps an Electron `WebContentsView` attached to the main
 * `BrowserWindow`. We mock the `electron` module so the test runs in a
 * pure node context — `BrowserWindow`, `WebContentsView` and
 * `session.fromPartition` are all replaced with vi-tracked stand-ins.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// ── Hoisted mock state ────────────────────────────────────────────────────
// `vi.hoisted` runs before any imports, so the `vi.mock('electron', ...)`
// factory below can safely reach into this state.
const electronMockState = vi.hoisted(() => {
  const cookieStore: Array<{
    name: string;
    value: string;
    expirationDate?: number;
  }> = [];

  const navigationHandlers: {
    didNavigate: null | ((event: unknown, url: string) => void);
    didNavigateInPage: null | ((event: unknown, url: string) => void);
    beforeInput: null | ((event: unknown, input: unknown) => void);
  } = { didNavigate: null, didNavigateInPage: null, beforeInput: null };

  const state = {
    cookieStore,
    navigationHandlers,
    capturedWebPreferences: null as Record<string, unknown> | null,
    // Filled in by the vi.mock factory below — they need to be vi.fn()s but
    // hoisted blocks can't import vitest. We attach them once the test file's
    // top-level code runs.
    clearStorageData: null as any,
    cookiesGet: null as any,
    fromPartition: null as any,
  };
  return state;
});

vi.mock('electron', () => {
  electronMockState.clearStorageData = vi.fn().mockResolvedValue(undefined);
  electronMockState.cookiesGet = vi
    .fn()
    .mockImplementation(async () => electronMockState.cookieStore);
  electronMockState.fromPartition = vi.fn().mockReturnValue({
    cookies: { get: electronMockState.cookiesGet },
    clearStorageData: electronMockState.clearStorageData,
    // createView() installs the network-allowlist guard on this partition
    // (Story 6-11) — the embedded tab has its own session, so the default
    // session's guard does not cover it.
    webRequest: { onBeforeRequest: vi.fn() },
  });

  class WebContentsViewMock {
    webContents: any;
    setBounds = vi.fn();
    constructor(opts: { webPreferences?: Record<string, unknown> } = {}) {
      electronMockState.capturedWebPreferences = opts.webPreferences ?? null;

      this.webContents = {
        url: '',
        isDestroyed: vi.fn().mockReturnValue(false),
        loadURL: vi.fn().mockImplementation(async (url: string) => {
          this.webContents.url = url;
        }),
        getURL: vi.fn().mockImplementation(() => this.webContents.url),
        removeAllListeners: vi.fn(),
        close: vi.fn(),
        // Story 44.3: tests override this per-case via mockResolvedValueOnce
        // / mockRejectedValueOnce on the WebContentsView's webContents.
        executeJavaScript: vi.fn().mockResolvedValue(null),
        // Story 87.12: keyboard focus into / out of the view.
        focus: vi.fn(),
        isFocused: vi.fn().mockReturnValue(false),
        on: vi.fn().mockImplementation((event: string, handler: any) => {
          if (event === 'did-navigate') {
            electronMockState.navigationHandlers.didNavigate = handler;
          } else if (event === 'did-navigate-in-page') {
            electronMockState.navigationHandlers.didNavigateInPage = handler;
          } else if (event === 'before-input-event') {
            electronMockState.navigationHandlers.beforeInput = handler;
          }
        }),
      };
    }
  }

  return {
    WebContentsView: WebContentsViewMock,
    BrowserWindow: vi.fn(),
    // `readProfileFields` loads the shared-extractor bundle via
    // `app.isPackaged` + `app.getAppPath()`. Under vitest we resolve
    // to the project root so the real committed bundle file at
    // `extensions/linkedin/content/_shared-extractor.bundle.js` is
    // reachable from disk without packaging.
    app: {
      isPackaged: false,
      getAppPath: vi.fn().mockReturnValue(process.cwd()),
    },
    session: {
      fromPartition: electronMockState.fromPartition,
    },
  };
});

import {
  LinkedInTabBrowserService,
  matchForwardedKey,
} from '../../../src/electron/services/linkedinTabBrowserService';

const PARTITION = 'persist:linkedin-tab';
const LOGIN_URL = 'https://www.linkedin.com/login';

// ── Helpers ──────────────────────────────────────────────────────────────

function makeFakeWindow() {
  const children: any[] = [];
  const listeners: Record<string, Array<(...args: unknown[]) => void>> = {};

  const win = {
    contentView: {
      get children() {
        return children;
      },
      addChildView: vi.fn().mockImplementation((view: any) => {
        children.push(view);
      }),
      removeChildView: vi.fn().mockImplementation((view: any) => {
        const idx = children.indexOf(view);
        if (idx >= 0) children.splice(idx, 1);
      }),
    },
    isDestroyed: vi.fn().mockReturnValue(false),
    // Story 87.12: the app window's own webContents (refocus target).
    webContents: {
      focus: vi.fn(),
      isDestroyed: vi.fn().mockReturnValue(false),
    },
    on: vi.fn().mockImplementation((event: string, handler: any) => {
      listeners[event] ??= [];
      listeners[event].push(handler);
    }),
    removeListener: vi
      .fn()
      .mockImplementation((event: string, handler: any) => {
        const arr = listeners[event];
        if (!arr) return;
        const idx = arr.indexOf(handler);
        if (idx >= 0) arr.splice(idx, 1);
      }),
    emit: (event: string, ...args: unknown[]) => {
      (listeners[event] ?? []).forEach((h) => h(...args));
    },
  };

  return win;
}

function bounds(
  overrides: Partial<{
    x: number;
    y: number;
    width: number;
    height: number;
  }> = {}
) {
  return { x: 0, y: 0, width: 800, height: 600, ...overrides };
}

// ── Tests ────────────────────────────────────────────────────────────────

describe('LinkedInTabBrowserService', () => {
  let service: LinkedInTabBrowserService;

  beforeEach(() => {
    // Reset shared state between tests.
    electronMockState.cookieStore.length = 0;
    electronMockState.capturedWebPreferences = null;
    electronMockState.navigationHandlers.didNavigate = null;
    electronMockState.navigationHandlers.didNavigateInPage = null;
    electronMockState.navigationHandlers.beforeInput = null;
    electronMockState.clearStorageData.mockClear();
    electronMockState.cookiesGet.mockClear();
    electronMockState.fromPartition.mockClear();
    service = new LinkedInTabBrowserService();
  });

  afterEach(() => {
    try {
      service.destroy();
    } catch {
      // already destroyed in some tests
    }
  });

  describe('attach()', () => {
    it('creates the WebContentsView with the correct sandbox webPreferences', async () => {
      const win = makeFakeWindow();

      await service.attach(win as any, bounds());

      const captured = electronMockState.capturedWebPreferences;
      expect(captured).toEqual({
        partition: PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      });
      // CRITICAL: no preload key — the LinkedIn renderer must be fully isolated.
      expect(captured && 'preload' in captured).toBe(false);
    });

    it('adds the view to window.contentView and applies setBounds', async () => {
      const win = makeFakeWindow();
      const rect = bounds({ x: 10, y: 20, width: 500, height: 400 });

      await service.attach(win as any, rect);

      expect(win.contentView.addChildView).toHaveBeenCalledTimes(1);
      const view = win.contentView.children[0];
      expect(view).toBeDefined();
      expect(view.setBounds).toHaveBeenCalledWith(rect);
    });

    it('navigates to the LinkedIn login URL when not signed in', async () => {
      const win = makeFakeWindow();

      await service.attach(win as any, bounds());

      const view = win.contentView.children[0];
      expect(view.webContents.loadURL).toHaveBeenCalledWith(LOGIN_URL);
    });

    it('navigates to /feed (not /login) when already signed in', async () => {
      electronMockState.cookieStore.push({
        name: 'li_at',
        value: 'cookie-value',
        expirationDate: Math.floor(Date.now() / 1000) + 3600,
      });
      const win = makeFakeWindow();

      await service.attach(win as any, bounds());

      const view = win.contentView.children[0];
      expect(view.webContents.loadURL).toHaveBeenCalledTimes(1);
      expect(view.webContents.loadURL).toHaveBeenCalledWith(
        'https://www.linkedin.com/feed/'
      );
      expect(view.webContents.loadURL).not.toHaveBeenCalledWith(LOGIN_URL);
    });

    it('does not re-add the view to contentView on a second attach', async () => {
      const win = makeFakeWindow();

      await service.attach(win as any, bounds());
      await service.attach(win as any, bounds({ x: 50 }));

      expect(win.contentView.addChildView).toHaveBeenCalledTimes(1);
      const view = win.contentView.children[0];
      expect(view.setBounds).toHaveBeenCalledWith(bounds({ x: 50 }));
    });
  });

  describe('isSignedIn()', () => {
    it('returns true when an unexpired li_at cookie is present', async () => {
      electronMockState.cookieStore.push({
        name: 'li_at',
        value: 'token',
        expirationDate: Math.floor(Date.now() / 1000) + 3600,
      });

      await expect(service.isSignedIn()).resolves.toBe(true);
      expect(electronMockState.fromPartition).toHaveBeenCalledWith(PARTITION);
    });

    it('returns true for session cookies (no expirationDate)', async () => {
      electronMockState.cookieStore.push({
        name: 'li_at',
        value: 'session-token',
      });

      await expect(service.isSignedIn()).resolves.toBe(true);
    });

    it('returns false when the cookie is missing', async () => {
      // cookieStore is empty.
      await expect(service.isSignedIn()).resolves.toBe(false);
    });

    it('returns false when the cookie is expired', async () => {
      electronMockState.cookieStore.push({
        name: 'li_at',
        value: 'token',
        // 1h ago — expirationDate * 1000 < Date.now()
        expirationDate: Math.floor(Date.now() / 1000) - 3600,
      });

      await expect(service.isSignedIn()).resolves.toBe(false);
    });

    it('returns false when the cookie has no value', async () => {
      electronMockState.cookieStore.push({
        name: 'li_at',
        value: '',
        expirationDate: Math.floor(Date.now() / 1000) + 3600,
      });

      await expect(service.isSignedIn()).resolves.toBe(false);
    });
  });

  describe('signOut()', () => {
    it('clears the partition cookies and re-navigates to /login', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());

      const view = win.contentView.children[0];
      view.webContents.loadURL.mockClear();

      await service.signOut();

      expect(electronMockState.fromPartition).toHaveBeenCalledWith(PARTITION);
      expect(electronMockState.clearStorageData).toHaveBeenCalledTimes(1);
      const callArg = electronMockState.clearStorageData.mock.calls[0][0];
      expect(callArg.storages).toContain('cookies');

      expect(view.webContents.loadURL).toHaveBeenCalledWith(LOGIN_URL);
    });

    it('detaches the view from the host window so the renderer empty-state UI is not occluded', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      expect(win.contentView.children).toHaveLength(1);

      await service.signOut();

      // After signOut the WebContentsView must be removed from the
      // window so the renderer's empty-state UI is not overlaid by the
      // LinkedIn /login page Chromium just loaded.
      expect(win.contentView.removeChildView).toHaveBeenCalledWith(view);
      expect(win.contentView.children).toHaveLength(0);
      // Detach must NOT destroy the underlying renderer — sign-in
      // recreates the attached state by re-attaching the same view.
      expect(view.webContents.close).not.toHaveBeenCalled();
    });
  });

  describe('detach()', () => {
    it('removes the view from window.contentView but does not close webContents', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      expect(win.contentView.children).toHaveLength(1);

      service.detach();

      expect(win.contentView.removeChildView).toHaveBeenCalledWith(view);
      expect(win.contentView.children).toHaveLength(0);
      // Detach must NOT destroy the underlying renderer.
      expect(view.webContents.close).not.toHaveBeenCalled();
      expect(view.webContents.removeAllListeners).not.toHaveBeenCalled();
    });

    it('is safe to call without a prior attach', () => {
      expect(() => service.detach()).not.toThrow();
    });
  });

  describe('destroy()', () => {
    it('removes listeners and closes the underlying webContents', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];

      service.destroy();

      expect(view.webContents.removeAllListeners).toHaveBeenCalledTimes(1);
      expect(view.webContents.close).toHaveBeenCalledTimes(1);
    });

    it('is idempotent (second destroy is a no-op)', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];

      service.destroy();
      service.destroy();

      expect(view.webContents.close).toHaveBeenCalledTimes(1);
    });
  });

  describe('navigation listeners', () => {
    it('emits sign-in-detected from did-navigate when URL matches and li_at present', async () => {
      const win = makeFakeWindow();
      electronMockState.cookieStore.push({
        name: 'li_at',
        value: 'token',
        expirationDate: Math.floor(Date.now() / 1000) + 3600,
      });

      await service.attach(win as any, bounds());

      const onSignIn = vi.fn();
      service.on('sign-in-detected', onSignIn);

      const handler = electronMockState.navigationHandlers.didNavigate;
      expect(handler).not.toBeNull();
      handler!({}, 'https://www.linkedin.com/feed/');

      // sign-in-detected emission is async (awaits isSignedIn).
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      expect(onSignIn).toHaveBeenCalledWith({
        url: 'https://www.linkedin.com/feed/',
      });
    });

    it('emits sign-in-detected from did-navigate-in-page on /in/<vanity>', async () => {
      const win = makeFakeWindow();
      electronMockState.cookieStore.push({
        name: 'li_at',
        value: 'token',
        expirationDate: Math.floor(Date.now() / 1000) + 3600,
      });

      await service.attach(win as any, bounds());

      const onSignIn = vi.fn();
      service.on('sign-in-detected', onSignIn);

      const handler = electronMockState.navigationHandlers.didNavigateInPage;
      expect(handler).not.toBeNull();
      handler!({}, 'https://www.linkedin.com/in/johndoe');

      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      expect(onSignIn).toHaveBeenCalledWith({
        url: 'https://www.linkedin.com/in/johndoe',
      });
    });

    it('does NOT emit sign-in-detected for login URLs', async () => {
      const win = makeFakeWindow();
      electronMockState.cookieStore.push({
        name: 'li_at',
        value: 'token',
        expirationDate: Math.floor(Date.now() / 1000) + 3600,
      });

      await service.attach(win as any, bounds());

      const onSignIn = vi.fn();
      service.on('sign-in-detected', onSignIn);

      electronMockState.navigationHandlers.didNavigate!({}, LOGIN_URL);
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      expect(onSignIn).not.toHaveBeenCalled();
    });

    it('does NOT emit sign-in-detected when the cookie is absent', async () => {
      const win = makeFakeWindow();
      // No cookie present.
      await service.attach(win as any, bounds());

      const onSignIn = vi.fn();
      service.on('sign-in-detected', onSignIn);

      electronMockState.navigationHandlers.didNavigate!(
        {},
        'https://www.linkedin.com/feed/'
      );
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));

      expect(onSignIn).not.toHaveBeenCalled();
    });
  });

  /**
   * LinkedIn fires intermediate top-frame `did-navigate` events through
   * its click-tracking / affiliate domain `*.ns1p.net` when the user
   * follows certain links. Those URLs are not pages the user lands on;
   * they're transient hops. Surfacing them in the renderer breaks two
   * surfaces:
   *   1. The chrome bar's URL indicator flickers to a non-LinkedIn host.
   *   2. The "Save URL" gate can no longer match the displayed page
   *      against the contact's saved URL (so the bar stays expanded
   *      even though the user IS on the saved profile).
   * The service filters these at the navigation-handler boundary.
   */
  describe('navigation event tracking-host filter', () => {
    it('does NOT emit navigation for tracking redirects (cs.ns1p.net)', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());

      const onNavigation = vi.fn();
      service.on('navigation', onNavigation);

      electronMockState.navigationHandlers.didNavigate!(
        {},
        'https://cs.ns1p.net/abc123'
      );
      // Also covers in-page navigation events going through trackers.
      electronMockState.navigationHandlers.didNavigateInPage!(
        {},
        'https://other-tracker.example.com/'
      );

      expect(onNavigation).not.toHaveBeenCalled();
    });

    it('still emits navigation for linkedin.com and subdomains', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());

      const onNavigation = vi.fn();
      service.on('navigation', onNavigation);

      electronMockState.navigationHandlers.didNavigate!(
        {},
        'https://www.linkedin.com/in/petar-photos/'
      );

      expect(onNavigation).toHaveBeenCalledWith({
        url: 'https://www.linkedin.com/in/petar-photos/',
        isInPage: false,
      });
    });

    it('getCurrentUrl() keeps the last linkedin.com URL across a tracking hop', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];

      // First, a legitimate LinkedIn navigation.
      electronMockState.navigationHandlers.didNavigate!(
        {},
        'https://www.linkedin.com/in/petar-photos/'
      );
      // Then a tracking redirect — webContents.getURL() now reports the
      // tracker URL, but the service should keep the LinkedIn URL.
      view.webContents.url = 'https://cs.ns1p.net/abc123';
      electronMockState.navigationHandlers.didNavigate!(
        {},
        'https://cs.ns1p.net/abc123'
      );

      expect(service.getCurrentUrl()).toBe(
        'https://www.linkedin.com/in/petar-photos/'
      );
    });
  });

  describe('setBounds()', () => {
    it("forwards the bounds rectangle to the view's setBounds()", async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      view.setBounds.mockClear();

      const rect = bounds({ x: 1, y: 2, width: 3, height: 4 });
      service.setBounds(rect);

      expect(view.setBounds).toHaveBeenCalledWith(rect);
    });
  });

  // ── Story 44.2: navigate-to-contact-profile dispatch ─────────────────
  describe('navigateToContactProfile()', () => {
    it('loads the canonicalised stored URL when linkedinUrl is provided', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      view.webContents.loadURL.mockClear();

      await service.navigateToContactProfile({
        linkedinUrl: 'http://www.linkedin.com/in/jane-doe/',
      });

      expect(view.webContents.loadURL).toHaveBeenCalledTimes(1);
      expect(view.webContents.loadURL).toHaveBeenCalledWith(
        'https://www.linkedin.com/in/jane-doe'
      );
    });

    it('loads the people-search URL when only searchQuery is provided', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      view.webContents.loadURL.mockClear();

      await service.navigateToContactProfile({ searchQuery: 'Jane Doe' });

      expect(view.webContents.loadURL).toHaveBeenCalledTimes(1);
      expect(view.webContents.loadURL).toHaveBeenCalledWith(
        'https://www.linkedin.com/search/results/people/?keywords=Jane%20Doe'
      );
    });

    it('prefers linkedinUrl over searchQuery when both are provided', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      view.webContents.loadURL.mockClear();

      await service.navigateToContactProfile({
        linkedinUrl: 'https://www.linkedin.com/in/jane',
        searchQuery: 'Bob Smith',
      });

      expect(view.webContents.loadURL).toHaveBeenCalledWith(
        'https://www.linkedin.com/in/jane'
      );
    });

    it('treats empty/whitespace linkedinUrl as missing and falls back to searchQuery', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      view.webContents.loadURL.mockClear();

      await service.navigateToContactProfile({
        linkedinUrl: '   ',
        searchQuery: 'Jane Doe',
      });

      expect(view.webContents.loadURL).toHaveBeenCalledWith(
        'https://www.linkedin.com/search/results/people/?keywords=Jane%20Doe'
      );
    });

    it('throws when neither linkedinUrl nor searchQuery is provided', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());

      await expect(service.navigateToContactProfile({})).rejects.toThrow();
    });

    it('throws when both linkedinUrl and searchQuery are empty', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());

      await expect(
        service.navigateToContactProfile({ linkedinUrl: '', searchQuery: '' })
      ).rejects.toThrow();
    });
  });

  describe('readProfileFields() — Story 44.3 + Story 44.4', () => {
    /**
     * All-null result shape used by the selector-failure / unattached
     * branches. Story 44.4: 4 fields, camelCase at the service surface.
     */
    const ALL_NULL = {
      company: null,
      jobTitle: null,
      headline: null,
      location: null,
    };

    it('returns the four fields resolved by the injected script (happy path)', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      // The script emits snake_case keys (matching ProfileFieldKey);
      // the service maps the one casing mismatch to `jobTitle`.
      view.webContents.executeJavaScript.mockResolvedValueOnce({
        company: 'Acme Corp',
        job_title: 'CEO',
        headline: 'Helping startups scale via AI',
        location: 'Paris, France',
      });

      const result = await service.readProfileFields();

      expect(view.webContents.executeJavaScript).toHaveBeenCalledTimes(1);
      // Second arg MUST be userGesture=true per AC2 + epic architecture notes.
      const [, userGesture] = view.webContents.executeJavaScript.mock.calls[0];
      expect(userGesture).toBe(true);
      expect(result).toEqual({
        company: 'Acme Corp',
        jobTitle: 'CEO',
        headline: 'Helping startups scale via AI',
        location: 'Paris, France',
      });
    });

    it('preserves partial results (some fields readable, others null)', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      view.webContents.executeJavaScript.mockResolvedValueOnce({
        company: 'Acme Corp',
        job_title: null,
        headline: 'Helping startups scale',
        location: null,
      });

      const result = await service.readProfileFields();

      expect(result).toEqual({
        company: 'Acme Corp',
        jobTitle: null,
        headline: 'Helping startups scale',
        location: null,
      });
    });

    it('returns all-null when the executeJavaScript call throws (selector-failure signal — AC3)', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      view.webContents.executeJavaScript.mockRejectedValueOnce(
        new Error('script error')
      );

      const result = await service.readProfileFields();

      expect(result).toEqual(ALL_NULL);
    });

    it('returns all-null when the script returns a non-object value (defensive)', async () => {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      view.webContents.executeJavaScript.mockResolvedValueOnce('garbage');

      const result = await service.readProfileFields();

      expect(result).toEqual(ALL_NULL);
    });

    it('returns all-null when the view is not attached', async () => {
      // No attach() call.
      const result = await service.readProfileFields();
      expect(result).toEqual(ALL_NULL);
    });
  });

  // ── Story 87.12 — keyboard into and out of the profile view ─────────
  describe('keyboard focus (Story 87.12)', () => {
    type Input = {
      type: string;
      key: string;
      shift?: boolean;
      control?: boolean;
      alt?: boolean;
      meta?: boolean;
      isAutoRepeat?: boolean;
      isComposing?: boolean;
    };
    const primary = process.platform === 'darwin' ? 'meta' : 'control';
    const other = process.platform === 'darwin' ? 'control' : 'meta';

    function input(i: Input) {
      return {
        shift: false,
        control: false,
        alt: false,
        meta: false,
        isAutoRepeat: false,
        ...i,
      };
    }

    async function setup() {
      const win = makeFakeWindow();
      await service.attach(win as any, bounds());
      const view = win.contentView.children[0];
      const forwarded: string[] = [];
      const order: string[] = [];
      win.webContents.focus.mockImplementation(() => order.push('focus'));
      service.on('key-forwarded', ({ key }) => {
        forwarded.push(key);
        order.push(`emit:${key}`);
      });
      const send = (i: Input) => {
        const event = { preventDefault: vi.fn() };
        electronMockState.navigationHandlers.beforeInput?.(event, input(i));
        return event;
      };
      return { win, view, forwarded, order, send };
    }

    it('registers a before-input-event filter on the view', async () => {
      await setup();
      expect(electronMockState.navigationHandlers.beforeInput).toBeTypeOf(
        'function'
      );
    });

    it.each([
      [{ type: 'keyDown', key: 'Escape' }, 'escape'],
      [{ type: 'keyDown', key: 'k', [primary]: true }, 'cmd-k'],
      [{ type: 'keyDown', key: 'K', [primary]: true }, 'cmd-k'],
      [
        { type: 'keyDown', key: 'A', [primary]: true, shift: true },
        'cmd-shift-a',
      ],
    ])(
      'forwards %o as %s with preventDefault after refocusing the app',
      async (i, key) => {
        const { forwarded, order, send } = await setup();
        const event = send(i as Input);
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(forwarded).toEqual([key]);
        expect(order).toEqual(['focus', `emit:${key}`]);
      }
    );

    it.each([
      { type: 'keyDown', key: 'Tab' },
      { type: 'keyDown', key: 'Tab', shift: true },
      { type: 'keyDown', key: 'b', [primary]: true },
      { type: 'keyDown', key: 'k', [other]: true },
      { type: 'keyDown', key: 'k', [primary]: true, shift: true },
      { type: 'keyDown', key: 'k', [primary]: true, alt: true },
      { type: 'keyDown', key: 'k', [primary]: true, [other]: true },
      { type: 'keyDown', key: 'a', [primary]: true },
      { type: 'keyDown', key: 'a', shift: true, [other]: true },
      { type: 'keyDown', key: 'Escape', shift: true },
      { type: 'keyDown', key: 'Escape', [primary]: true },
      { type: 'keyDown', key: 'x' },
      { type: 'keyDown', key: 'Enter' },
      { type: 'char', key: 'k', [primary]: true },
    ])('passes %o through untouched', async (i) => {
      const { win, forwarded, send } = await setup();
      const event = send(i as Input);
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(forwarded).toEqual([]);
      expect(win.webContents.focus).not.toHaveBeenCalled();
    });

    it.each([
      { type: 'keyDown', key: 'Escape' },
      { type: 'keyDown', key: 'k', [primary]: true },
      { type: 'keyDown', key: 'a', [primary]: true, shift: true },
      { type: 'keyUp', key: 'Escape' },
    ])('ignores %o during an IME composition', async (i) => {
      const { win, forwarded, send } = await setup();
      const event = send({ ...(i as Input), isComposing: true });
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(forwarded).toEqual([]);
      expect(win.webContents.focus).not.toHaveBeenCalled();
    });

    it('prevents the matching keyUp without emitting again', async () => {
      const { win, forwarded, send } = await setup();
      const event = send({ type: 'keyUp', key: 'Escape' });
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(forwarded).toEqual([]);
      expect(win.webContents.focus).not.toHaveBeenCalled();
    });

    it('does not re-emit an auto-repeated keyDown', async () => {
      const { forwarded, send } = await setup();
      const event = send({
        type: 'keyDown',
        key: 'Escape',
        isAutoRepeat: true,
      });
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(forwarded).toEqual([]);
    });

    it('uses ⌘ on darwin and Ctrl elsewhere', () => {
      const k = (mods: Partial<Input>) =>
        input({ type: 'keyDown', key: 'k', ...mods });
      expect(matchForwardedKey(k({ meta: true }), 'darwin')).toBe('cmd-k');
      expect(matchForwardedKey(k({ control: true }), 'darwin')).toBeNull();
      expect(matchForwardedKey(k({ control: true }), 'win32')).toBe('cmd-k');
      expect(matchForwardedKey(k({ control: true }), 'linux')).toBe('cmd-k');
      expect(matchForwardedKey(k({ meta: true }), 'linux')).toBeNull();
      const a = input({
        type: 'keyDown',
        key: 'a',
        shift: true,
        control: true,
      });
      expect(matchForwardedKey(a, 'win32')).toBe('cmd-shift-a');
      expect(matchForwardedKey(a, 'darwin')).toBeNull();
    });

    it('focus() focuses the attached view webContents', async () => {
      const { view } = await setup();
      service.focus();
      expect(view.webContents.focus).toHaveBeenCalledTimes(1);
    });

    it('focus() throws NOT_ATTACHED when no view is attached', async () => {
      expect(() => service.focus()).toThrow('NOT_ATTACHED');
      const { view } = await setup();
      service.detach();
      expect(() => service.focus()).toThrow('NOT_ATTACHED');
      expect(view.webContents.focus).not.toHaveBeenCalled();
    });

    it('detach() of a focused view refocuses the app webContents', async () => {
      const { win, view } = await setup();
      view.webContents.isFocused.mockReturnValue(true);
      service.detach();
      expect(win.contentView.removeChildView).toHaveBeenCalledWith(view);
      expect(win.webContents.focus).toHaveBeenCalledTimes(1);
    });

    it('detach() of an unfocused view does not move focus', async () => {
      const { win } = await setup();
      service.detach();
      expect(win.webContents.focus).not.toHaveBeenCalled();
    });
  });
});
