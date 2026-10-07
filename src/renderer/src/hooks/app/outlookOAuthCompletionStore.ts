// SPDX-License-Identifier: EUPL-1.2
/**
 * Normalized Outlook OAuth completions (Story 54.1) — the twin of
 * `gmailOAuthCompletionStore`. The app-root `useOutlookOAuthCompleted` bridge
 * publishes here once per attempt; route-level status hooks subscribe so the
 * card refreshes wherever the user is when the browser round-trip lands.
 */

export interface OutlookOAuthCompletion {
  integrationId: string;
  email: string;
  oauthAttemptId: string;
}

type OutlookOAuthCompletionListener = (
  completion: OutlookOAuthCompletion
) => void;

const listeners = new Set<OutlookOAuthCompletionListener>();

export function publishOutlookOAuthCompletion(
  completion: OutlookOAuthCompletion
): void {
  listeners.forEach((listener) => listener(completion));
}

export function subscribeToOutlookOAuthCompletion(
  listener: OutlookOAuthCompletionListener
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetOutlookOAuthCompletionStore(): void {
  listeners.clear();
}
