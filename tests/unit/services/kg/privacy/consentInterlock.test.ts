// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.3 AC1/AC6 — the shared consent interlock's policy.
 *
 * Every classification is exercised against BOTH seal branches, because the
 * seal softens exactly one of them (absence) and nothing else. An
 * implementation that let the seal reach the explicit-revocation branch would
 * pass a sealed-only suite while quietly re-opening access to a user who said
 * no.
 */
import { describe, it, expect } from 'vitest';
import {
  classifyConsentAccess,
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../../src/services/kg/privacy/consentInterlock';

const SEALED = true;
const UNSEALED = false;

describe('consent interlock constants', () => {
  it('exports UPPERCASE ServiceResult codes distinct from one another', () => {
    // AC6 — the LinkedIn extension's lowercase `consent_required` is an HTTP
    // body code on a different transport and is neither renamed nor reused.
    expect(CONSENT_REQUIRED_CODE).toBe('CONSENT_REQUIRED');
    expect(CONSENT_UNAVAILABLE_CODE).toBe('CONSENT_UNAVAILABLE');
  });

  it('owns the backfill seal key so no core module imports src/electron', () => {
    expect(CONSENT_BACKFILL_SEAL_KEY).toBe('privacy.consentBackfill.v1');
  });
});

describe('classifyConsentAccess', () => {
  describe('granted with no revocation stamp', () => {
    const consent = { granted: true, revoked_at: null };

    it('allows when sealed', () => {
      expect(classifyConsentAccess(consent, SEALED)).toBe('allow');
    });

    it('allows when unsealed', () => {
      expect(classifyConsentAccess(consent, UNSEALED)).toBe('allow');
    });
  });

  describe('granted WITH a revocation stamp (ambiguous — FR30)', () => {
    const consent = { granted: true, revoked_at: '2026-08-10T00:00:00Z' };

    it('refuses when sealed', () => {
      expect(classifyConsentAccess(consent, SEALED)).toBe(
        CONSENT_REQUIRED_CODE
      );
    });

    it('refuses when unsealed — ambiguous data fails closed on both branches', () => {
      expect(classifyConsentAccess(consent, UNSEALED)).toBe(
        CONSENT_REQUIRED_CODE
      );
    });
  });

  describe('explicit revocation (FR9)', () => {
    const consent = { granted: false, revoked_at: '2026-08-10T00:00:00Z' };

    it('refuses when sealed', () => {
      expect(classifyConsentAccess(consent, SEALED)).toBe(
        CONSENT_REQUIRED_CODE
      );
    });

    it('refuses when unsealed — the seal softens absence, never a recorded "no"', () => {
      expect(classifyConsentAccess(consent, UNSEALED)).toBe(
        CONSENT_REQUIRED_CODE
      );
    });
  });

  describe('absence (FR11, NFR3)', () => {
    // What `getConsent` SYNTHESISES when no Consent entity exists — the shape
    // a null check would miss (Fact 3).
    const synthesised = { granted: false, revoked_at: null };

    it('refuses the synthesised-absent record when sealed', () => {
      expect(classifyConsentAccess(synthesised, SEALED)).toBe(
        CONSENT_REQUIRED_CODE
      );
    });

    it('allows the synthesised-absent record when unsealed', () => {
      // The backfill is fire-and-forget and runs after handler registration,
      // so an unsealed store legitimately means "we do not know yet".
      expect(classifyConsentAccess(synthesised, UNSEALED)).toBe('allow');
    });

    it('treats granted:false with no stamp at all the same way', () => {
      expect(classifyConsentAccess({ granted: false }, SEALED)).toBe(
        CONSENT_REQUIRED_CODE
      );
      expect(classifyConsentAccess({ granted: false }, UNSEALED)).toBe('allow');
    });

    it('absorbs a null/undefined record in the same branch (no separate path)', () => {
      // Unreachable through `getConsent`; the nullable parameter exists for
      // direct callers and for parity with `isConsentRevoked`'s signature.
      expect(classifyConsentAccess(null, SEALED)).toBe(CONSENT_REQUIRED_CODE);
      expect(classifyConsentAccess(undefined, SEALED)).toBe(
        CONSENT_REQUIRED_CODE
      );
      expect(classifyConsentAccess(null, UNSEALED)).toBe('allow');
      expect(classifyConsentAccess(undefined, UNSEALED)).toBe('allow');
    });

    it('treats an empty record as absence rather than a grant', () => {
      expect(classifyConsentAccess({}, SEALED)).toBe(CONSENT_REQUIRED_CODE);
      expect(classifyConsentAccess({}, UNSEALED)).toBe('allow');
    });
  });

  it('is pure — the same inputs classify identically however often it runs', () => {
    const consent = { granted: false, revoked_at: null };
    expect(classifyConsentAccess(consent, UNSEALED)).toBe('allow');
    expect(classifyConsentAccess(consent, SEALED)).toBe(CONSENT_REQUIRED_CODE);
    expect(classifyConsentAccess(consent, UNSEALED)).toBe('allow');
  });
});
