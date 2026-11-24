// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.3 — the shared consent interlock.
 *
 * One pure decision function over `(consent record, seal present)`, the two
 * strict decoders every reader routes its raw seal and consent payloads
 * through, the two `ServiceResult.code` constants the gates emit, and the
 * backfill seal key the interlock reads through its `sealPresent` argument.
 * The backfill's failure-counter key and decoder sit here too, so the
 * backfill and the renderer Diagnostics panel read the counter one way.
 *
 * Placement: a gate under `src/plugins/gmail/` and (from Story 62.4) one under
 * `src/plugins/apple-contacts/` both consume this, so it cannot live in either
 * plugin. The seal key lives HERE rather than in
 * `src/electron/initialization/consent-backfill.ts` so a core module never has
 * to import `src/electron/**`; that module re-exports it for its existing
 * importers.
 *
 * Pure — no I/O, no imports, no logging. The reading of consent and of the
 * seal belongs to each gate; deciding what a raw payload means lives here.
 */

/** Settings key: set to `true` once the Story 62.1 backfill has completed. */
export const CONSENT_BACKFILL_SEAL_KEY = 'privacy.consentBackfill.v1';

/**
 * Settings key: consecutive failed backfill runs (Story 62.1 / 62.6 AC11).
 * Lives here so the renderer Diagnostics panel can read it without importing
 * `src/electron/**`.
 */
export const CONSENT_BACKFILL_FAILURE_COUNT_KEY =
  'privacy.consentBackfill.failureCount';

/** Consecutive failures before the Diagnostics panel surfaces the condition. */
export const CONSENT_BACKFILL_FAILURE_THRESHOLD = 3;

/**
 * Decode the `data` of a successful settings read of
 * {@link CONSENT_BACKFILL_FAILURE_COUNT_KEY}.
 *
 * - `null` / `undefined` → `0`. An absent key is the normal state before the
 *   first backfill outcome, and the permanent state on installs sealed before
 *   the counter reset existed — not an unreadable counter.
 * - a non-negative safe integer → itself.
 * - anything else (`-1`, `1.5`, `'3'`, `{}`) → `null`: unreadable. The
 *   backfill then logs its marker without overwriting the value, and
 *   Diagnostics shows "status unavailable"; neither guesses a number.
 *
 * Takes the payload, not the `ServiceResult`: a failed read is already
 * "unreadable" to both readers before this runs.
 */
export function decodeConsentBackfillFailureCount(
  data: unknown
): number | null {
  if (data === null || data === undefined) return 0;
  return typeof data === 'number' && Number.isSafeInteger(data) && data >= 0
    ? data
    : null;
}

/**
 * `ServiceResult.code` for "consent is missing or withdrawn".
 *
 * UPPERCASE on purpose (Story 62.3 AC6). The LinkedIn extension's
 * `CAPTURE_CONSENT_REQUIRED_CODE = 'consent_required'`
 * (`src/plugins/linkedin/server/captureConsentGate.ts`) is a different
 * transport — an HTTP response body the shipped Chrome extension branches on —
 * and must be neither renamed nor reused here.
 */
export const CONSENT_REQUIRED_CODE = 'CONSENT_REQUIRED';

/**
 * `ServiceResult.code` for "the consent store could not be read".
 *
 * Deliberately distinct from {@link CONSENT_REQUIRED_CODE}: an unreadable
 * store must never be reported to the user as "you declined" (FR25).
 */
export const CONSENT_UNAVAILABLE_CODE = 'CONSENT_UNAVAILABLE';

/**
 * Thrown when a consent gate refuses access and the caller must propagate
 * the code through a catch that would otherwise flatten to a message string
 * (Story 62.6 Shape B — Gmail requireAccessToken / getMessages / getContacts).
 */
export class ConsentGatedError extends Error {
  readonly code: typeof CONSENT_REQUIRED_CODE | typeof CONSENT_UNAVAILABLE_CODE;

  constructor(
    code: typeof CONSENT_REQUIRED_CODE | typeof CONSENT_UNAVAILABLE_CODE,
    message: string
  ) {
    super(message);
    this.name = 'ConsentGatedError';
    this.code = code;
  }
}

/**
 * The `code` of a thrown {@link ConsentGatedError}, or `undefined` for any
 * other error — so a catch can keep a consent refusal's code (DW-320).
 */
export function consentErrorCode(
  error: unknown
): ConsentGatedError['code'] | undefined {
  return error instanceof ConsentGatedError ? error.code : undefined;
}

/**
 * `{ code }` for a thrown {@link ConsentGatedError}, else `{}` — to spread
 * into a failed `ServiceResult` (DW-320).
 */
export function consentCodeOf(error: unknown): {
  code?: ConsentGatedError['code'];
} {
  const code = consentErrorCode(error);
  return code ? { code } : {};
}

