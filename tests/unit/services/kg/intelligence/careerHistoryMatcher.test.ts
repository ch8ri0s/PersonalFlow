/**
 * Story 56.3 — pure career-history helpers: date normalization, ISO interval
 * overlap, and candidate classification (dedupe / conflict / new).
 */
import { describe, it, expect } from 'vitest';
import {
  normalizeExperienceDate,
  toStorableDate,
} from '../../../../../src/services/kg/intelligence/linkedin/experienceDateNormalizer';
import { periodsOverlap } from '../../../../../src/services/kg/intelligence/linkedin/employmentOverlap';
import {
  classifyEmployment,
  type ExistingEmployment,
} from '../../../../../src/services/kg/intelligence/linkedin/careerHistoryMatcher';

describe('normalizeExperienceDate', () => {
  it.each([
    ['Jan 2021', '2021-01'],
    ['January 2021', '2021-01'],
    ['Sept 2019', '2019-09'],
    ['2019', '2019'],
    ['2021-03', '2021-03'],
    ['2021-03-15', '2021-03'],
    ['  Dec 2020  ', '2020-12'],
  ])('normalizes "%s" → "%s"', (input, expected) => {
    expect(normalizeExperienceDate(input)).toBe(expected);
  });

  it.each([
    ['Present'],
    ['current'],
    ['now'],
    [''],
    ['  '],
    ['garbage'],
    [undefined],
  ])('returns null for "%s" (dateless / open-ended / unparseable)', (input) => {
    expect(normalizeExperienceDate(input as string | undefined)).toBeNull();
  });

  it('normalized year-only and month values compare correctly against ISO query dates', () => {
    // "2019" start is before a 2020 query; "2022" end is after it.
    expect('2019' <= '2020-06-01').toBe(true);
    expect('2022' >= '2020-06-01').toBe(true);
    expect('2021-01' <= '2021-06-01').toBe(true);
  });
});

describe('toStorableDate (review follow-up: validator-passing padding)', () => {
  // The relation validator (RelationshipValidator.isValidDate) requires full
  // day precision. Mirror its accept-rule here so this test fails if a padded
  // value would be rejected at the real write path.
  const passesValidator = (d: string): boolean =>
    /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(d).getTime());

  it.each([
    ['2020', 'start', '2020-01-01'],
    ['2020', 'end', '2020-12-31'],
    ['2020-06', 'start', '2020-06-01'],
    ['2020-06', 'end', '2020-06-30'], // June has 30 days
    ['2020-02', 'end', '2020-02-29'], // leap-year February
    ['2021-02', 'end', '2021-02-28'], // non-leap February
    ['2020-01', 'end', '2020-01-31'],
    ['2020-06-15', 'start', '2020-06-15'], // already day-precision → as-is
  ])('pads %s (%s) → %s', (input, boundary, expected) => {
    const out = toStorableDate(input, boundary as 'start' | 'end');
    expect(out).toBe(expected);
    expect(passesValidator(out as string)).toBe(true);
  });

  it('preserves null (dateless) as null on both boundaries (review D2 / AC7)', () => {
    expect(toStorableDate(null, 'start')).toBeNull();
    expect(toStorableDate(null, 'end')).toBeNull();
  });

  it('a padded start never falls after its padded end for a single-year job', () => {
    // "2019".."2019" → 2019-01-01 .. 2019-12-31, so end >= start (the
    // validator also rejects end < start).
    const start = toStorableDate('2019', 'start')!;
    const end = toStorableDate('2019', 'end')!;
    expect(new Date(end).getTime()).toBeGreaterThanOrEqual(
      new Date(start).getTime()
    );
  });
});

describe('periodsOverlap', () => {
  it('overlapping closed periods', () => {
    expect(
      periodsOverlap(
        { start: '2020-01', end: '2022-06' },
        { start: '2021-01', end: '2023-01' }
      )
    ).toBe(true);
  });

  it('non-overlapping closed periods', () => {
    expect(
      periodsOverlap(
        { start: '2018-01', end: '2019-12' },
        { start: '2020-01', end: '2021-01' }
      )
    ).toBe(false);
  });

  it('null end = open/current overlaps any later start', () => {
    expect(
      periodsOverlap(
        { start: '2020-01', end: null },
        { start: '2023-01', end: '2024-01' }
      )
    ).toBe(true);
  });

  it('null start = unbounded past overlaps any earlier end', () => {
    expect(
      periodsOverlap(
        { start: null, end: '2020-01' },
        { start: '2015-01', end: '2016-01' }
      )
    ).toBe(true);
  });

  it('adjacent-year boundaries do not falsely overlap', () => {
    expect(
      periodsOverlap(
        { start: '2019', end: '2019' },
        { start: '2020', end: '2021' }
      )
    ).toBe(false);
  });
});

describe('classifyEmployment', () => {
  const acme: ExistingEmployment = {
    relationId: 'r-acme',
    companyId: 'acme',
    period: { start: '2020-01', end: '2022-06' },
  };

  it('same company + overlapping period → identical (dedupe/skip → idempotency)', () => {
    const res = classifyEmployment(
      { companyId: 'acme', period: { start: '2020-01', end: '2022-06' } },
      [acme]
    );
    expect(res.kind).toBe('identical');
  });

  it('different company + overlapping window → conflict (Review Inbox)', () => {
    const res = classifyEmployment(
      { companyId: 'globex', period: { start: '2021-01', end: '2021-12' } },
      [acme]
    );
    expect(res).toEqual({ kind: 'conflict', conflictsWith: acme });
  });

  it('no overlap with any existing → new (create)', () => {
    const res = classifyEmployment(
      { companyId: 'initech', period: { start: '2023-01', end: null } },
      [acme]
    );
    expect(res.kind).toBe('new');
  });

  it('different company but non-overlapping → new, not conflict', () => {
    const res = classifyEmployment(
      { companyId: 'globex', period: { start: '2010-01', end: '2011-01' } },
      [acme]
    );
    expect(res.kind).toBe('new');
  });

  it('review P8: a year-only period contained in an existing same-company period dedupes', () => {
    // Existing Acme 2019–2021; candidate "Acme 2019–2019" (year-only) lies
    // inside it — half-open overlap alone would miss this and create a duplicate.
    const res = classifyEmployment(
      { companyId: 'acme', period: { start: '2019', end: '2019' } },
      [
        {
          relationId: 'r',
          companyId: 'acme',
          period: { start: '2019', end: '2021' },
        },
      ]
    );
    expect(res.kind).toBe('identical');
  });

  it('review P8: abutting consecutive same-company stints stay separate (new)', () => {
    // Acme 2018–2020 then Acme 2020–2022 = two stints, not a duplicate.
    const res = classifyEmployment(
      { companyId: 'acme', period: { start: '2020', end: '2022' } },
      [
        {
          relationId: 'r',
          companyId: 'acme',
          period: { start: '2018', end: '2020' },
        },
      ]
    );
    expect(res.kind).toBe('new');
  });

  it('dateless candidate (null start & end) overlaps everything → dedupe against same company', () => {
    // A dateless candidate for the same company is treated as identical (skip),
    // avoiding a duplicate company relation.
    const res = classifyEmployment(
      { companyId: 'acme', period: { start: null, end: null } },
      [acme]
    );
    expect(res.kind).toBe('identical');
  });
});
