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
  /**
   * The attempt was no longer live (Disconnect cancelled it, a newer attempt
   * replaced it): waiting flows stop, but nothing tells the user it failed.
   */
  stale?: boolean;
}

type GmailOAuthCompletionListener = (completion: GmailOAuthCompletion) => void;
type GmailOAuthFailureListener = (failure: GmailOAuthFailure) => void;

const listeners = new Set<GmailOAuthCompletionListener>();
const failureListeners = new Set<GmailOAuthFailureListener>();

/** How long a failure stays replayable — the main-process OAuth state TTL. */
const RECENT_FAILURE_TTL_MS = 10 * 60 * 1000;
/**
 * Failures by attempt id, kept so a flow that learns its attempt id only
 * after the failure already arrived (the start IPC resolved late) still sees
 * it.
 */
const recentFailures = new Map<
  string,
  { failure: GmailOAuthFailure; expiresAt: number }
>();

function dropExpiredFailures(now = Date.now()): void {
  for (const [attemptId, entry] of recentFailures) {
    if (entry.expiresAt <= now) recentFailures.delete(attemptId);
  }
}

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
  dropExpiredFailures();
  recentFailures.set(failure.oauthAttemptId, {
    failure,
    expiresAt: Date.now() + RECENT_FAILURE_TTL_MS,
  });
  failureListeners.forEach((listener) => listener(failure));
}

/**
 * The failure already published for this attempt, if any — for a flow that
 * set its attempt id after the failure event fired.
 */
export function getPublishedGmailOAuthFailure(
  oauthAttemptId: string
): GmailOAuthFailure | undefined {
  dropExpiredFailures();
  return recentFailures.get(oauthAttemptId)?.failure;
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
  recentFailures.clear();
}
