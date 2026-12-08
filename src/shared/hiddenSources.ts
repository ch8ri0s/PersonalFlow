// SPDX-License-Identifier: EUPL-1.2
/**
 * AD-31 — the one list of sources this release hides (Story 89.1, FR-L7/FR-L8).
 *
 * A build-time constant, never a user setting: `PluginRegistry`'s per-plugin
 * `enabled` setting cannot override it. Every startup site in main reads it,
 * and the renderer reads the same list through typed IPC (Story 89.2). The
 * hidden code stays in the tree; it is unreachable, not removed.
 *
 * Values are the plugin `name`s (`src/plugins/<name>/index.ts`). Keep this
 * module pure (no node or electron imports) so the renderer can import it.
 */
export const HIDDEN_SOURCES = [
  'gmail',
  'linkedin',
  'calendar',
  'outlook',
] as const;

export type HiddenSource = (typeof HIDDEN_SOURCES)[number];

/** True when `name` (a plugin or connector name) is on the hidden list. */
export function isHiddenSource(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return (HIDDEN_SOURCES as readonly string[]).includes(normalized);
}

/** True when every one of `sources` is hidden — a surface serving only them stays off. */
export function areAllHidden(sources: readonly string[]): boolean {
  return sources.every(isHiddenSource);
}

/**
 * The sources the shared loopback OAuth callback server (port 8080) serves:
 * the LinkedIn extension's `/api/linkedin/*` routes and the legacy Google
 * `/oauth/callback` route used by Gmail and Google Calendar.
 */
export const OAUTH_CALLBACK_SERVER_SOURCES = [
  'gmail',
  'calendar',
  'linkedin',
] as const;

/** Start the callback server only when some source it serves is visible. */
export function shouldStartOAuthCallbackServer(): boolean {
  return !areAllHidden(OAUTH_CALLBACK_SERVER_SOURCES);
}
