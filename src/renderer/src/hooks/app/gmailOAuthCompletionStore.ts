// SPDX-License-Identifier: EUPL-1.2

export interface GmailOAuthCompletion {
  integrationId: string;
  email: string;
  oauthAttemptId: string;
}

type GmailOAuthCompletionListener = (completion: GmailOAuthCompletion) => void;

const listeners = new Set<GmailOAuthCompletionListener>();

export function publishGmailOAuthCompletion(
  completion: GmailOAuthCompletion
): void {
  listeners.forEach((listener) => listener(completion));
}

export function subscribeToGmailOAuthCompletion(
  listener: GmailOAuthCompletionListener
): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function resetGmailOAuthCompletionStore(): void {
  listeners.clear();
}
