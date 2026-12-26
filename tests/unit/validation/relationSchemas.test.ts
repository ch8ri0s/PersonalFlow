// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  employerAsOfSchema,
  contactsAtCompanySchema,
  relationCreateSchema,
  relationTypeSchema,
} from '../../../src/electron/validation/relationSchemas';
import {
  PERSON_RELATION_TYPES,
  isPersonRelationType,
} from '../../../src/shared/relations/personRelationTypes';

/**
 * Story 56.2 review fix: the point-in-time employment query date must be a full
 * `YYYY-MM-DD` (optionally with a time suffix). A bare year/month would skip
 * `RelationshipQueryService.endOfDay` end-of-day padding and silently produce
 * wrong/empty asOf results, so it is rejected at the IPC boundary instead.
 */
const VALID_UUID = '11111111-1111-4111-8111-111111111111';

describe('relationSchemas: employment query date validation', () => {
  it.each([
    ['a full YYYY-MM-DD date', '2024-06-01'],
    ['a full ISO datetime', '2024-06-01T09:12:34.567Z'],
    [
      'a full ISO datetime with a UTC offset suffix',
      '2024-06-15T09:12:34+02:00',
    ],
  ])('accepts %s', (_label, date) => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date,
    });
    expect(result.success).toBe(true);
  });

  it.each([
    ['a bare year (sub-day precision)', '2024'],
    ['a bare year-month', '2024-06'],
  ])('rejects %s', (_label, date) => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date,
    });
    expect(result.success).toBe(false);
  });

  it('rejects a bare-year period_end on contactsAtCompany', () => {
    const result = contactsAtCompanySchema.safeParse({
      company_id: VALID_UUID,
      date: '2024-01-01',
      period_end: '2024',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a full-date period_end on contactsAtCompany', () => {
    const result = contactsAtCompanySchema.safeParse({
      company_id: VALID_UUID,
      date: '2024-01-01',
      period_end: '2024-12-31',
    });
    expect(result.success).toBe(true);
  });
});

describe('relationSchemas: calendar validity (Epic 56 hardening)', () => {
  it.each(['9999-99-99', '2024-13-40', '2024-02-30'])(
    'rejects calendar-invalid date "%s"',
    (date) => {
      const result = employerAsOfSchema.safeParse({
        contact_id: VALID_UUID,
        date,
      });
      expect(result.success).toBe(false);
    }
  );

  it('accepts a valid leap-day date "2024-02-29"', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2024-02-29',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a non-leap-year Feb 29 "2023-02-29"', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2023-02-29',
    });
    expect(result.success).toBe(false);
  });
});

describe('relationSchemas: malformed time suffix (Epic 56 hardening)', () => {
  it('rejects a "T+++" time suffix', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2024-05-01T+++',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a "T-----" time suffix', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2024-05-01T-----',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a full ISO datetime with a Z suffix', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2024-06-01T09:12:34.567Z',
    });
    expect(result.success).toBe(true);
  });
});

describe('relationSchemas: inverted range on contactsAtCompany (Epic 56 hardening)', () => {
  it('rejects a period_end earlier than date', () => {
    const result = contactsAtCompanySchema.safeParse({
      company_id: VALID_UUID,
      date: '2024-06-01',
      period_end: '2024-01-01',
    });
    expect(result.success).toBe(false);
  });

  it('accepts period_end equal to date', () => {
    const result = contactsAtCompanySchema.safeParse({
      company_id: VALID_UUID,
      date: '2024-06-01',
      period_end: '2024-06-01',
    });
    expect(result.success).toBe(true);
  });

  it('accepts contactsAtCompany without period_end', () => {
    const result = contactsAtCompanySchema.safeParse({
      company_id: VALID_UUID,
      date: '2024-06-01',
    });
    expect(result.success).toBe(true);
  });
});

/**
 * Story 95.1 drift guard: the IPC enum takes its person-to-person types from
 * the shared module, and no other person-like type survives beside them.
 */
describe('relationTypeSchema: person-to-person vocabulary (Story 95.1)', () => {
  const PERSON_LIKE =
    /^(knows|colleague|classmate|neighbo|family|reports|reported|manage|mentor|referr|introduc)/;

  it.each(PERSON_RELATION_TYPES)('accepts the person type %s', (type) => {
    expect(relationTypeSchema.safeParse(type).success).toBe(true);
  });

  it('rejects the legacy `colleagues` type', () => {
    expect(relationTypeSchema.safeParse('colleagues').success).toBe(false);
  });

  it('lists no person-like type outside the shared module', () => {
    const outside = relationTypeSchema.options.filter(
      (type) => !isPersonRelationType(type)
    );
    expect(outside.filter((type) => PERSON_LIKE.test(type))).toEqual([]);
  });

  it('accepts a person type in kg:relation:create', () => {
    const result = relationCreateSchema.safeParse({
      from_entity_id: VALID_UUID,
      to_entity_id: '22222222-2222-4222-8222-222222222222',
      relation_type: 'mentored_by',
    });
    expect(result.success).toBe(true);
  });
});
