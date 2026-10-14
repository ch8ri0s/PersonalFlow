// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.6 AC5 — consentBlocked derivation (explicit revocation only).
 */
import { describe, it, expect } from 'vitest';
import {
  deriveConsentBlockReason,
  isExplicitConsentRevocation,
} from '../../../src/renderer/src/utils/consentBlocked';
import type { IntegrationConsent } from '../../../src/renderer/src/hooks/useConsent';
import {
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../src/services/kg/privacy/consentInterlock';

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

describe('deriveConsentBlockReason', () => {
  const SEAL_STATES = [true, false];

  it('reports a failed read as unavailable on both seal branches', () => {
    for (const sealPresent of SEAL_STATES) {
      expect(
        deriveConsentBlockReason({
          consent: consent({ granted: true }),
          sealPresent,
          readFailed: true,
        })
      ).toBe(CONSENT_UNAVAILABLE_CODE);
    }
  });

  it('keeps the healthy classifications unchanged', () => {
    const derive = (c: IntegrationConsent | undefined, sealPresent: boolean) =>
      deriveConsentBlockReason({ consent: c, sealPresent, readFailed: false });
    const revoked = consent({ revokedAt: '2026-09-01T00:00:00.000Z' });

    expect(derive(consent({ granted: true }), true)).toBeUndefined();
    expect(derive(consent({ granted: true }), false)).toBeUndefined();
    expect(derive(revoked, true)).toBe(CONSENT_REQUIRED_CODE);
    expect(derive(revoked, false)).toBe(CONSENT_REQUIRED_CODE);
    expect(derive(consent({ granted: false }), true)).toBe(
      CONSENT_REQUIRED_CODE
    );
    expect(derive(consent({ granted: false }), false)).toBeUndefined();
    // A row missing from the list is absence, not corruption.
    expect(derive(undefined, true)).toBe(CONSENT_REQUIRED_CODE);
    expect(derive(undefined, false)).toBeUndefined();
  });

  it.each(['true', 1, null, undefined])(
    'reports a present row whose granted is %j as unavailable — never declined, never unblocked (retro item 23)',
    (granted) => {
      const malformed = {
        ...consent({}),
        granted,
      } as unknown as IntegrationConsent;
      for (const sealPresent of SEAL_STATES) {
        expect(
          deriveConsentBlockReason({
            consent: malformed,
            sealPresent,
            readFailed: false,
          })
        ).toBe(CONSENT_UNAVAILABLE_CODE);
      }
    }
  );

  // The placeholder `getAllConsents` lists for an integration it could not
  // read carries `granted: false`, which would read as "declined" when sealed
  // and as absence-allows when unsealed. The marker wins on both branches.
  it('reports a row flagged unreadable as unavailable on both seal branches (retro item 23)', () => {
    const placeholder = consent({ granted: false, unreadable: true });
    for (const sealPresent of SEAL_STATES) {
      expect(
        deriveConsentBlockReason({
          consent: placeholder,
          sealPresent,
          readFailed: false,
        })
      ).toBe(CONSENT_UNAVAILABLE_CODE);
    }
  });

  it('classifies a row with unreadable: false like any healthy row', () => {
    const derive = (c: IntegrationConsent, sealPresent: boolean) =>
      deriveConsentBlockReason({ consent: c, sealPresent, readFailed: false });

    expect(
      derive(consent({ granted: true, unreadable: false }), true)
    ).toBeUndefined();
    expect(derive(consent({ granted: false, unreadable: false }), true)).toBe(
      CONSENT_REQUIRED_CODE
    );
    expect(
      derive(consent({ granted: false, unreadable: false }), false)
    ).toBeUndefined();
  });
});
