// SPDX-License-Identifier: EUPL-1.2
/**
 * Renderer-local "the duplicate queue changed" signal (DW-344).
 *
 * The Duplicates page resolves groups (merge, dismiss, keep separate, the
 * historical sweep) and refreshes its own list; the rail badge is a separate
 * `useDuplicateCount` instance that never sees those refreshes. The page
 * notifies here after each one, and the badge refetches on it. Main-process
 * announcements of newly queued groups travel through `kg:change` instead
 * (`useDuplicateQueueChangeRefresh`, DW-338).
 */

import { logger } from '../../utils/logger';

type Listener = () => void;

const listeners = new Set<Listener>();

/** Tell every subscriber that the pending duplicate queue may have changed. */
export function notifyDuplicateQueueChanged(): void {
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (error: unknown) {
      // A failing subscriber must not stop the others.
      logger.warn('duplicateQueueSignal: a subscriber threw', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/** Subscribe to the signal; returns the unsubscribe function. */
export function subscribeDuplicateQueueChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
