// SPDX-License-Identifier: EUPL-1.2
/**
 * Consent Gate Utility
 * Story 6-4: Manage Consent Per Integration (AC #2)
 *
 * Checks consent before integration features and provides
 * a way to prompt users to enable consent when not granted.
 */
import type { IntegrationType } from '../hooks/useConsent';

export interface ConsentCheckResult {
  granted: boolean;
  integrationType: IntegrationType;
}

/**
 * Check if consent is granted for a specific integration.
 * Returns the consent state from the backend.
 */
export async function checkConsent(
  integrationType: IntegrationType
): Promise<ConsentCheckResult> {
  try {
    const result = await window.kg.invoke('kg:privacy:hasConsent', {
      integration_type: integrationType,
    });

    return {
      granted: result?.success === true && result.data === true,
      integrationType,
    };
  } catch {
    // Default to not granted on error
    return {
      granted: false,
      integrationType,
    };
  }
}

/**
 * Gate an operation behind consent. If consent is not granted,
 * returns false. Callers should show a consent prompt to the user.
 *
 * Usage:
 * ```ts
 * const allowed = await requireConsent('gmail');
 * if (!allowed) {
 *   // Show consent prompt or message
 *   return;
 * }
 * // Proceed with gmail feature
 * ```
 */
export async function requireConsent(
  integrationType: IntegrationType
): Promise<boolean> {
  const result = await checkConsent(integrationType);
  return result.granted;
}

/**
 * Grant consent for an integration from a feature context.
 * Used when user clicks "Enable" from a consent-required prompt (AC #2).
 */
export async function enableConsentFromContext(
  integrationType: IntegrationType,
  scopes?: string[]
): Promise<boolean> {
  try {
    const result = await window.kg.invoke('kg:privacy:grantConsent', {
      integration_type: integrationType,
      scopes,
    });
    return result?.success === true;
  } catch {
    return false;
  }
}

/** Human-readable integration labels for use in UI messages */
export const INTEGRATION_LABELS: Record<IntegrationType, string> = {
  gmail: 'Gmail',
  mac_contacts: 'Mac Contacts',
  linkedin: 'LinkedIn',
};
