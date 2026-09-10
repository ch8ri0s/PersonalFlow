// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 62.3 — the shared consent interlock.
 *
 * One pure decision function over `(consent record, seal present)`, plus the
 * two `ServiceResult.code` constants the gates emit and the backfill seal key
 * the interlock reads through its `sealPresent` argument.
 *
 * Placement: a gate under `src/plugins/gmail/` and (from Story 62.4) one under
 * `src/plugins/apple-contacts/` both consume this, so it cannot live in either
 * plugin. The seal key lives HERE rather than in
 * `src/electron/initialization/consent-backfill.ts` so a core module never has
 * to import `src/electron/**`; that module re-exports it for its existing
 * importers.
 *
 * Pure — no I/O, no `ServiceResult`, no logging. The reading of consent and of
 * the seal belongs to each plugin's gate.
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

/** The `Consent` entity shape the interlock reads (subset). */
export interface ConsentInterlockRecord {
  granted?: boolean;
  revoked_at?: string | null;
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
 * unreachable through `getConsent` (see above); the nullable parameter exists
 * for direct callers and for parity with Apple/Gmail gate wrappers that pass
 * through `getConsent`'s nullable result, and deliberately gets no separate
 * handling path.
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
