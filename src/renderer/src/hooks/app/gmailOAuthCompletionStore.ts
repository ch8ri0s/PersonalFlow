// SPDX-License-Identifier: EUPL-1.2

export interface GmailOAuthCompletion {
  integrationId: string;
  email: string;
  oauthAttemptId: string;
}

/** A loopback OAuth attempt that ended without a grant (DW-201). */
export interface GmailOAuthFailure {
  integrationId: string;
  oauthAttemptId: string;
  error: string;
  code?: string;
}

type GmailOAuthCompletionListener = (completion: GmailOAuthCompletion) => void;
type GmailOAuthFailureListener = (failure: GmailOAuthFailure) => void;

const listeners = new Set<GmailOAuthCompletionListener>();
const failureListeners = new Set<GmailOAuthFailureListener>();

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

export function publishGmailOAuthFailure(failure: GmailOAuthFailure): void {
  failureListeners.forEach((listener) => listener(failure));
}

export function subscribeToGmailOAuthFailure(
  listener: GmailOAuthFailureListener
): () => void {
  failureListeners.add(listener);
  return () => {
    failureListeners.delete(listener);
  };
}

export function resetGmailOAuthCompletionStore(): void {
  listeners.clear();
  failureListeners.clear();
}
