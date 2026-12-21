// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 54.1 — the generic plugin activation-consent gate
 * (`src/plugins/core/activationConsent.ts`), exercised for `outlook`.
 *
 * The gate shares one algorithm with the Gmail gate over the one
 * `classifyConsentAccess` predicate; the interlock's own branches are pinned in
 * tests/unit/services/kg/privacy/consentInterlock.test.ts. This file is
 * scenario-table driven: each row is one (consent store, seal store) state and
 * the refusal code the gate must report (`null` = allowed).
 */
import { describe, it, expect, vi } from 'vitest';
import {
  createActivationConsentGate,
  CONSENT_BACKFILL_SEAL_KEY as CORE_SEAL_KEY,
  CONSENT_REQUIRED_CODE as CORE_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE as CORE_UNAVAILABLE_CODE,
} from '../../../../src/plugins/core/activationConsent';
import * as coreIndex from '../../../../src/plugins/core/index';
import {
  CONSENT_BACKFILL_SEAL_KEY,
  CONSENT_REQUIRED_CODE,
  CONSENT_UNAVAILABLE_CODE,
} from '../../../../src/services/kg/privacy/consentInterlock';

const GRANTED = { granted: true, revoked_at: null };
const REVOKED = { granted: false, revoked_at: '2026-08-10T00:00:00Z' };
/** What `getConsent` synthesises when no Consent entity exists. */
const ABSENT = { granted: false, granted_at: null, revoked_at: null };

const REQUIRED = 'CONSENT_REQUIRED';
const UNAVAILABLE = 'CONSENT_UNAVAILABLE';

type Mock = ReturnType<typeof vi.fn>;
/** Successful store read carrying `data`. */
const ok = (data: unknown) => ({ success: true, data });
/** A store that always answers with `payload`. */
const answers = (payload: unknown): Mock => vi.fn().mockResolvedValue(payload);
/** A store that answers each successive call with the next payload. */
const sequence = (...payloads: unknown[]): Mock =>
  payloads.reduce<Mock>(
    (fn, payload) => fn.mockResolvedValueOnce(payload),
    vi.fn()
  );
const SEALED = ok(true);
const UNSEALED = ok(null);

function makeGate(
  getConsent: Mock,
  getSetting: Mock,
  type: Parameters<typeof createActivationConsentGate>[0] = 'outlook',
  displayName?: string
) {
  return createActivationConsentGate(
    type,
    {
      consentService: { getConsent } as never,
      settingsService: { getSetting },
    },
    displayName
  );
}

describe('createActivationConsentGate — core surface', () => {
  it('re-exports the shared interlock codes and seal key unchanged', () => {
    expect([CORE_REQUIRED_CODE, CORE_UNAVAILABLE_CODE, CORE_SEAL_KEY]).toEqual([
      CONSENT_REQUIRED_CODE,
      CONSENT_UNAVAILABLE_CODE,
      CONSENT_BACKFILL_SEAL_KEY,
    ]);
    expect(coreIndex.createActivationConsentGate).toBe(
      createActivationConsentGate
    );
    expect(coreIndex.CONSENT_REQUIRED_CODE).toBe(REQUIRED);
  });

  it('reads the integration type it was built for, and the canonical seal key', async () => {
    const getConsent = answers(ok(GRANTED));
    const getSetting = answers(SEALED);
    await expect(
      makeGate(getConsent, getSetting, 'linkedin')()
    ).resolves.toBeNull();
    expect(getConsent).toHaveBeenCalledWith('linkedin');
    expect(getSetting).toHaveBeenCalledWith(CONSENT_BACKFILL_SEAL_KEY);
  });

  it.each([
    ['the display name', 'Outlook', 'Outlook'],
    [
      'the integration type when no display name is given',
      undefined,
      'outlook',
    ],
  ])('names %s in its messages', async (_label, displayName, expected) => {
    const gate = makeGate(
      answers(ok(REVOKED)),
      answers(SEALED),
      'outlook',
      displayName
    );
    await expect(gate()).resolves.toEqual({
      code: REQUIRED,
      error: `Consent for ${expected} is missing or has been withdrawn`,
    });
  });

  it('returns a fresh refusal object per call (callers may mutate it)', async () => {
    const gate = makeGate(answers(ok(REVOKED)), answers(SEALED));
    const [first, second] = [await gate(), await gate()];
    expect(first).toEqual(second);
    expect(first).not.toBe(second);
  });
});

