// SPDX-License-Identifier: EUPL-1.2
/**
 * Pending-grant markers correlating a success confirmation to one exact OAuth
 * attempt (Story 62.2 AC8/AC9).
 *
 * `gmail:oauth:completed` fires for every Gmail OAuth completion — including
 * `handleGmailReauth`, which the disclosure gate deliberately exempts, and a
 * grandfathered user reconnecting. Announcing "your consent was recorded" for
 * those flows would claim a write that never happened, so the confirmation is
 * gated on a marker set only when `grantConsent` actually resolved.
 *
 * The completion can also win the race: the gate installs the marker only
 * after the caller's connect action resolves, and in Settings that action
 * also awaits status reloads. A completion that finds no marker is therefore
 * remembered under its exact attempt id; installing a marker for an attempt
 * that already completed reports it, so the caller confirms once. Nothing is
 * ever inferred from the integration type alone, so a reauth (which never gets
 * a marker) just expires.
 *
 * Module-scoped on purpose: route-level gates may unmount while OAuth continues
 * in the system browser. Both maps expire with the main process OAuth state.
 */

const OAUTH_ATTEMPT_TTL_MS = 10 * 60 * 1000;

interface AttemptEntry {
  integrationType: string;
  expiresAt: number;
}

/** Grants written for an attempt whose completion has not arrived yet. */
const pendingGrants = new Map<string, AttemptEntry>();
/** Completions that arrived before any marker existed for their attempt. */
const earlyCompletions = new Map<string, AttemptEntry>();

function removeExpired(now = Date.now()): void {
  for (const entries of [pendingGrants, earlyCompletions]) {
    for (const [attemptId, entry] of entries) {
      if (entry.expiresAt <= now) entries.delete(attemptId);
    }
  }
}

function entryFor(integrationType: string): AttemptEntry {
  return { integrationType, expiresAt: Date.now() + OAUTH_ATTEMPT_TTL_MS };
}

/**
 * Record the OAuth attempt started immediately after a successful grant.
 *
 * Returns true when that attempt's completion already arrived: the marker is
 * then installed for the caller to consume right away (via the same
 * attempt-keyed confirmation path), so the confirmation fires exactly once.
 */
export function markPendingConsentGrant(
  integrationType: string,
  attemptId: string
): boolean {
  removeExpired();
  pendingGrants.set(attemptId, entryFor(integrationType));
  const completed = earlyCompletions.get(attemptId);
  if (completed?.integrationType !== integrationType) return false;
  earlyCompletions.delete(attemptId);
  return true;
}

/**
 * Read-and-clear: returns true exactly once per grant, so the confirmation
 * fires for the connect that followed the grant and never again.
 */
export function consumePendingConsentGrant(integrationType: string): boolean {
  removeExpired();
  for (const [attemptId, grant] of pendingGrants) {
    if (grant.integrationType === integrationType) {
      pendingGrants.delete(attemptId);
      return true;
    }
  }
  return false;
}

/**
 * Consume only the grant associated with this exact OAuth attempt. A miss
 * with no marker for the attempt at all is remembered as an early completion
 * that `markPendingConsentGrant` can still match.
 */
export function consumePendingOAuthConsentGrant(
  integrationType: string,
  attemptId: string
): boolean {
  removeExpired();
  const grant = pendingGrants.get(attemptId);
  if (!grant) {
    earlyCompletions.set(attemptId, entryFor(integrationType));
    return false;
  }
  if (grant.integrationType !== integrationType) return false;
  pendingGrants.delete(attemptId);
  return true;
}

/** Test-only reset so markers never leak between cases. */
export function resetPendingConsentGrants(): void {
  pendingGrants.clear();
  earlyCompletions.clear();
}
