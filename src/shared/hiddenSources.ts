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

/**
 * The sources the email/calendar tag workflow reads (Gmail headers, calendar
 * events). Main registers `emailTagWorkflowHandlers` and the Suggestions view
 * offers "Scan for tags" only while not all of them are hidden (Story 89.3):
 * one list, so the renderer never offers a channel main did not register.
 */
export const EMAIL_TAG_WORKFLOW_SOURCES = ['gmail', 'calendar'] as const;

/** True when `name` (a plugin or connector name) is on the hidden list. */
export function isHiddenSource(name: string): boolean {
  const normalized = String(name).trim().toLowerCase();
  return (HIDDEN_SOURCES as readonly string[]).includes(normalized);
}

/** True when every one of `sources` is hidden — a surface serving only them stays off. */
export function areAllHidden(sources: readonly string[]): boolean {
  return sources.every(isHiddenSource);
}