describe('createActivationConsentGate — allow / refuse / fail closed', () => {
  // [scenario, consent store answer, seal store answer, expected refusal code]
  const scenarios: Array<[string, Mock, Mock, string | null]> = [
    [
      'sealed + absent consent → refuse',
      answers(ok(ABSENT)),
      answers(SEALED),
      REQUIRED,
    ],
    [
      'unsealed + absent consent → allow',
      answers(ok(ABSENT)),
      answers(UNSEALED),
      null,
    ],
    [
      'unsealed (false payload) + absent → allow',
      answers(ok(ABSENT)),
      answers(ok(false)),
      null,
    ],
    ['sealed + granted → allow', answers(ok(GRANTED)), answers(SEALED), null],
    [
      'sealed + revoked → refuse',
      answers(ok(REVOKED)),
      answers(SEALED),
      REQUIRED,
    ],
    [
      'unsealed + revoked → refuse (revocation is never softened)',
      answers(ok(REVOKED)),
      answers(UNSEALED),
      REQUIRED,
    ],
    [
      'failed consent read (sealed) → unavailable',
      answers({ success: false, error: 'db down' }),
      answers(SEALED),
      UNAVAILABLE,
    ],
    [
      'failed consent read (unsealed) → unavailable, not allow',
      answers({ success: false }),
      answers(UNSEALED),
      UNAVAILABLE,
    ],
    [
      'thrown consent read → unavailable',
      vi.fn().mockRejectedValue(new Error('boom')),
      answers(SEALED),
      UNAVAILABLE,
    ],
    [
      'thrown seal read → unavailable, not unsealed',
      answers(ok(ABSENT)),
      vi.fn().mockRejectedValue(new Error('boom')),
      UNAVAILABLE,
    ],
    [
      'seal read reports failure → unavailable',
      answers(ok(ABSENT)),
      answers({ success: false, data: true }),
      UNAVAILABLE,
    ],
    [
      'seal payload malformed (string) → unavailable',
      answers(ok(ABSENT)),
      answers(ok('true')),
      UNAVAILABLE,
    ],
    [
      'seal read returns null → unavailable',
      answers(ok(ABSENT)),
      answers(null),
      UNAVAILABLE,
    ],
    [
      'consent payload undefined → unavailable',
      answers(ok(undefined)),
      answers(UNSEALED),
      UNAVAILABLE,
    ],
    [
      'consent payload null → unavailable',
      answers(ok(null)),
      answers(UNSEALED),
      UNAVAILABLE,
    ],
    [
      'consent payload not a record → unavailable',
      answers(ok('not-a-consent-record')),
      answers(UNSEALED),
      UNAVAILABLE,
    ],
    [
      'unsealed absence whose re-check read fails → unavailable',
      answers(ok(ABSENT)),
      sequence(UNSEALED, { success: false }),
      UNAVAILABLE,
    ],
    // Epic 62 retro item 23 — malformed payloads decode as unreadable.
    [
      'seal payload malformed (number) → unavailable',
      answers(ok(ABSENT)),
      answers(ok(1)),
      UNAVAILABLE,
    ],
    [
      'seal payload malformed (undefined) → unavailable',
      answers(ok(ABSENT)),
      answers(ok(undefined)),
      UNAVAILABLE,
    ],
    [
      'seal payload malformed (object) → unavailable',
      answers(ok(ABSENT)),
      answers(ok({})),
      UNAVAILABLE,
    ],
    [
      'unsealed absence whose re-check payload is malformed → unavailable',
      answers(ok(ABSENT)),
      sequence(UNSEALED, ok('true')),
      UNAVAILABLE,
    ],
    [
      'empty consent record (sealed) → unavailable, not declined',
      answers(ok({})),
      answers(SEALED),
      UNAVAILABLE,
    ],
    [
      'empty consent record (unsealed) → unavailable, not allow',
      answers(ok({})),
      answers(UNSEALED),
      UNAVAILABLE,
    ],
    [
      'granted is a string (sealed) → unavailable',
      answers(ok({ granted: 'true', revoked_at: null })),
      answers(SEALED),
      UNAVAILABLE,
    ],
    [
      'granted is a number (unsealed) → unavailable',
      answers(ok({ granted: 1, revoked_at: null })),
      answers(UNSEALED),
      UNAVAILABLE,
    ],
    [
      'granted is null (sealed) → unavailable',
      answers(ok({ granted: null, revoked_at: null })),
      answers(SEALED),
      UNAVAILABLE,
    ],
  ];

  it.each(scenarios)('%s', async (_label, getConsent, getSetting, expected) => {
    const refusal = await makeGate(getConsent, getSetting)();
    expect(refusal?.code ?? null).toBe(expected);
    if (expected === UNAVAILABLE) {
      expect(refusal?.error).toBe('Could not verify consent for outlook');
    }
  });

  it('does not re-read the seal for a genuine grant on an unsealed store', async () => {
    const getSetting = answers(UNSEALED);
    await expect(
      makeGate(answers(ok(GRANTED)), getSetting)()
    ).resolves.toBeNull();
    expect(getSetting).toHaveBeenCalledTimes(1);
  });
});

describe('createActivationConsentGate — never caches', () => {
  it('re-reads consent on every call, so a revocation binds immediately', async () => {
    const getConsent = sequence(ok(GRANTED), ok(REVOKED));
    const gate = makeGate(getConsent, answers(SEALED));

    await expect(gate()).resolves.toBeNull();
    expect((await gate())?.code).toBe(REQUIRED);
    expect(getConsent).toHaveBeenCalledTimes(2);
  });

  it('re-reads the SEAL on every call — the same instance flips allow → refuse', async () => {
    // Kills a construction-time seal cache: the backfill runs after plugin
    // load, so a session that starts unsealed must not stay ungated forever.
    const getSetting = sequence(UNSEALED, UNSEALED, SEALED);
    const gate = makeGate(answers(ok(ABSENT)), getSetting);

    await expect(gate()).resolves.toBeNull();
    expect((await gate())?.code).toBe(REQUIRED);
    expect(getSetting).toHaveBeenCalledTimes(3);
  });

  it('re-checks an unsealed absence before allowing it', async () => {
    const getSetting = sequence(UNSEALED, SEALED);
    const gate = makeGate(answers(ok(ABSENT)), getSetting);

    await expect(gate()).resolves.toMatchObject({ code: REQUIRED });
    expect(getSetting).toHaveBeenCalledTimes(2);
  });
});
