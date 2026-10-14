// SPDX-License-Identifier: EUPL-1.2
/**
 * Canonical interaction-recency constants.
 *
 * Single source of truth for the 90-day interaction-recency signal. Both the
 * Gmail suggestion scorer (`SuggestionScoringService.computeRecencyScore`) and
 * the gap-analysis `stale_interaction` rule (`GapAnalysisService`, Story 49.1)
 * key off {@link RECENCY_HALF_LIFE_DAYS} so the two never drift — per Story 49.1
 * AC6, "do NOT introduce a second, divergent threshold constant".
 *
 * This is INTERACTION recency (time since the last meeting/call/note), a
 * different axis from verification staleness (`STALE_AFTER_MONTHS` /
 * `stalenessCutoffIso` in `../staleness/stalenessConstants`, which keys off
 * `last_verified_at`). The two scales are intentionally separate.
 */
export const RECENCY_HALF_LIFE_DAYS = 90;

/** Milliseconds per day — shared day-diff unit. */
export const MS_PER_DAY = 86_400_000;
