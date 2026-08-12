/**
 * Story 56.2 — PR-gating tripwire for `EMPLOYMENT_ASOF_PREDICATE`.
 *
 * The real behavior proof lives in `tests/integration/kg/employmentAsOf.test.ts`
 * (real SQLite via the migration chain) — but integration tests do NOT gate PR
 * CI (tests/CLAUDE.md). This UNIT test pins the predicate's load-bearing
 * structure so a regression to its semantics fails the PR gate itself.
 *
 * Fragments are pinned by regex (not an exact snapshot) so formatting changes
 * stay free while semantic edits — dropping the valid_to COALESCE (review D1),
 * re-admitting dateless rows, or re-introducing the unconditional
 * `is_current = 1` guard that caused the data-loss-from-query bug — all trip.
 */
import { describe, it, expect } from 'vitest';
import { EMPLOYMENT_ASOF_PREDICATE } from '../../../../../src/services/kg/relationship/RelationshipQueryService';

describe('EMPLOYMENT_ASOF_PREDICATE (Story 56.2 structural tripwire)', () => {
  it('scopes to live works_at rows', () => {
    expect(EMPLOYMENT_ASOF_PREDICATE).toMatch(
      /r\.relation_type\s*=\s*'works_at'/
    );
    expect(EMPLOYMENT_ASOF_PREDICATE).toMatch(/r\.deleted_at\s+IS\s+NULL/);
  });

  it('D1: the effective end coalesces the JSON end date with the valid_to column (lifecycle-ended stints keep their real tenure end)', () => {
    // A role ended via endRelation has NO properties.end_date — its genuine end
    // lives only in the valid_to COLUMN. Both the NULL (open-ended) branch and
    // the >= comparison must read the COALESCEd value.
    const coalesce = /COALESCE\(\s*r\.works_at_end_date\s*,\s*r\.valid_to\s*\)/;
    expect(EMPLOYMENT_ASOF_PREDICATE).toMatch(coalesce);
    expect(EMPLOYMENT_ASOF_PREDICATE).toMatch(
      /COALESCE\(\s*r\.works_at_end_date\s*,\s*r\.valid_to\s*\)\s+IS\s+NULL/
    );
    expect(EMPLOYMENT_ASOF_PREDICATE).toMatch(
      /COALESCE\(\s*r\.works_at_end_date\s*,\s*r\.valid_to\s*\)\s*>=\s*\?/
    );
  });

  it('excludes dateless rows: the start bound compares works_at_start_date (SQL NULL never satisfies <=) with no NULL re-admission', () => {
    expect(EMPLOYMENT_ASOF_PREDICATE).toMatch(
      /r\.works_at_start_date\s*<=\s*\?/
    );
    // A `works_at_start_date IS NULL` escape hatch anywhere would re-admit
    // dateless rows into point-in-time answers (ADR-015 forbids that).
    expect(EMPLOYMENT_ASOF_PREDICATE).not.toMatch(
      /works_at_start_date\s+IS\s+NULL/
    );
  });

  it('D1: has NO unconditional is_current guard (the data-loss-from-query bug)', () => {
    // `is_current = 1` dropped every lifecycle-ended stint from EVERY asOf
    // answer, even for dates inside its real tenure.
    expect(EMPLOYMENT_ASOF_PREDICATE).not.toMatch(/\bis_current\b/);
  });

  it('D4: keeps the coarse-granularity end branch (year/month-only ends stay active through their own period)', () => {
    // `length(works_at_end_date) <= 7` + prefix comparison is what keeps a job
    // ending "2022" active through all of 2022; the != '' guard keeps a
    // malformed empty end from reading as active-forever.
    expect(EMPLOYMENT_ASOF_PREDICATE).toMatch(
      /length\(\s*r\.works_at_end_date\s*\)\s*<=\s*7/
    );
    expect(EMPLOYMENT_ASOF_PREDICATE).toMatch(/r\.works_at_end_date\s*!=\s*''/);
    expect(EMPLOYMENT_ASOF_PREDICATE).toMatch(
      /r\.works_at_end_date\s*>=\s*substr\(/
    );
  });
});
