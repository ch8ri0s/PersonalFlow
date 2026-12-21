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
  ConsentGatedError,
  consentCodeOf,
  consentErrorCode,
  decodeConsentBackfillFailureCount,
  decodeConsentRecord,
  decodeConsentSeal,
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

/**
 * Epic 62 retro item 23 — the strict decoders every seal and consent reader
 * routes through. A malformed payload must decode as UNREADABLE: never as
 * "unsealed" (which opens the absence-allows branch) and never as a record
 * the interlock would classify as "declined" (FR25).
 */
describe('decodeConsentSeal', () => {
  it('decodes a successful `true` as sealed', () => {
    expect(decodeConsentSeal({ success: true, data: true })).toBe('sealed');
  });

  it.each([null, false])(
    'decodes a successful %j as genuinely unsealed',
    (data) => {
      expect(decodeConsentSeal({ success: true, data })).toBe('unsealed');
    }
  );

  it.each(['true', 1, 0, 'false', undefined, {}, []])(
    'decodes a successful malformed payload %j as unavailable, never unsealed',
    (data) => {
      expect(decodeConsentSeal({ success: true, data })).toBe('unavailable');
    }
  );

  it('decodes a successful result with no data key as unavailable', () => {
    expect(decodeConsentSeal({ success: true })).toBe('unavailable');
  });

  it.each([
    { success: false, data: true },
    { success: false, data: null },
    { success: false },
    { data: true },
    null,
    undefined,
  ])('decodes a failed or missing result %j as unavailable', (result) => {
    expect(decodeConsentSeal(result)).toBe('unavailable');
  });
});

describe('decodeConsentRecord', () => {
  it.each([
    { granted: true, revoked_at: null },
    { granted: false, revoked_at: null },
    { granted: false, revoked_at: '2026-08-10T00:00:00Z' },
    { granted: false },
    // What `getConsent` synthesises when no Consent entity exists.
    {
      integration_type: 'gmail',
      granted: false,
      scopes: [],
      granted_at: null,
      revoked_at: null,
      source: 'user_granted',
    },
  ])(
    'passes a record with a boolean granted through untouched (%j)',
    (data) => {
      expect(decodeConsentRecord(data)).toBe(data);
    }
  );

  it.each([
    { granted: 'true' },
    { granted: 'false' },
    { granted: 1 },
    { granted: 0 },
    { granted: null },
    { granted: undefined },
    {},
    { revoked_at: '2026-08-10T00:00:00Z' },
  ])('rejects a record whose granted is not a boolean (%j)', (data) => {
    expect(decodeConsentRecord(data)).toBeNull();
  });

  it.each([undefined, null, 'not-a-consent-record', 1, true, []])(
    'rejects a non-object payload (%j)',
    (data) => {
      expect(decodeConsentRecord(data)).toBeNull();
    }
  );

  it('leaves revoked_at to the interlock, which treats any stamp as a refusal', () => {
    const record = decodeConsentRecord({ granted: true, revoked_at: 42 });
    expect(record).not.toBeNull();
    expect(classifyConsentAccess(record, UNSEALED)).toBe(CONSENT_REQUIRED_CODE);
  });
});

/**
 * Epic 62 retro item 22 — the one failure-counter decoder the backfill and the
 * Diagnostics panel share. Absence is the normal pre-first-outcome state (and
 * permanent on installs sealed before the counter reset existed), so it reads
 * as zero; anything that is not a non-negative safe integer is unreadable.
 */
describe('decodeConsentBackfillFailureCount', () => {
  it.each([null, undefined])('decodes an absent counter (%j) as 0', (data) => {
    expect(decodeConsentBackfillFailureCount(data)).toBe(0);
  });

  it.each([0, 1, 3, 42, Number.MAX_SAFE_INTEGER])(
    'passes a non-negative safe integer %j through',
    (data) => {
      expect(decodeConsentBackfillFailureCount(data)).toBe(data);
    }
  );

  it.each([
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.MAX_SAFE_INTEGER + 1,
    '3',
    '0',
    '',
    '3broken',
    true,
    false,
    {},
    [],
    [3],
  ])('decodes a malformed counter %j as unreadable (null)', (data) => {
    expect(decodeConsentBackfillFailureCount(data)).toBeNull();
  });
});

describe('consentErrorCode / consentCodeOf (DW-320)', () => {
  it('reads the code of a thrown ConsentGatedError', () => {
    const error = new ConsentGatedError(CONSENT_UNAVAILABLE_CODE, 'down');
    expect(consentErrorCode(error)).toBe(CONSENT_UNAVAILABLE_CODE);
    expect(consentCodeOf(error)).toEqual({ code: CONSENT_UNAVAILABLE_CODE });
  });

  it.each([new Error('boom'), 'text', null, undefined])(
    'has no code for %s',
    (error) => {
      expect(consentErrorCode(error)).toBeUndefined();
      expect(consentCodeOf(error)).toEqual({});
    }
  );
});
