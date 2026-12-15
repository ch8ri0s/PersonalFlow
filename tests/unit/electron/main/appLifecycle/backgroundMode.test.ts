// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 70.6 — close to tray, the quitting flag, background start and the
 * single-instance hand-over, with fake `BrowserWindow` / `Tray` / `app`
 * seams. Matrix rows: Close (access on / off), Update install (flag before
 * close), Second launch, Background start.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  beginAppQuit,
  claimPrimaryInstance,
  createBackgroundMode,
  enforcesSingleInstance,
  isAppQuitting,
  cancelAppQuit,
  type BackgroundModeDeps,
  type BackgroundWindow,
} from '../../../../../src/electron/main/appLifecycle/backgroundMode';
import type { TrayMenuItem } from '../../../../../src/electron/main/appLifecycle/trayMenu';
import {
  OPEN_AGENT_ACCESS_EVENT,
  OPEN_AGENT_ACTIVITY_EVENT,
} from '../../../../../src/shared/ipcChannelAllowlist';

type Listener = (...args: unknown[]) => void;

/** A fake main window that records what was done to it. */
function fakeWindow() {
  const listeners = new Map<string, Listener[]>();
  const state = {
    visible: true,
    destroyed: false,
    minimized: false,
    loading: false,
  };
  const loadWaiters: Array<() => void> = [];
  const window = {
    state,
    sent: [] as string[],
    isDestroyed: () => state.destroyed,
    isMinimized: () => state.minimized,
    restore: vi.fn(() => {
      state.minimized = false;
    }),
    show: vi.fn(() => {
      state.visible = true;
      for (const listener of listeners.get('show') ?? []) listener();
    }),
    hide: vi.fn(() => {
      state.visible = false;
    }),
    focus: vi.fn(),
    on: vi.fn((event: string, listener: Listener) => {
      listeners.set(event, [...(listeners.get(event) ?? []), listener]);
    }),
    webContents: {
      send: vi.fn((channel: string) => {
        window.sent.push(channel);
      }),
      isLoading: () => state.loading,
      once: vi.fn((_event: string, listener: () => void) => {
        loadWaiters.push(listener);
      }),
    },
    /** The page finished loading. */
    finishLoad(): void {
      state.loading = false;
      loadWaiters.splice(0).forEach((listener) => listener());
    },
    emit(event: string): void {
      for (const listener of listeners.get(event) ?? []) listener();
    },
    /** Emits `close`; returns true when it was prevented. */
    close(): boolean {
      let prevented = false;
      for (const listener of listeners.get('close') ?? []) {
        listener({ preventDefault: () => (prevented = true) });
      }
      if (!prevented) state.destroyed = true;
      return prevented;
    },
  };
  return window;
}

