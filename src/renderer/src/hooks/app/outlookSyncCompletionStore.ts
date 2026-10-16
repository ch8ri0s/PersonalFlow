// SPDX-License-Identifier: EUPL-1.2
/**
 * Outlook "Sync now" completions (Story 54.2) — the twin of
 * `outlookOAuthCompletionStore`. The detail panel's sync section publishes
 * here after a run completes, or after a `reauth` skip flipped the
 * integration to `error`; the Outlook status slice subscribes and reloads so
 * the card's "last sync" — or its no-longer-connected state — shows without
 * a manual refresh.
 */

type OutlookSyncCompletionListener = () => void;

const listeners = new Set<OutlookSyncCompletionListener>();

export function publishOutlookSyncCompletion(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeToOutlookSyncCompletion(
  listener: OutlookSyncCompletionListener
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetOutlookSyncCompletionStore(): void {
  listeners.clear();
}
