// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.6 — derive the renderer's block reason from persisted gate state.
 *
 * Block when a revocation stamp is present (explicit revoke, or the
 * inconsistent `granted: true` + `revokedAt` shape the interlock fails closed
 * on). Mere absence (`granted: false`, no stamp) must NOT read as blocked —
 * Apple sync still runs on absence until sealed, and announcing blocked would
 * lie (62.6 Dev Notes / AC5).
 */
import type { IntegrationConsent } from '../hooks/useConsent';
import type { ConsentBlockReason } from '../components/settings/types';
import {
  classifyConsentAccess,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../services/kg/privacy/consentInterlock';

export interface ConsentBlockState {
  consent: IntegrationConsent | undefined;
  sealPresent: boolean;
  readFailed: boolean;
}

export function deriveConsentBlockReason({
  consent,
  sealPresent,
  readFailed,
}: ConsentBlockState): ConsentBlockReason | undefined {
  if (readFailed) return CONSENT_UNAVAILABLE_CODE;
  const decision = classifyConsentAccess(
    consent
      ? { granted: consent.granted, revoked_at: consent.revokedAt }
      : undefined,
    sealPresent
  );
  return decision === 'allow' ? undefined : decision;
}

export function isExplicitConsentRevocation(
  consent: IntegrationConsent | undefined
): boolean {
  return consent?.revokedAt != null;
}
