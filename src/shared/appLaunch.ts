// SPDX-License-Identifier: EUPL-1.2
/**
 * App launch flags shared by Electron main and the stdio proxy (Story 70.6).
 * Pure: no imports, so the proxy bundle can take it.
 */

/**
 * Hidden start (D5): the main window is created hidden; once agent access is
 * confirmed on it stays hidden behind the tray, otherwise it is shown. A
 * running instance that receives it stays hidden too.
 */
export const BACKGROUND_ARG = '--background';

/** True when `argv` asks for a hidden start. */
export function isBackgroundLaunch(argv: readonly string[]): boolean {
  return argv.includes(BACKGROUND_ARG);
}

/**
 * The "Open at login" state the operating system holds (snake_case, like
 * every settings payload): `kg:settings:getOpenAtLogin` and
 * `kg:settings:setOpenAtLogin` both answer with it.
 */
export interface OpenAtLoginState {
  /** False on Linux and in an unpackaged build: the row is not shown. */
  supported: boolean;
  /** The user asked the OS to start PersonalFLOW at login. */
  enabled: boolean;
  /**
   * macOS only: the login item exists but is turned off in System Settings
   * → General → Login Items & Extensions, so macOS waits for the user to
   * allow it. (A Windows entry turned off in Task Manager reads `enabled:
   * false` instead: turning it on again re-enables it.)
   */
  requires_approval: boolean;
}