describe('backgroundMode (Story 70.6)', () => {
  let accessOn: boolean;
  let window: ReturnType<typeof fakeWindow>;
  let trays: Array<{
    destroy: ReturnType<typeof vi.fn>;
    menu: TrayMenuItem[];
    open: () => void;
  }>;
  let quit: ReturnType<typeof vi.fn>;
  let created: Array<ReturnType<typeof fakeWindow>>;

  function mode(overrides: Partial<BackgroundModeDeps> = {}) {
    const background = createBackgroundMode({
      quit,
      getLocale: () => 'en-US',
      isAccessOn: () => accessOn,
      getWindow: () => window as unknown as BackgroundWindow,
      createWindow: () => {
        window = fakeWindow();
        created.push(window);
        return window as unknown as BackgroundWindow;
      },
      createTray: (labels, menu, open) => {
        const tray = { destroy: vi.fn(), menu, labels, open };
        trays.push(tray);
        return tray;
      },
      platform: 'linux',
      background: false,
      ...overrides,
    });
    background.attachWindow(window as unknown as BackgroundWindow);
    return background;
  }

  function clickTray(label: string): void {
    const item = trays.at(-1)?.menu.find((entry) => entry.label === label);
    if (!item?.click) throw new Error(`no tray item ${label}`);
    item.click();
  }

  beforeEach(() => {
    cancelAppQuit();
    accessOn = false;
    window = fakeWindow();
    trays = [];
    created = [];
    quit = vi.fn();
  });

  describe('close', () => {
    it('access on: the close is prevented, the window hidden and the tray shown', () => {
      accessOn = true;
      const background = mode();
      expect(window.close()).toBe(true);
      expect(window.hide).toHaveBeenCalledTimes(1);
      expect(background.hasTray()).toBe(true);
      expect(trays[0].menu.map((item) => item.label ?? item.type)).toEqual([
        'Open PersonalFLOW',
        'Agent Activity',
        'separator',
        'Quit PersonalFLOW',
      ]);
    });

    it('access off (or unreadable): the window closes as today, no tray', () => {
      const background = mode();
      expect(window.close()).toBe(false);
      expect(window.hide).not.toHaveBeenCalled();
      expect(background.hasTray()).toBe(false);
    });

    it('quitting: the close is never prevented, even with access on', () => {
      accessOn = true;
      mode();
      beginAppQuit();
      expect(isAppQuitting()).toBe(true);
      expect(window.close()).toBe(false);
    });

    it('a second close while hidden keeps a single tray', () => {
      accessOn = true;
      mode();
      window.close();
      window.close();
      expect(trays).toHaveLength(1);
    });
  });

  describe('tray', () => {
    it('Open shows and focuses the window and removes the tray', () => {
      accessOn = true;
      const background = mode();
      window.close();
      clickTray('Open PersonalFLOW');
      expect(window.show).toHaveBeenCalled();
      expect(window.focus).toHaveBeenCalled();
      expect(trays[0].destroy).toHaveBeenCalledTimes(1);
      expect(background.hasTray()).toBe(false);
    });

    it('Agent Activity shows the window, then asks the renderer for the audit log', () => {
      accessOn = true;
      mode();
      window.close();
      clickTray('Agent Activity');
      expect(window.show).toHaveBeenCalled();
      expect(window.sent).toEqual([OPEN_AGENT_ACTIVITY_EVENT]);
    });

    it('Quit calls app.quit', () => {
      accessOn = true;
      mode();
      window.close();
      clickTray('Quit PersonalFLOW');
      expect(quit).toHaveBeenCalledTimes(1);
    });

    it('labels follow the locale (fr)', () => {
      accessOn = true;
      mode({ getLocale: () => 'fr-CH' });
      window.close();
      expect(trays[0].menu[0].label).toBe('Ouvrir PersonalFLOW');
    });

    it('a window shown by any path removes the tray', () => {
      accessOn = true;
      const background = mode();
      window.close();
      window.show();
      expect(background.hasTray()).toBe(false);
    });

    it('a minimized window is restored before it is shown', () => {
      const background = mode();
      window.state.minimized = true;
      background.showWindow();
      expect(window.restore).toHaveBeenCalledTimes(1);
    });
  });

  describe('first-call notice links (Story 71.9)', () => {
    it('openAgentActivity from the tray (window hidden): shows the window, then sends the event', () => {
      accessOn = true;
      const background = mode();
      window.close();
      background.openAgentActivity();
      expect(window.state.visible).toBe(true);
      expect(background.hasTray()).toBe(false);
      expect(window.sent).toEqual([OPEN_AGENT_ACTIVITY_EVENT]);
    });

    it('openAgentAccess from the tray (window hidden): shows the window, then asks for AI Agent Access', () => {
      accessOn = true;
      const background = mode();
      window.close();
      background.openAgentAccess();
      expect(window.show).toHaveBeenCalled();
      expect(window.focus).toHaveBeenCalled();
      expect(background.hasTray()).toBe(false);
      expect(window.sent).toEqual([OPEN_AGENT_ACCESS_EVENT]);
    });

    it('openAgentAccess with no window left creates one and waits for its page', () => {
      const next = fakeWindow();
      next.state.loading = true;
      const background = mode({
        createWindow: () => next as unknown as BackgroundWindow,
      });
      window.close(); // access off: the window is destroyed
      background.openAgentAccess();
      expect(next.show).toHaveBeenCalled();
      expect(next.sent).toEqual([]);
      next.finishLoad();
      expect(next.sent).toEqual([OPEN_AGENT_ACCESS_EVENT]);
    });
  });

  describe('review follow-ups', () => {
    it('a tray that cannot be created lets the close proceed as today', () => {
      accessOn = true;
      mode({
        createTray: () => {
          throw new Error('no tray host');
        },
      });
      expect(window.close()).toBe(false);
      expect(window.hide).not.toHaveBeenCalled();
    });

    it('Windows logoff / shutdown marks the app quitting, so the close is not prevented', () => {
      accessOn = true;
      mode();
      window.emit('query-session-end');
      expect(isAppQuitting()).toBe(true);
      expect(window.close()).toBe(false);
      cancelAppQuit();
      window.emit('session-end');
      expect(isAppQuitting()).toBe(true);
    });

    it('Agent Activity waits for a page still loading, then sends once', () => {
      accessOn = true;
      mode();
      window.close();
      window.state.loading = true;
      clickTray('Agent Activity');
      expect(window.sent).toEqual([]);
      window.finishLoad();
      expect(window.sent).toEqual([OPEN_AGENT_ACTIVITY_EVENT]);
    });

    it('the tray gets the Open action for a Windows left click', () => {
      accessOn = true;
      const background = mode();
      window.close();
      trays[0].open();
      expect(window.state.visible).toBe(true);
      expect(background.hasTray()).toBe(false);
    });

    it('activate while a background start is pending keeps the window hidden', () => {
      window.state.visible = false;
      const background = mode({ background: true });
      background.handleActivate();
      expect(window.show).not.toHaveBeenCalled();
      background.settleBackgroundStart(false);
      background.handleActivate();
      expect(window.show).toHaveBeenCalled();
    });

    it('during a quit, activate and a second launch create or show nothing', () => {
      const background = mode({ platform: 'darwin' });
      window.close();
      beginAppQuit();
      background.handleActivate();
      background.handleSecondInstance(['/app']);
      expect(created).toHaveLength(0);
    });
  });

  describe('window-all-closed', () => {
    it('access off on Windows/Linux: quits as today', () => {
      const quitApp = vi.fn();
      mode().handleWindowAllClosed(quitApp);
      expect(quitApp).toHaveBeenCalledTimes(1);
    });

    it('access off on macOS: stays alive as today', () => {
      const quitApp = vi.fn();
      mode({ platform: 'darwin' }).handleWindowAllClosed(quitApp);
      expect(quitApp).not.toHaveBeenCalled();
    });

    it('access on: stays alive behind the tray', () => {
      accessOn = true;
      const quitApp = vi.fn();
      const background = mode();
      background.handleWindowAllClosed(quitApp);
      expect(quitApp).not.toHaveBeenCalled();
      expect(background.hasTray()).toBe(true);
    });

    it('quitting (update install): does nothing', () => {
      const quitApp = vi.fn();
      const background = mode();
      beginAppQuit();
      background.handleWindowAllClosed(quitApp);
      expect(quitApp).not.toHaveBeenCalled();
      expect(background.hasTray()).toBe(false);
    });
  });

  describe('activate and second instance', () => {
    it('activate shows a hidden window', () => {
      accessOn = true;
      const background = mode();
      window.close();
      background.handleActivate();
      expect(window.state.visible).toBe(true);
      expect(created).toHaveLength(0);
    });

    it('activate recreates a window that was closed, with close-to-tray attached', () => {
      const background = mode({ platform: 'darwin' });
      window.close();
      background.handleActivate();
      expect(created).toHaveLength(1);
      accessOn = true;
      expect(created[0].close()).toBe(true);
    });

    it('a second launch shows and focuses the window', () => {
      accessOn = true;
      const background = mode();
      window.close();
      background.handleSecondInstance(['/app']);
      expect(window.state.visible).toBe(true);
      expect(window.focus).toHaveBeenCalled();
    });

    it('a second launch with --background leaves the window hidden', () => {
      accessOn = true;
      const background = mode();
      window.close();
      background.handleSecondInstance(['/app', '--background']);
      expect(window.state.visible).toBe(false);
      expect(background.hasTray()).toBe(true);
    });
  });

  describe('background start', () => {
    beforeEach(() => {
      window.state.visible = false;
    });

    it('access on: stays hidden and shows the tray', () => {
      const background = mode({ background: true });
      background.settleBackgroundStart(true);
      expect(window.show).not.toHaveBeenCalled();
      expect(background.hasTray()).toBe(true);
    });

    it('access off, unreadable or init failed: shows the window', () => {
      const background = mode({ background: true });
      background.settleBackgroundStart(false);
      expect(window.show).toHaveBeenCalledTimes(1);
      expect(background.hasTray()).toBe(false);
    });

    it('settles once: a later reconcile changes nothing', () => {
      const background = mode({ background: true });
      background.settleBackgroundStart(false);
      background.settleBackgroundStart(true);
      expect(background.hasTray()).toBe(false);
    });

    it('a normal start is never touched', () => {
      const background = mode();
      background.settleBackgroundStart(true);
      expect(background.hasTray()).toBe(false);
      expect(window.show).not.toHaveBeenCalled();
    });

    it('a window shown before the reconcile settles the start', () => {
      const background = mode({ background: true });
      background.handleSecondInstance(['/app']);
      background.settleBackgroundStart(true);
      expect(background.hasTray()).toBe(false);
    });
  });

  describe('macOS login start (open at login)', () => {
    let current: ReturnType<typeof fakeWindow> | null;
    let getLoginItemSettings: ReturnType<typeof vi.fn>;

    /**
     * Before `ready` no main window exists; main creates it later. The fake
     * `app` says whether macOS started this process as a login item.
     */
    function beforeWindow(
      openedAtLogin: boolean,
      overrides: Partial<BackgroundModeDeps> = {}
    ) {
      current = null;
      getLoginItemSettings = vi.fn(() => ({
        openAtLogin: true,
        wasOpenedAtLogin: openedAtLogin,
      }));
      return mode({
        platform: 'darwin',
        getWindow: () => current as unknown as BackgroundWindow | null,
        loginItems: { getLoginItemSettings },
        ...overrides,
      });
    }

    it('opened at login: an early activate creates nothing, the reconcile keeps it behind the tray', () => {
      const background = beforeWindow(true);
      expect(background.beginLoginStart()).toBe(true);
      background.handleActivate();
      expect(created).toHaveLength(0);

      window.state.visible = false;
      current = window;
      background.settleBackgroundStart(true);
      expect(background.hasTray()).toBe(true);
      expect(window.show).not.toHaveBeenCalled();
    });

    it('opened at login with access off: the reconcile shows the window', () => {
      const background = beforeWindow(true);
      background.beginLoginStart();
      current = window;
      background.settleBackgroundStart(false);
      expect(window.show).toHaveBeenCalledTimes(1);
      expect(background.hasTray()).toBe(false);
    });

    it('not opened at login: a normal start stays normal', () => {
      const background = beforeWindow(false);
      expect(background.beginLoginStart()).toBe(false);
      current = window;
      background.settleBackgroundStart(true);
      expect(background.hasTray()).toBe(false);
    });

    it('a --background start stays hidden whatever the login answer', () => {
      const background = beforeWindow(false, { background: true });
      expect(background.beginLoginStart()).toBe(true);
    });

    it('other platforms never ask: Windows login starts carry --background', () => {
      const background = beforeWindow(true, { platform: 'win32' });
      expect(background.beginLoginStart()).toBe(false);
      expect(getLoginItemSettings).not.toHaveBeenCalled();
    });

    it('without a login-item reader, nothing changes', () => {
      const background = beforeWindow(true, { loginItems: undefined });
      expect(background.beginLoginStart()).toBe(false);
    });

    it('once a window exists, the login answer is not even read', () => {
      const background = beforeWindow(true);
      current = window;
      expect(background.beginLoginStart()).toBe(false);
      expect(getLoginItemSettings).not.toHaveBeenCalled();
      background.settleBackgroundStart(true);
      expect(background.hasTray()).toBe(false);
    });
  });
});

