# ADR-0027: Dual comparison-vs-storage representation for partial employment dates

**Status:** Accepted
**Date:** 2026-07-13
**PR:** #636

## Context

Career-history backfill (Story 56.3, FR-AR48) turns a LinkedIn rich profile's
`experiences[]` into dated historical `works_at` relations, so the temporal
`asOf()` queries (56.2) have years of history from the first capture. Two
pre-existing constraints collide on the date fields:

- **Persistence** goes through `RelationshipValidator.isValidDate`, which
  rejects anything below full day precision. A raw `"2020"` or `"2020-06"`
  fails validation and the relation is never written.
- **Comparison** (56.1's generated `employment_start_date`/`end_date` columns
  and 56.2's string `<=`/`>=` `asOf` predicates) works on lexical string order,
  where granular forms sort correctly against full ISO query dates
  (`"2019" < "2020-06-01"`, `"2021-01" < "2021-06-01"`).

LinkedIn emits free-form, frequently sub-day dates ("Jan 2021", "2019",
"Present"). Feeding those straight to either path is wrong: pad too early and
dedup/`asOf` compare against a fabricated day; pad too late and the write
validator rejects them.

## Decision

Keep **two representations** of an employment date, split at the write seam:

- **Comparison form** — `normalizeExperienceDate` emits `"YYYY"` / `"YYYY-MM"`
  (granular, lexically-correct), or `null` for empty/"Present"/unparseable.
  This is what dedup (`careerHistoryMatcher`) and `asOf` read.
- **Storage form** — `toStorableDate` adapts the comparison form to the full
  `YYYY-MM-DD` the validator requires, **boundary-aware** so the padded day
  *bounds* the real interval instead of inventing a point inside it: a `start`
  pads to the first day (`"2020"`→`"2020-01-01"`), an `end` pads to the last
  (`"2020"`→`"2020-12-31"`, leap-year-correct via `Date.UTC(y, m, 0)`).

A **dateless** period is a first-class value: `null` propagates through
`toStorableDate` unchanged and `CompanyRelationManager.createWorksAtRelation`
stores it as a NULL start column (the `startDate: null` explicit-dateless
contract, review D2), excluded from point-in-time answers. Provenance
(`source`/`confidence`) is carried onto the relation itself, not only an
observation (review D3).

## Consequences

- Any future writer of `works_at` dates (other importers, manual edits, other
  connectors) MUST pad partial dates at the write boundary and MUST compare on
  the granular form — the two forms are not interchangeable.
- Matching semantics are unchanged by storage padding: dedup and `asOf` never
  see the padded day, so year/month-granularity overlap detection stays exact.
- `createWorksAtRelation.startDate` is now tri-state — `null` = dateless (NULL
  column), a value = that date, and *omitted/`undefined`/`''`* still defaults to
  `now()` (the legacy live-employment behavior). Callers wanting dateless MUST
  pass `null` explicitly; omission silently stamps today. This footgun is the
  main ongoing maintenance risk of the decision.
- Out-of-range months in ISO-ish input (`"2021-13"`) degrade to the year rather
  than persisting a month that sorts past December (review P7).

## Alternatives considered

- **Pad at extraction, store day-precision everywhere.** Rejected: dedup and
  `asOf` would compare against a fabricated day, making a year-only "2020"
  spuriously distinct from another "2020-03" for the same period, and inventing
  false precision in point-in-time answers.
- **Relax `RelationshipValidator.isValidDate` to accept partial dates.**
  Rejected: the validator is shared across all relation types; loosening it to
  serve one importer weakens every other write path.
- **Store a sentinel date (e.g. `0000` or epoch) for dateless periods.**
  Rejected in favor of a real NULL, which the `asOf` predicate and the
  ADR-driven "dateless is excluded from point-in-time" rule already model
  cleanly without a magic value.
