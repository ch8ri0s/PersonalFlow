// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import {
  employerAsOfSchema,
  contactsAtCompanySchema,
} from '../../../src/electron/validation/relationSchemas';

/**
 * Story 56.2 review fix: the point-in-time employment query date must be a full
 * `YYYY-MM-DD` (optionally with a time suffix). A bare year/month would skip
 * `RelationshipQueryService.endOfDay` end-of-day padding and silently produce
 * wrong/empty asOf results, so it is rejected at the IPC boundary instead.
 */
const VALID_UUID = '11111111-1111-4111-8111-111111111111';

describe('relationSchemas: employment query date validation', () => {
  it('rejects a bare year "2024" (sub-day precision)', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2024',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a bare year-month "2024-06"', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2024-06',
    });
    expect(result.success).toBe(false);
  });

  it('accepts a full YYYY-MM-DD date', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2024-06-01',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a full ISO datetime', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2024-06-01T09:12:34.567Z',
    });
    expect(result.success).toBe(true);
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

  it('accepts a full ISO datetime with a UTC offset suffix', () => {
    const result = employerAsOfSchema.safeParse({
      contact_id: VALID_UUID,
      date: '2024-06-15T09:12:34+02:00',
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
