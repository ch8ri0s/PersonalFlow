// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.6 — derive `consentBlocked` from a consent record.
 *
 * Block when a revocation stamp is present (explicit revoke, or the
 * inconsistent `granted: true` + `revokedAt` shape the interlock fails closed
 * on). Mere absence (`granted: false`, no stamp) must NOT read as blocked —
 * Apple sync still runs on absence until sealed, and announcing blocked would
 * lie (62.6 Dev Notes / AC5).
 */
import type { IntegrationConsent } from '../hooks/useConsent';

export function isExplicitConsentRevocation(
  consent: IntegrationConsent | undefined
): boolean {
  return consent?.revokedAt != null;
}
