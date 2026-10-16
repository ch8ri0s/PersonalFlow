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
 * The marker is keyed by the attempt id the connect action returns, so it
 * lands only once that action resolved. A silent provider redirect (Outlook:
 * live Microsoft session, prior app consent) can complete first; such a
 * grant-less completion is buffered here and claimed by the marker that
 * follows, so the confirmation does not depend on which side wins the race.
 *
 * Module-scoped on purpose: route-level gates may unmount while OAuth continues
 * in the system browser. The marker expires with the main process OAuth state.
 */

const OAUTH_ATTEMPT_TTL_MS = 10 * 60 * 1000;

interface PendingGrant {
  integrationType: string;
  expiresAt: number;
}

const pendingGrants = new Map<string, PendingGrant>();
/** OAuth completions that arrived before their attempt's marker. */
const unclaimedCompletions = new Map<string, PendingGrant>();
/**
 * OAuth failures that arrived before their attempt's marker. A failure can
 * beat the connect action's resolution just like a completion can, and the
 * marker set afterwards would then never be consumed.
 */
const failedAttempts = new Map<string, PendingGrant>();

function removeExpired(
  entries: Map<string, PendingGrant>,
  now = Date.now()
): void {
  for (const [attemptId, entry] of entries) {
    if (entry.expiresAt <= now) entries.delete(attemptId);
  }
}

/**
 * Record the OAuth attempt started immediately after a successful grant.
 *
 * Returns true when this attempt's completion already arrived (see
 * `noteCompletedOAuthAttempt`): the caller must then replay the confirmation,
 * which consumes the marker set here. When the attempt already failed (see
 * `discardPendingOAuthConsentGrant`) no marker is created and it returns
 * false.
 */
export function markPendingConsentGrant(
  integrationType: string,
  attemptId: string
): boolean {
  removeExpired(failedAttempts);
  if (failedAttempts.get(attemptId)?.integrationType === integrationType) {
    failedAttempts.delete(attemptId);
    return false;
  }
  removeExpired(pendingGrants);
  pendingGrants.set(attemptId, {
    integrationType,
    expiresAt: Date.now() + OAUTH_ATTEMPT_TTL_MS,
  });
  removeExpired(unclaimedCompletions);
  const completion = unclaimedCompletions.get(attemptId);
  if (completion?.integrationType !== integrationType) return false;
  unclaimedCompletions.delete(attemptId);
  return true;
}

/**
 * Buffer an OAuth completion that found no marker. Only a marker set after a
 * real grant can claim it, so reauth and grandfathered reconnects stay silent.
 */
export function noteCompletedOAuthAttempt(
  integrationType: string,
  attemptId: string
): void {
  removeExpired(unclaimedCompletions);
  unclaimedCompletions.set(attemptId, {
    integrationType,
    expiresAt: Date.now() + OAUTH_ATTEMPT_TTL_MS,
  });
}

/**
 * Read-and-clear: returns true exactly once per grant, so the confirmation
 * fires for the connect that followed the grant and never again.
 */
export function consumePendingConsentGrant(integrationType: string): boolean {
  removeExpired(pendingGrants);
  for (const [attemptId, grant] of pendingGrants) {
    if (grant.integrationType === integrationType) {
      pendingGrants.delete(attemptId);
      return true;
    }
  }
  return false;
}

/** Consume only the grant associated with this exact OAuth attempt. */
export function consumePendingOAuthConsentGrant(
  integrationType: string,
  attemptId: string
): boolean {
  removeExpired(pendingGrants);
  const grant = pendingGrants.get(attemptId);
  if (grant?.integrationType !== integrationType) return false;
  pendingGrants.delete(attemptId);
  return true;
}

/**
 * Drop the marker of an attempt that failed (DW-201). A failed attempt never
 * completes, so nothing would consume its marker before the TTL. When the
 * failure arrives before the marker exists (the connect action has not
 * resolved yet), it is buffered so the later `markPendingConsentGrant` does
 * not create one.
 */
export function discardPendingOAuthConsentGrant(
  integrationType: string,
  attemptId: string
): void {
  if (pendingGrants.get(attemptId)?.integrationType === integrationType) {
    pendingGrants.delete(attemptId);
    return;
  }
  removeExpired(failedAttempts);
  failedAttempts.set(attemptId, {
    integrationType,
    expiresAt: Date.now() + OAUTH_ATTEMPT_TTL_MS,
  });
}

/** Test-only reset so markers never leak between cases. */
export function resetPendingConsentGrants(): void {
  pendingGrants.clear();
  unclaimedCompletions.clear();
  failedAttempts.clear();
}
