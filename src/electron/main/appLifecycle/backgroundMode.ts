// SPDX-License-Identifier: EUPL-1.2
/**
 * Keep-alive while agent access is on (Story 70.6). Electron is injected, so
 * every decision here is unit-tested with fakes; `src/main/index.ts` only
 * wires it.
 *
 * - **Quitting flag.** {@link beginAppQuit} is set before any window closes:
 *   first in `before-quit`, and in `version:install` just before
 *   `quitAndInstall`. While it is set, `close` is never prevented and
 *   `window-all-closed` does nothing.
 * - **Close to tray.** The main window's `close` is prevented and the window
 *   hidden only when access is on (`isAccessOn`, fail closed) and no quit is
 *   in progress. The tray exists exactly while the window is hidden that way
 *   or by a background start, and goes when the window is shown (D1: hide,
 *   never destroy).
 * - **Background start** (`--background`, D5, or a macOS login-item start
 *   through {@link BackgroundMode.beginLoginStart}): the window is created
 *   hidden; once the first reconcile resolves it stays hidden behind the
 *   tray when access is on, and is shown otherwise (access off, unreadable,
 *   or service init failed), so the app is never invisible without a tray.
 * - **Single instance** (Q5): in production the lock is taken before any
 *   window exists; a secondary instance quits. The primary shows and focuses
 *   its window on `second-instance`, unless the argv carries `--background`.
 */
import { isBackgroundLaunch } from '../../../shared/appLaunch';
import { wasOpenedAtLogin, type LoginItemApp } from './openAtLogin';
import {
  OPEN_AGENT_ACCESS_EVENT,
  OPEN_AGENT_ACTIVITY_EVENT,
} from '../../../shared/ipcChannelAllowlist';
import {
  buildTrayMenuTemplate,
  trayLabels,
  type TrayLabels,
  type TrayMenuItem,
} from './trayMenu';

/** The slice of `BrowserWindow` this module drives. */
export interface BackgroundWindow {
  isDestroyed(): boolean;
  isMinimized(): boolean;
  restore(): void;
  show(): void;
  hide(): void;
  focus(): void;
  on(
    event: 'close',
    listener: (event: { preventDefault(): void }) => void
  ): unknown;
  on(event: 'show', listener: () => void): unknown;
  /** Windows logoff / shutdown: windows close without `before-quit`. */
  on(event: 'query-session-end' | 'session-end', listener: () => void): unknown;
  webContents: {
    send(channel: string): void;
    isLoading(): boolean;
    once(event: 'did-finish-load', listener: () => void): unknown;
  };
}

/** The slice of `Tray` this module drives. */
export interface BackgroundTray {
  destroy(): void;
}

export interface BackgroundModeDeps {
  /** Electron's `app.quit`. */
  quit: () => void;
  /** Electron's `app.getLocale`, for the tray labels. */
  getLocale: () => string;
  /** Synchronous access state from the last reconcile (fail closed). */
  isAccessOn: () => boolean;
  /** The main window, if one exists. */
  getWindow: () => BackgroundWindow | null;
  /** Creates a main window when none is left (macOS, after a close). */
  createWindow: () => BackgroundWindow;
  /**
   * Creates the tray with its tooltip and menu; `open` is the Open action
   * (a left click on Windows).
   */
  createTray: (
    labels: TrayLabels,
    menu: TrayMenuItem[],
    open: () => void
  ) => BackgroundTray;
  platform: NodeJS.Platform;
  /** True when this process was started with `--background`. */
  background: boolean;
  /**
   * Electron's `app` login-item reader: on macOS it tells, after `ready`,
   * whether this process was started as a login item. Absent: never.
   */
  loginItems?: Pick<LoginItemApp, 'getLoginItemSettings'>;
}

export interface BackgroundMode {
  /** Registers the close-to-tray and tray-removal listeners on `window`. */
  attachWindow(window: BackgroundWindow): void;
  /** Shows and focuses the main window (creating one if none is left). */
  showWindow(): BackgroundWindow;
  /** Shows the window and asks the renderer to open Agent Activity. */
  openAgentActivity(): void;
  /**
   * Story 71.9: shows the window and asks the renderer to open Settings →
   * AI Agent Access (a pending host's first-call notice).
   */
  openAgentAccess(): void;
  /** `window-all-closed`: `quitApp` runs only when today's rules say so. */
  handleWindowAllClosed(quitApp: () => void): void;
  /** `activate` (macOS dock): shows the window. */
  handleActivate(): void;
  /** `second-instance`: shows the window unless `--background`. */
  handleSecondInstance(argv: readonly string[]): void;
  /**
   * A macOS login-item start is known only after `ready` (it cannot carry
   * `--background`): it becomes a background start here. Call it after
   * `ready` and before the main window exists. True when the window starts
   * hidden (a login start or `--background`).
   */
  beginLoginStart(): boolean;
  /**
   * Settles a background start once the first reconcile resolved (or
   * service init failed: `accessOn` false). A no-op for a normal start and
   * after the first call.
   */
  settleBackgroundStart(accessOn: boolean): void;
  /** True while the tray exists. */
  hasTray(): boolean;
}

