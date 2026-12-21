// SPDX-License-Identifier: EUPL-1.2
/**
 * Background Outlook sync progress (Story 54.5).
 *
 * The main process brackets every interval / app-focus sync with
 * `outlook:sync:progress` events. `useOutlookSyncProgress` is mounted once at
 * the application root: when a background run finishes with a completed sync
 * — or a `reauth` skip, which flipped the integration to `error` — it
 * publishes to `outlookSyncCompletionStore`, so the Outlook card reloads even
 * while the settings dialog is closed. Other skips and failures stay silent:
 * a background run never raises a toast.
 *
 * `subscribeToOutlookSyncProgress` is the raw subscription, also used by the
 * sync section for its busy state and health refresh.
 */
import { useEffect } from 'react';
import { OUTLOOK_SYNC_PROGRESS_EVENT } from '../../../../shared/ipcChannelAllowlist';
import { publishOutlookSyncCompletion } from './outlookSyncCompletionStore';

/** `outlook:sync:progress` payload (single-word keys: no case transform). */
export type OutlookSyncProgress =
  | { phase: 'started'; trigger?: string }
  | {
      phase: 'finished';
      trigger?: string;
      status?: 'completed' | 'skipped' | 'failed';
      reason?: string;
    };

export function subscribeToOutlookSyncProgress(
  listener: (progress: OutlookSyncProgress) => void
): () => void {
  const unsubscribe = globalThis.kg?.on?.(
    OUTLOOK_SYNC_PROGRESS_EVENT,
    (data?: OutlookSyncProgress) => {
      if (data?.phase === 'started' || data?.phase === 'finished') {
        listener(data);
      }
    }
  );
  return () => {
    unsubscribe?.();
  };
}

/** True when a finished background run changed what the card shows. */
export function refreshesOutlookCard(progress: OutlookSyncProgress): boolean {
  return (
    progress.phase === 'finished' &&
    (progress.status === 'completed' || progress.reason === 'reauth')
  );
}

export function useOutlookSyncProgress(): void {
  useEffect(
    () =>
      subscribeToOutlookSyncProgress((progress) => {
        if (refreshesOutlookCard(progress)) publishOutlookSyncCompletion();
      }),
    []
  );
}

export default useOutlookSyncProgress;
