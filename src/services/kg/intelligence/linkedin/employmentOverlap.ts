// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 56.3 — backend interval-overlap for employment periods on normalized
 * ISO-ish strings ("YYYY" / "YYYY-MM"). Semantically identical to Story 1.9
 * `doPeriodsOverlap` (renderer, JS Dates) and Story 56.2's SQL predicate
 * (`start <= periodEnd AND (end IS NULL OR end >= date)`) — "one definition",
 * replicated here because the renderer util is not importable from main-process
 * code and this compares strings, not Dates. A null start means "unbounded
 * past"; a null end means "open / still current".
 */

export interface Period {
  start: string | null;
  end: string | null;
}

// Sentinels for open bounds. '' sorts before any real date; '￿' after.
const NEG_INF = '';
const POS_INF = '￿';

/**
 * True when the two periods overlap on more than a single boundary point —
 * half-open semantics `a.start < b.end AND b.start < a.end`, treating a null
 * start as -infinity and a null end as +infinity. Strict `<` (not `<=`) so that
 * CONSECUTIVE jobs that abut at a shared boundary year (A ends "2020", B starts
 * "2020") do NOT count as overlapping — they are sequential, not concurrent.
 * Uses lexical string comparison, correct for "YYYY[-MM]" values. Callers that
 * must also treat identical periods as a match (dedup) should combine this with
 * {@link samePeriod}.
 */
export function periodsOverlap(a: Period, b: Period): boolean {
  const aStart = a.start ?? NEG_INF;
  const bStart = b.start ?? NEG_INF;
  const aEnd = a.end ?? POS_INF;
  const bEnd = b.end ?? POS_INF;
  return aStart < bEnd && bStart < aEnd;
}

/** True when two periods have the same (normalized) start and end. */
export function samePeriod(a: Period, b: Period): boolean {
  return a.start === b.start && a.end === b.end;
}

/**
 * True when `inner` lies entirely within `outer` (inclusive), treating null
 * start as -infinity and null end as +infinity. Catches the year-granularity
 * case that half-open overlap misses — e.g. a zero-length "2019–2019" candidate
 * inside an existing "2019–2021" (review P8), so same-company dedup still fires.
 */
export function periodContains(outer: Period, inner: Period): boolean {
  const outerStart = outer.start ?? NEG_INF;
  const outerEnd = outer.end ?? POS_INF;
  const innerStart = inner.start ?? NEG_INF;
  const innerEnd = inner.end ?? POS_INF;
  return outerStart <= innerStart && innerEnd <= outerEnd;
}
