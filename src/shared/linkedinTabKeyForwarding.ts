// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 87.12 — the one contract for keys the main process forwards out of
 * the focused LinkedIn `WebContentsView`. Shared by the service (sender),
 * the IPC handler, the channel allowlist and the renderer operations.
 */

/** Main → renderer event carrying `{ key: LinkedInTabForwardedKey }`. */
export const LINKEDIN_TAB_KEY_FORWARDED_EVENT = 'linkedin-tab:key-forwarded';

/** The only app shortcuts forwarded; everything else stays in the view. */
export const LINKEDIN_TAB_FORWARDED_KEYS = [
  'escape',
  'cmd-k',
  'cmd-shift-a',
] as const;

export type LinkedInTabForwardedKey =
  (typeof LINKEDIN_TAB_FORWARDED_KEYS)[number];

export const isLinkedInTabForwardedKey = (
  value: unknown
): value is LinkedInTabForwardedKey =>
  typeof value === 'string' &&
  (LINKEDIN_TAB_FORWARDED_KEYS as readonly string[]).includes(value);
