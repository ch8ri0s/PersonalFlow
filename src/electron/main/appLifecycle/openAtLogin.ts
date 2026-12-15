// SPDX-License-Identifier: EUPL-1.2
/**
 * Open at login: an opt-in login item, off by default. Electron is injected,
 * so every branch is unit-tested with fakes; the handler and
 * `src/main/index.ts` only wire it.
 *
 * - **The OS holds the state.** There is no settings key: the user can turn
 *   the item off or remove it in System Settings or the Task Manager, so a
 *   stored copy would drift. Every read asks the OS.
 * - **macOS** registers the app itself as a login item (SMAppService on
 *   macOS 13 and later), which cannot carry `--background`. The app learns it
 *   was opened at login from `wasOpenedAtLogin`, which Electron sets from the
 *   launch Apple event, so it is read only after `ready`. A `requires-approval`
 *   status means the item exists but is turned off in System Settings.
 * - **Windows** adds a Run entry with `--background`, so the existing
 *   background start applies. Get and set pass the same `path` and `args`,
 *   or `openAtLogin` reads false. An entry turned off in Task Manager →
 *   Startup apps reads off (`executableWillLaunchAtLogin`); turning it on
 *   again re-enables it there (Electron's `enabled` defaults to true).
 * - **Linux and unpackaged builds** are unsupported: Electron's login-item API
 *   does nothing on Linux, and an unpackaged build would register the
 *   development Electron binary.
 * - A login start is a background start (`backgroundMode.ts`): hidden behind
 *   the tray while agent access is on, the window otherwise. It never depends
 *   on a host connecting (AD-21: the app is not launched when a host starts).
 */
import {
  BACKGROUND_ARG,
  type OpenAtLoginState,
} from '../../../shared/appLaunch';

/** The login-item query: Windows only (`path`, `args`). */
export interface LoginItemQuery {
  path?: string;
  args?: string[];
}

/** The fields of Electron's `LoginItemSettings` this module reads. */
export interface LoginItemSettingsView {
  openAtLogin: boolean;
  /** macOS: this process was started as a login item. */
  wasOpenedAtLogin?: boolean;
  /** macOS 13+: `not-registered`, `enabled`, `requires-approval`, `not-found`. */
  status?: string;
  /** Windows: false when the Run entry is turned off in Task Manager. */
  executableWillLaunchAtLogin?: boolean;
}

/** The slice of Electron's `app` this module drives. */
export interface LoginItemApp {
  isPackaged: boolean;
  getLoginItemSettings(options?: LoginItemQuery): LoginItemSettingsView;
  setLoginItemSettings(
    settings: LoginItemQuery & { openAtLogin: boolean }
  ): void;
}

export interface OpenAtLoginDeps {
  app: LoginItemApp;
  platform: NodeJS.Platform;
  /** The app binary: the Windows Run entry points at it. */
  execPath: string;
}

const UNSUPPORTED: OpenAtLoginState = {
  supported: false,
  enabled: false,
  requires_approval: false,
};

/** True on a packaged macOS or Windows build. */
export function isOpenAtLoginSupported(deps: OpenAtLoginDeps): boolean {
  if (!deps.app.isPackaged) return false;
  return deps.platform === 'darwin' || deps.platform === 'win32';
}

/** The Windows Run entry: this binary with `--background`. */
function windowsQuery(deps: OpenAtLoginDeps): LoginItemQuery {
  return { path: deps.execPath, args: [BACKGROUND_ARG] };
}

/** Reads the login item from the OS. */
export function readOpenAtLogin(deps: OpenAtLoginDeps): OpenAtLoginState {
  if (!isOpenAtLoginSupported(deps)) return UNSUPPORTED;
  if (deps.platform === 'win32') {
    const settings = deps.app.getLoginItemSettings(windowsQuery(deps));
    // Turned off in Task Manager: Windows will not start it, so it reads off.
    const willLaunch = settings.executableWillLaunchAtLogin !== false;
    return {
      supported: true,
      enabled: settings.openAtLogin && willLaunch,
      requires_approval: false,
    };
  }
  const settings = deps.app.getLoginItemSettings();
  // The user asked for it; macOS holds it until they allow it.
  const requiresApproval = settings.status === 'requires-approval';
  return {
    supported: true,
    enabled: settings.openAtLogin || requiresApproval,
    requires_approval: requiresApproval,
  };
}

/**
 * Adds or removes the login item, then reads it back: the answer is what the
 * OS now holds, which can differ from `enabled` when the OS refused.
 */
export function writeOpenAtLogin(
  enabled: boolean,
  deps: OpenAtLoginDeps
): OpenAtLoginState {
  if (!isOpenAtLoginSupported(deps)) return UNSUPPORTED;
  deps.app.setLoginItemSettings(
    deps.platform === 'win32'
      ? { ...windowsQuery(deps), openAtLogin: enabled }
      : { openAtLogin: enabled }
  );
  return readOpenAtLogin(deps);
}

/**
 * True when macOS started this process as a login item. Call it after
 * `ready`; Windows login starts carry `--background` instead.
 */
export function wasOpenedAtLogin(deps: {
  app: Pick<LoginItemApp, 'getLoginItemSettings'>;
  platform: NodeJS.Platform;
}): boolean {
  if (deps.platform !== 'darwin') return false;
  try {
    return deps.app.getLoginItemSettings().wasOpenedAtLogin === true;
  } catch {
    // An unreadable login item never hides the window.
    return false;
  }
}
