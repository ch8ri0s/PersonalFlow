// SPDX-License-Identifier: EUPL-1.2
/**
 * Pending-grant markers correlating a success confirmation to *this* flow's
 * consent write (Story 62.2 AC8/AC9).
 *
 * `gmail:oauth:completed` fires for every Gmail OAuth completion — including
 * `handleGmailReauth`, which the disclosure gate deliberately exempts, and a
 * grandfathered user reconnecting. Announcing "your consent was recorded" for
 * those flows would claim a write that never happened, so the confirmation is
 * gated on a marker set only when `grantConsent` actually resolved.
 *
 * Module-scoped on purpose: the gate (`useConsentGatedConnect`, mounted with
 * the connect button) and the completion handler (`useIntegrationStatus`) are
 * separate hook instances and cannot share a ref. Kept in its own module so
 * `useIntegrationStatus` does not have to import the gate — that would close
 * a cycle through the `hooks` barrel.
 */

const pendingGrants = new Set<string>();

/** Record that this flow wrote a consent grant for `integrationType`. */
export function markPendingConsentGrant(integrationType: string): void {
  pendingGrants.add(integrationType);
}

/**
 * Read-and-clear: returns true exactly once per grant, so the confirmation
 * fires for the connect that followed the grant and never again.
 */
export function consumePendingConsentGrant(integrationType: string): boolean {
  return pendingGrants.delete(integrationType);
}

/** Drop a marker without firing anything (gate unmount, AC9). */
export function clearPendingConsentGrant(integrationType: string): void {
  pendingGrants.delete(integrationType);
}

/** Test-only reset so markers never leak between cases. */
export function resetPendingConsentGrants(): void {
  pendingGrants.clear();
}