let appQuitting = false;

/**
 * Marks the app as quitting. Call it before any window closes: first in
 * `before-quit`, and before `autoUpdater.quitAndInstall` (D8).
 */
export function beginAppQuit(): void {
  appQuitting = true;
}

export function isAppQuitting(): boolean {
  return appQuitting;
}

/** Clears the quitting flag: a quit that did not happen (failed update install), and tests. */
export function cancelAppQuit(): void {
  appQuitting = false;
}

export function createBackgroundMode(deps: BackgroundModeDeps): BackgroundMode {
  let tray: BackgroundTray | null = null;
  let backgroundPending = deps.background;

  function liveWindow(): BackgroundWindow | null {
    const window = deps.getWindow();
    return window && !window.isDestroyed() ? window : null;
  }

  function showTray(): void {
    if (tray) return;
    const labels = trayLabels(deps.getLocale());
    const open = (): void => {
      showWindow();
    };
    tray = deps.createTray(
      labels,
      buildTrayMenuTemplate(labels, {
        open,
        agentActivity: () => openAgentActivity(),
        quit: () => deps.quit(),
      }),
      open
    );
  }

  function destroyTray(): void {
    const current = tray;
    tray = null;
    current?.destroy();
  }

  function attachWindow(window: BackgroundWindow): void {
    window.on('close', (event) => {
      if (appQuitting || !deps.isAccessOn()) return;
      // The tray first: if it cannot be created, the close proceeds as today
      // rather than leaving no window and no tray.
      try {
        showTray();
      } catch {
        return;
      }
      event.preventDefault();
      window.hide();
    });
    window.on('query-session-end', () => beginAppQuit());
    window.on('session-end', () => beginAppQuit());
    // Shown by any path: the tray goes and a background start is settled.
    window.on('show', () => {
      backgroundPending = false;
      destroyTray();
    });
  }

  function showWindow(): BackgroundWindow {
    backgroundPending = false;
    destroyTray();
    let window = liveWindow();
    if (!window) {
      window = deps.createWindow();
      attachWindow(window);
    }
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
    return window;
  }

  /** Shows the window, then sends `event` once its page has loaded. */
  function showAndSend(event: string): void {
    const { webContents } = showWindow();
    // A page still loading (new window, early background start) would drop it.
    if (webContents.isLoading()) {
      webContents.once('did-finish-load', () => webContents.send(event));
    } else {
      webContents.send(event);
    }
  }

  function openAgentActivity(): void {
    showAndSend(OPEN_AGENT_ACTIVITY_EVENT);
  }

  return {
    attachWindow,
    showWindow,
    openAgentActivity,
    openAgentAccess: () => showAndSend(OPEN_AGENT_ACCESS_EVENT),

    handleWindowAllClosed(quitApp) {
      if (appQuitting) return;
      // Access on: stay alive behind the tray (the window was not hidden by
      // us, e.g. it crashed); Open recreates it.
      if (deps.isAccessOn()) {
        showTray();
        return;
      }
      if (deps.platform !== 'darwin') quitApp();
    },

    handleActivate() {
      // macOS may emit `activate` at first launch: a pending background
      // start stays hidden; during a quit no window is (re)created.
      if (appQuitting || backgroundPending) return;
      showWindow();
    },

    handleSecondInstance(argv) {
      if (appQuitting || isBackgroundLaunch(argv)) return;
      showWindow();
    },

    beginLoginStart() {
      // Too late once a window exists: it may already be on screen.
      if (liveWindow() || !deps.loginItems) return backgroundPending;
      const login = { app: deps.loginItems, platform: deps.platform };
      if (wasOpenedAtLogin(login)) backgroundPending = true;
      return backgroundPending;
    },

    settleBackgroundStart(accessOn) {
      if (!backgroundPending) return;
      backgroundPending = false;
      if (accessOn) showTray();
      else showWindow();
    },

    hasTray: () => tray !== null,
  };
}

/** The production predicate `InitializationManager` uses for the lock. */
export function enforcesSingleInstance(env: NodeJS.ProcessEnv): boolean {
  return env.NODE_ENV !== 'development' && env.ELECTRON_DEV !== 'true';
}

/**
 * Takes the single-instance lock before any window exists (production
 * only). A secondary instance calls `quit()` and gets `false`: it must not
 * create a window, bind anything or touch ledger files.
 */
export function claimPrimaryInstance(
  app: { requestSingleInstanceLock(): boolean; quit(): void },
  env: NodeJS.ProcessEnv
): boolean {
  if (!enforcesSingleInstance(env)) return true;
  if (app.requestSingleInstanceLock()) return true;
  app.quit();
  return false;
}
