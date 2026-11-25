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
