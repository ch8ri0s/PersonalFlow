// SPDX-License-Identifier: EUPL-1.2
/**
 * Typed subscription to the `activity:progress` feed.
 *
 * `ActivityDirectOperations` deliberately excludes `onProgress` because it is
 * an event listener rather than an invoke-style call, so this module carries
 * it instead — keeping the `window.kg` touch inside `src/renderer/src/ipc/**`
 * where the renderer IPC gate allows it.
 */

import type { ActivityProgressEvent } from '../types/kg-api-domains';

export type { ActivityProgressEvent };

/** Detach a previously registered progress listener. */
export type UnsubscribeActivityProgress = () => void;

/**
 * Subscribe to background workflow progress events.
 *
 * Returns a no-op unsubscribe when the preload bridge is unavailable (unit
 * tests and the browser-only Storybook build), so callers can always treat
 * the return value as a cleanup function.
 */
export function subscribeToActivityProgress(
  listener: (event: ActivityProgressEvent) => void
): UnsubscribeActivityProgress {
  const activity = window.kg?.activity;
  if (!activity?.onProgress) return () => {};
  return activity.onProgress(listener);
}
