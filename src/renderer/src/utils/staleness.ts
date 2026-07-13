// SPDX-License-Identifier: EUPL-1.2
/**
 * Verification-staleness display helpers (Story 55.3 — Freshness Cockpit).
 *
 * Pure, renderer-side classification of a contact's `lastVerifiedAt` into a
 * three-state status used by the contact list "Last verified" column, the
 * re-check queue, and the dashboard tile. Mirrors the backend threshold
 * (`STALE_AFTER_MONTHS` in `src/services/kg/staleness/stalenessConstants.ts`) —
 * kept as a renderer-local constant because the renderer cannot import main
 * process modules. NULL/undefined = never verified = most stale.
 */
export const STALE_AFTER_MONTHS = 6;

export type VerificationStatus = 'never' | 'stale' | 'fresh';

/**
 * Classify a `lastVerifiedAt` ISO string (or NULL) relative to `now`.
 * - `never`  → NULL/undefined/unparseable ("never verified", most stale)
 * - `stale`  → verified longer ago than {@link STALE_AFTER_MONTHS}
 * - `fresh`  → verified within the threshold
 */
export function verificationStatus(
  lastVerifiedAt: string | null | undefined,
  now: Date = new Date()
): VerificationStatus {
  if (!lastVerifiedAt) return 'never';
  const verified = new Date(lastVerifiedAt);
  if (Number.isNaN(verified.getTime())) return 'never';

  const cutoff = new Date(now.getTime());
  // UTC arithmetic — deterministic regardless of host timezone / DST.
  const day = cutoff.getUTCDate();
  cutoff.setUTCMonth(cutoff.getUTCMonth() - STALE_AFTER_MONTHS);
  // Month-end rollover clamp: e.g. the 31st minus 6 months lands on a shorter
  // month and overflows into the next one (Mar 31 → Sep 31 → Oct 1). If the
  // day-of-month changed, snap back to the last day of the intended month.
  if (cutoff.getUTCDate() !== day) {
    cutoff.setUTCDate(0);
  }

  return verified.getTime() < cutoff.getTime() ? 'stale' : 'fresh';
}

/**
 * True when a contact should surface in the "unverified 6+ months" set
 * (never-verified OR stale). Matches the backend filter definition.
 */
export function isStaleOrNever(
  lastVerifiedAt: string | null | undefined,
  now: Date = new Date()
): boolean {
  return verificationStatus(lastVerifiedAt, now) !== 'fresh';
}