/** The `Consent` entity shape the interlock reads (subset). */
export interface ConsentInterlockRecord {
  granted?: boolean;
  revoked_at?: string | null;
}

/**
 * The three states a backfill-seal read can produce. Only `unsealed` softens
 * the interlock (absence allows); `unavailable` must map to
 * {@link CONSENT_UNAVAILABLE_CODE} and never to the compatibility allow branch.
 */
export type ConsentSealState = 'sealed' | 'unsealed' | 'unavailable';

/**
 * Decode a settings read of {@link CONSENT_BACKFILL_SEAL_KEY}.
 *
 * - `success: true` and `data === true` → `sealed`.
 * - `success: true` and `data` `null` / `false` → `unsealed` (an absent key
 *   arrives as `data: null`).
 * - anything else — a failed or missing result, or a successful payload that
 *   is neither of the above (`'true'`, `1`, `undefined`, `{}`) → `unavailable`.
 *
 * The one seal decision for every reader. For the gates (Gmail, the plugin
 * activation gate, Apple) and the renderer, a malformed payload must never
 * read as "unsealed", which would open the absence-allows branch (FR25). The
 * backfill's own `isSealed` deliberately treats `unavailable` as "not
 * sealed": it re-runs and rewrites the seal, which self-heals a malformed one.
 */
export function decodeConsentSeal(
  result: { success?: boolean; data?: unknown } | null | undefined
): ConsentSealState {
  if (result?.success !== true) return 'unavailable';
  if (result.data === true) return 'sealed';
  if (result.data === null || result.data === false) return 'unsealed';
  return 'unavailable';
}

/**
 * Decode a consent payload (`getConsent`'s `data`, or a renderer row) into
 * the record {@link classifyConsentAccess} reads.
 *
 * Returns `null` — "unreadable", which every caller maps to
 * {@link CONSENT_UNAVAILABLE_CODE} — when the payload is not an object or its
 * `granted` is not a boolean. `getConsent` synthesises `granted: false` for an
 * absent record, so a missing or non-boolean `granted` is corruption, not
 * absence: classifying it would read as "declined" on a sealed store and as
 * "allow" on an unsealed one (FR25).
 *
 * `revoked_at` passes through unvalidated on purpose: the interlock treats any
 * non-null stamp as a revocation, which already fails closed.
 */
export function decodeConsentRecord(
  data: unknown
): ConsentInterlockRecord | null {
  if (data === null || typeof data !== 'object') return null;
  const { granted } = data as { granted?: unknown };
  return typeof granted === 'boolean' ? (data as ConsentInterlockRecord) : null;
}

/**
 * Verdict of {@link classifyConsentAccess}.
 * `CONSENT_UNAVAILABLE` is produced only by the gate (unread store), never here.
 */
export type ConsentAccessDecision = 'allow' | typeof CONSENT_REQUIRED_CODE;

/**
 * Decide whether a consent record permits access.
 *
 * Classification is derived from `(granted, revoked_at)`, never from a null
 * check: `ConsentService.getConsent` SYNTHESISES
 * `{ granted: false, granted_at: null, revoked_at: null }` when no entity
 * exists, so "absent" and "recorded but unstamped" arrive in the same shape.
 *
 * - `granted === true` and no `revoked_at` → allow.
 * - `granted === true` WITH a `revoked_at` → refuse on both seal branches;
 *   ambiguous data fails closed (FR30).
 * - `granted === false` WITH a `revoked_at` → refuse on both seal branches;
 *   an explicit, persisted "no" (FR9).
 * - anything else (absence, or `granted: false` with no stamp) → refuse when
 *   the seal is present, allow when it is absent (FR11, NFR3). The backfill is
 *   fire-and-forget and runs after handler registration, so an unsealed store
 *   legitimately means "we do not know yet".
 *
 * The final branch also absorbs `null` / `undefined`. That input is
 * unreachable through `getConsent` (see above), and the gates decode through
 * {@link decodeConsentRecord} first, mapping a null decode to
 * `CONSENT_UNAVAILABLE` before this runs. The nullable parameter exists for
 * direct callers and deliberately gets no separate handling path.
 */
export function classifyConsentAccess(
  consent: ConsentInterlockRecord | null | undefined,
  sealPresent: boolean
): 'allow' | typeof CONSENT_REQUIRED_CODE {
  if (consent?.granted === true) {
    return consent.revoked_at == null ? 'allow' : CONSENT_REQUIRED_CODE;
  }
  if (consent?.granted === false && consent.revoked_at != null) {
    return CONSENT_REQUIRED_CODE;
  }
  return sealPresent ? CONSENT_REQUIRED_CODE : 'allow';
}
