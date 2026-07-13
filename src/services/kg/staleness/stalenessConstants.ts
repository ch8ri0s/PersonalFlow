// SPDX-License-Identifier: EUPL-1.2
/**
 * Staleness thresholds (Story 55.3 — Freshness Cockpit).
 *
 * Single source of truth for "when is a contact's verification stale?". The
 * live-path staleness filter (`EntityQueryBuilder.buildWhereClause`), the
 * dashboard "unverified 6+ months" tile count, and the outdated-info insight
 * (`InsightsService.generateOutdatedInfoInsight`) all key off this constant so
 * the four surfaces agree exactly (no third scale). NULL `last_verified_at`
 * ("never verified") counts as most-stale everywhere.
 *
 * Aligns with Story 55.2's stalest-first reconnect ranking semantics.
 */
export const STALE_AFTER_MONTHS = 6;

/**
 * ISO timestamp of the staleness cutoff: `now` minus {@link STALE_AFTER_MONTHS}.
 * A contact is "stale" when `last_verified_at` is NULL or strictly older than
 * this cutoff. Passed as a bound parameter to the WHERE predicate — never
 * interpolated into SQL.
 *
 * @param now - the reference "now" (production passes `new Date()`).
 */
export function stalenessCutoffIso(now: Date): string {
  const cutoff = new Date(now.getTime());
  // UTC arithmetic so the cutoff is deterministic regardless of the host
  // timezone / DST (a local `setMonth` would shift the ISO output by the
  // offset delta between the two months).
  const day = cutoff.getUTCDate();
  cutoff.setUTCMonth(cutoff.getUTCMonth() - STALE_AFTER_MONTHS);
  // Month-end rollover clamp: e.g. the 31st minus 6 months lands on a shorter
  // month and overflows into the next one (Mar 31 → Sep 31 → Oct 1). If the
  // day-of-month changed, snap back to the last day of the intended month.
  if (cutoff.getUTCDate() !== day) {
    cutoff.setUTCDate(0);
  }
  return cutoff.toISOString();
}
