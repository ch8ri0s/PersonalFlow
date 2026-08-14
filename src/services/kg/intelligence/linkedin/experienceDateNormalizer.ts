// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 56.3 — normalize LinkedIn's free-form experience dates into a
 * string-comparable form for the 56.1 `employment_start_date`/`end_date`
 * generated columns and 56.2's string `<=`/`>=` `asOf` predicates.
 *
 * LinkedIn emits dates like "Jan 2021", "January 2021", "2019", "2021-03",
 * "Present". We normalize to:
 *   - "YYYY-MM" when a month is present
 *   - "YYYY"    when only a year is present
 *   - null      when the value is empty / "present" / unparseable
 *
 * Year-only and "YYYY-MM" values sort lexically-correctly against full ISO
 * query dates ("2019" < "2020-06-01", "2021-01" < "2021-06-01"), so the 56.2
 * range predicate stays correct at year/month granularity. A null start means
 * "dateless" — excluded from point-in-time answers per ADR-015 (AC7).
 */

const MONTHS: Record<string, string> = {
  jan: '01',
  january: '01',
  feb: '02',
  february: '02',
  mar: '03',
  march: '03',
  apr: '04',
  april: '04',
  may: '05',
  jun: '06',
  june: '06',
  jul: '07',
  july: '07',
  aug: '08',
  august: '08',
  sep: '09',
  sept: '09',
  september: '09',
  oct: '10',
  october: '10',
  nov: '11',
  november: '11',
  dec: '12',
  december: '12',
};

/**
 * @returns a normalized "YYYY" / "YYYY-MM" string, or null if the input carries
 *   no usable date (empty, "present", or unparseable).
 */
export function normalizeExperienceDate(
  raw: string | undefined
): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (value.length === 0) return null;
  if (/^present$|^current$|^now$/i.test(value)) return null;

  // Already ISO-ish: YYYY, YYYY-MM, YYYY-MM-DD — keep the year+month prefix.
  const iso = /^(\d{4})(?:-(\d{2}))?(?:-\d{2})?$/.exec(value);
  if (iso) {
    // Drop an out-of-range month (e.g. "2021-13") rather than persist a
    // nonexistent month that would sort past December (review P7).
    if (iso[2] && (iso[2] < '01' || iso[2] > '12')) return iso[1];
    return iso[2] ? `${iso[1]}-${iso[2]}` : iso[1];
  }

  const year = /\b(19|20)\d{2}\b/.exec(value);
  if (!year) return null;

  const monthWord = /[A-Za-z]+/.exec(value);
  const month = monthWord ? MONTHS[monthWord[0].toLowerCase()] : undefined;

  return month ? `${year[0]}-${month}` : year[0];
}

export type DateBoundary = 'start' | 'end';

/**
 * Adapt a comparison-form normalized date ("YYYY" / "YYYY-MM" / "YYYY-MM-DD")
 * into the full `YYYY-MM-DD` the relation validator requires for persistence
 * (`RelationshipValidator.isValidDate` rejects anything below day precision, so
 * a raw "2020" / "2020-06" would fail validation and the backfilled relation
 * would never be written).
 *
 * Padding is boundary-aware so the padded day still *bounds* the real interval
 * rather than inventing a point inside it:
 *   - a 'start' pads to the FIRST day of the period ("2020" → "2020-01-01",
 *     "2020-06" → "2020-06-01")
 *   - an 'end' pads to the LAST day ("2020" → "2020-12-31", "2020-06" →
 *     "2020-06-30", leap-year-correct for February)
 *
 * `null` (dateless, per {@link normalizeExperienceDate}) is preserved as null —
 * a dateless start stays a NULL column (review D2 / AC7), never a fabricated
 * date. This is a STORAGE adapter only: dedup/`asOf` comparison keeps using the
 * granularity form from `normalizeExperienceDate`, so matching semantics are
 * unchanged.
 */
export function toStorableDate(
  normalized: string | null,
  boundary: DateBoundary
): string | null {
  if (normalized === null) return null;
  // Already day-precision (defensive — the normalizer emits ≤ month) → as-is.
  if (/^\d{4}-\d{2}-\d{2}/.test(normalized)) return normalized;

  const [yearStr, monthStr] = normalized.split('-');
  if (monthStr === undefined) {
    return boundary === 'start' ? `${yearStr}-01-01` : `${yearStr}-12-31`;
  }
  if (boundary === 'start') return `${yearStr}-${monthStr}-01`;

  // Last calendar day of the month (day 0 of the next month, UTC).
  const lastDay = new Date(
    Date.UTC(Number(yearStr), Number(monthStr), 0)
  ).getUTCDate();
  return `${yearStr}-${monthStr}-${String(lastDay).padStart(2, '0')}`;
}

/**
 * Reverse of {@link toStorableDate} for COMPARISON only (Story 56.3 AC5
 * round-trip). A backfilled year-only stint is PERSISTED at full day precision
 * ("2019" start → "2019-01-01", end → "2019-12-31") so the relation validator
 * accepts it. On a later run the dedup path re-reads those stored dates; if it
 * simply ran them through {@link normalizeExperienceDate} they collapse to MONTH
 * granularity ("2019-01" / "2019-12") while a freshly re-extracted candidate is
 * still YEAR ("2019"). A zero-width "2019".."2019" candidate then neither
 * overlaps nor equals "2019-01".."2019-12", so the same stint is duplicated.
 *
 * This helper recovers the coarse granularity a stored boundary was PADDED from,
 * so both sides compare at the same granularity:
 *   - a stored value equal to the boundary-pad of its own YEAR → "YYYY"
 *     ("2019-01-01" as a start, "2019-12-31" as an end)
 *   - otherwise the normalized "YYYY-MM" / "YYYY" form is kept
 *
 * Year-granularity abut semantics (A ends "2020", B starts "2020" = sequential,
 * not concurrent) are preserved because both bounds coarsen back to the shared
 * year and half-open overlap treats "2020" < "2020" as false. `null` (dateless)
 * stays null. A genuine Jan-1 / Dec-31 day-precision value is coarsened to its
 * year, which only ever makes same-company dedup *more* lenient (a skip), never
 * fabricates a match across companies.
 */
export function coarsenStoredDate(
  raw: string | null | undefined,
  boundary: DateBoundary
): string | null {
  const normalized = normalizeExperienceDate(raw ?? undefined);
  if (normalized === null) return null;
  // Only "YYYY-MM" can hide a coarser year origin; "YYYY" is already coarse.
  if (!/^\d{4}-\d{2}$/.test(normalized)) return normalized;
  const year = normalized.slice(0, 4);
  if (
    typeof raw === 'string' &&
    raw.slice(0, 10) === toStorableDate(year, boundary)
  ) {
    return year;
  }
  return normalized;
}
