// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure capture-health math for the Diagnostics panel (Story 57.2).
 *
 * All helpers are total functions over the aggregate counts pushed by the
 * extension: a zero-capture window is a normal input, never a division by
 * zero. Nothing here touches IPC, i18n, or React — it is unit-testable in
 * isolation and is the single place the drift heuristic is tuned.
 */

/** Extraction-source counts over the rolling window (renderer camelCase). */
export interface CaptureCounts {
  voyager: number;
  dom: number;
  manualEdit: number;
}

/** Per-source share of the window, each in [0, 1]. */
export interface SourceShare {
  voyager: number;
  dom: number;
  manualEdit: number;
  /** Total captures the shares are computed over. */
  total: number;
}

/**
 * DOM share above which LinkedIn is assumed to have changed.
 *
 * Voyager is the clean structured path; DOM is the brittle fallback. A DOM
 * share above half means the structured path is failing more often than it
 * succeeds — the leading indicator of LinkedIn DOM/API drift (UU-12 / O-8).
 */
export const DOM_DRIFT_SHARE_THRESHOLD = 0.5;

/**
 * Beyond this age a snapshot is called out as possibly out of date.
 *
 * The extension pushes roughly once a minute WHILE it is installed and the
 * app is running, so anything a week old means the extension stopped
 * reporting — the numbers describe the past, not the present, and the panel
 * must say so rather than render them as if live.
 */
export const SNAPSHOT_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether a snapshot is old enough to need the "may be out of date" qualifier. */
export function isSnapshotStale(
  receivedAt: number,
  now: number = Date.now()
): boolean {
  return now - receivedAt > SNAPSHOT_STALE_AFTER_MS;
}

/** Whole days since the snapshot arrived (floored, never negative). */
export function daysSince(
  receivedAt: number,
  now: number = Date.now()
): number {
  return Math.max(0, Math.floor((now - receivedAt) / (24 * 60 * 60 * 1000)));
}

/**
 * Minimum captures in the window before the drift heuristic fires at all.
 *
 * Without this bound, a single early DOM capture (share 1.0 over a window
 * of 1) would raise a false alarm on a brand-new install.
 */
export const DOM_DRIFT_MIN_CAPTURES = 10;

export interface DomDriftOptions {
  minCaptures?: number;
  domShareThreshold?: number;
}

/** Total captures in the window. Zero-safe by construction. */
export function totalCaptures(counts: CaptureCounts): number {
  return counts.voyager + counts.dom + counts.manualEdit;
}

/**
 * Share of the window per extraction source.
 *
 * A zero-capture window yields all-zero shares (NOT NaN) so the panel can
 * render "0%" honestly instead of "NaN%".
 */
export function computeSourceShare(counts: CaptureCounts): SourceShare {
  const total = totalCaptures(counts);
  if (total <= 0) {
    return { voyager: 0, dom: 0, manualEdit: 0, total: 0 };
  }
  return {
    voyager: counts.voyager / total,
    dom: counts.dom / total,
    manualEdit: counts.manualEdit / total,
    total,
  };
}

/**
 * Selector-failure rate = selector failures ÷ DOM captures in the window.
 *
 * Only DOM captures can produce a selector failure, so a window with no DOM
 * captures has a rate of 0 rather than an undefined ratio. The result is
 * clamped to [0, 1] so a corrupt failure count can never render > 100%.
 */
export function computeSelectorFailureRate(
  selectorFailures: number,
  domCaptures: number
): number {
  if (domCaptures <= 0 || selectorFailures <= 0) return 0;
  return Math.min(1, selectorFailures / domCaptures);
}

/**
 * DOM share among the captures that actually chose between the structured
 * path and the fallback, i.e. `dom / (voyager + dom)`.
 *
 * `manual-edit` is deliberately EXCLUDED from the denominator. It records
 * that the user edited a captured field, not which extractor produced it,
 * so counting it would dilute a structured-vs-fallback signal: a user who
 * edits most of their captures could suppress the drift warning entirely
 * while the structured path was failing on every single profile.
 *
 * Zero-safe: no structured-or-fallback captures yields 0, not NaN.
 */
export function computeDomFallbackShare(counts: CaptureCounts): number {
  const decided = counts.voyager + counts.dom;
  return decided > 0 ? counts.dom / decided : 0;
}

/**
 * DOM-fallback drift heuristic: DOM share (over voyager + dom only, see
 * `computeDomFallbackShare`) STRICTLY above the threshold, across AT LEAST
 * the minimum number of such captures.
 *
 * The two bounds differ on purpose:
 * - exactly `DOM_DRIFT_SHARE_THRESHOLD` is not a spike (a 50/50 split is
 *   ambiguous, not evidence of drift);
 * - exactly `DOM_DRIFT_MIN_CAPTURES` captures IS enough evidence to judge.
 */
export function isDomDriftSpike(
  counts: CaptureCounts,
  options: DomDriftOptions = {}
): boolean {
  const minCaptures = options.minCaptures ?? DOM_DRIFT_MIN_CAPTURES;
  const domShareThreshold =
    options.domShareThreshold ?? DOM_DRIFT_SHARE_THRESHOLD;

  const decided = counts.voyager + counts.dom;
  if (decided < minCaptures) return false;

  return computeDomFallbackShare(counts) > domShareThreshold;
}
