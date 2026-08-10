// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 6-4 privacy-consent gate for the `mac_contacts` connector.
 *
 * Extracted from AppleContactsSyncService (which hit the 500-line ESLint
 * budget) so the gate is a small, separately testable collaborator: one
 * pure decision function plus a thin reader over the persisted Consent
 * entity. Every Apple-touching entrypoint — engine sync run, import/sync
 * from Apple, and the write-back queue — consults it in the MAIN process
 * at CALL time, never caching, so a `kg:privacy:revokeConsent` takes
 * effect on the very next operation.
 */

import type { ConsentService } from '../../../services/kg/privacy/ConsentService';

/** The `Consent` entity shape this gate reads (subset). */
export interface ConsentRecordLike {
  granted?: boolean;
  revoked_at?: string | null;
}

/**
 * Decide whether consent counts as REVOKED.
 *
 * True ONLY for an explicit, persisted revocation (`granted === false` with
 * a stamped `revoked_at`). A missing Consent entity (consent never granted —
 * legacy installs driven solely by `macContacts.writeBackEnabled`) is NOT a
 * revocation: the gate exists to enforce revocation, and treating "absent"
 * as "revoked" would brick sync for every pre-Story-6-4 install.
 *
 * Pure — no I/O — so the policy is testable without a database.
 */
export function isConsentRevoked(
  consent: ConsentRecordLike | undefined | null
): boolean {
  if (!consent) return false;
  return consent.granted === false && consent.revoked_at != null;
}

/**
 * Read the persisted `mac_contacts` consent and apply {@link isConsentRevoked}.
 *
 * An unreadable consent store is NOT treated as a revocation (same
 * fail-open-on-absence reasoning as above); only a successfully read,
 * explicitly revoked record gates the operation.
 */
export async function isPrivacyConsentRevoked(
  consentService: Pick<ConsentService, 'getConsent'>
): Promise<boolean> {
  const result = await consentService.getConsent('mac_contacts');
  const consent = result.success
    ? (result.data as ConsentRecordLike | undefined)
    : undefined;
  return isConsentRevoked(consent);
}