describe('single instance (Story 70.6, Q5)', () => {
  it('production only, with the InitializationManager predicate', () => {
    expect(enforcesSingleInstance({ NODE_ENV: 'production' })).toBe(true);
    expect(enforcesSingleInstance({ NODE_ENV: 'test' })).toBe(true);
    expect(enforcesSingleInstance({ NODE_ENV: 'development' })).toBe(false);
    expect(enforcesSingleInstance({ ELECTRON_DEV: 'true' })).toBe(false);
  });

  it('the primary takes the lock and does not quit', () => {
    const app = { requestSingleInstanceLock: vi.fn(() => true), quit: vi.fn() };
    expect(claimPrimaryInstance(app, { NODE_ENV: 'production' })).toBe(true);
    expect(app.quit).not.toHaveBeenCalled();
  });

  it('a secondary quits silently before anything else', () => {
    const app = {
      requestSingleInstanceLock: vi.fn(() => false),
      quit: vi.fn(),
    };
    expect(claimPrimaryInstance(app, { NODE_ENV: 'production' })).toBe(false);
    expect(app.quit).toHaveBeenCalledTimes(1);
  });

  it('development takes no lock', () => {
    const app = { requestSingleInstanceLock: vi.fn(), quit: vi.fn() };
    expect(claimPrimaryInstance(app, { NODE_ENV: 'development' })).toBe(true);
    expect(app.requestSingleInstanceLock).not.toHaveBeenCalled();
  });
});
