// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA — cadence scheduler + lifecycle constants.
 *
 * Story 59.4: sibling of `./dmaConstants.ts` (OAuth/consent/geo-gate, 59.1)
 * and `./dmaSnapshotConstants.ts` (the pull's own API constants, 59.2) —
 * kept separate because this file is scoped to the scheduler/lifecycle
 * story that owns it, same split rationale as `dmaSnapshotConstants.ts`'s
 * own module doc.
 */

/**
 * Default pull cadence, in days. FR-AR51 gives a 14-30 day range; 21 is the
 * single default constant (a mid-range value balancing freshness against
 * quota/Review-Inbox noise per the story's Open Question #1) — user-
 * adjustable via the `dma_cadence_days` setting.
 */
export const DMA_CADENCE_DAYS_DEFAULT = 21;

/**
 * How often the scheduler's `setInterval` fires to ask "is a pull due yet?"
 * This is NOT the cadence — the cadence (14-30 days) is decided against the
 * last complete snapshot's `pulled_at`, not against this poll frequency. An
 * hourly poll keeps the "is it due" check cheap and restart-safe without
 * being the timer that drives 21-day-apart pulls.
 */
export const DMA_SCHEDULER_POLL_MS = 3_600_000;

/** Settings key: `false` explicitly pauses the scheduler. Connecting DMA is
 * itself the opt-in (unlike the calendar scheduler's opt-in flag) — see
 * `LinkedInDmaSnapshotScheduler.isAutoSyncEnabled` for the default-enabled
 * rationale. */
export const DMA_AUTO_SYNC_ENABLED_SETTING_KEY = 'dma_auto_sync_enabled';

/** Settings key: cadence override, in days (14-30, validated at the IPC
 * boundary; sanitized again inside the scheduler for defense in depth). */
export const DMA_CADENCE_DAYS_SETTING_KEY = 'dma_cadence_days';

/** Settings key: warning-window override, in days, before `expires_at` at
 * which the re-consent prompt surfaces. Defaults to the EXISTING
 * `DMA_RECONSENT_THRESHOLD_DAYS` (30) from `dmaConstants.ts` — this setting
 * only overrides the `thresholdDays` argument passed into the existing
 * `isDmaConsentExpiringSoon`; it is never a second expiry computation. */
export const DMA_EXPIRY_WARNING_DAYS_SETTING_KEY = 'dma_expiry_warning_days';

/** Settings key: ISO `granted_at` of the consent grant the expiry warning
 * was last surfaced for. De-dupe key — a successful re-consent changes
 * `granted_at`, which naturally resets this and re-arms the warning. */
export const DMA_EXPIRY_WARNED_AT_SETTING_KEY = 'dma_expiry_warned_at';

/** Minimum/maximum user-configurable cadence, in days (FR-AR51's range). */
export const DMA_CADENCE_DAYS_MIN = 14;
export const DMA_CADENCE_DAYS_MAX = 30;

/**
 * Sanitize a `dma_cadence_days` setting read: a non-number, NaN, or a value
 * under 1 day falls back to {@link DMA_CADENCE_DAYS_DEFAULT} rather than
 * producing a broken (zero/negative/Infinity) cadence interval. Defense in
 * depth alongside the IPC boundary's Zod `.min(14).max(30)` validation — a
 * setting can still be hand-edited or come from a pre-validation era.
 */
export function sanitizeCadenceDays(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
    return DMA_CADENCE_DAYS_DEFAULT;
  }
  return value;
}

/**
 * Sanitize a `dma_expiry_warning_days` setting read, falling back to
 * {@link DMA_RECONSENT_THRESHOLD_DAYS} (the pre-59.4 default from
 * `dmaConstants.ts`) on the same invalid-value conditions as
 * {@link sanitizeCadenceDays}.
 */
export function sanitizeWarningDays(
  value: unknown,
  fallback: number
): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 1) {
    return fallback;
  }
  return value;
}
