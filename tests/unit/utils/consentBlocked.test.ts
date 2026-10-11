// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.6 AC5 — consentBlocked derivation (explicit revocation only).
 */
import { describe, it, expect } from 'vitest';
import { isExplicitConsentRevocation } from '../../../src/renderer/src/utils/consentBlocked';
import type { IntegrationConsent } from '../../../src/renderer/src/hooks/useConsent';

function consent(partial: Partial<IntegrationConsent>): IntegrationConsent {
  return {
    integrationType: 'mac_contacts',
    granted: false,
    scopes: [],
    grantedAt: null,
    revokedAt: null,
    source: 'user_granted',
    ...partial,
  };
}

describe('isExplicitConsentRevocation (Story 62.6 AC5 renderer mapping)', () => {
  it('maps granted:false + revokedAt to blocked', () => {
    expect(
      isExplicitConsentRevocation(
        consent({
          granted: false,
          revokedAt: '2026-09-01T00:00:00.000Z',
        })
      )
    ).toBe(true);
  });

  it('does NOT map mere absence (granted false, no revokedAt) to blocked', () => {
    expect(isExplicitConsentRevocation(consent({ granted: false }))).toBe(
      false
    );
    expect(isExplicitConsentRevocation(undefined)).toBe(false);
  });

  it('does NOT map granted true to blocked', () => {
    expect(
      isExplicitConsentRevocation(
        consent({ granted: true, grantedAt: '2026-09-01T00:00:00.000Z' })
      )
    ).toBe(false);
  });

  it('maps inconsistent granted:true + revokedAt to blocked (interlock parity)', () => {
    expect(
      isExplicitConsentRevocation(
        consent({
          granted: true,
          grantedAt: '2025-01-01T00:00:00.000Z',
          revokedAt: '2026-01-01T00:00:00.000Z',
        })
      )
    ).toBe(true);
  });
});
