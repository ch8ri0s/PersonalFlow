import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  buildFieldUpdateData,
  overlayFieldSelections,
} from '../../../../../../src/services/kg/workflows/merge/mergeFieldSelectionProperties';
import type { MergeFieldSelections } from '../../../../../../src/types/merge';

const emptySelections = (): MergeFieldSelections => ({
  first_name: null,
  last_name: null,
  company_id: null,
  selected_email_ids: [],
  selected_phone_ids: [],
  selected_meeting_ids: [],
});

describe('buildFieldUpdateData', () => {
  it('includes truthy names and an explicit company_id', () => {
    const data = buildFieldUpdateData({
      ...emptySelections(),
      first_name: 'Ada',
      last_name: 'Lovelace',
      company_id: 'co-1',
    });

    expect(data).toEqual({
      first_name: 'Ada',
      last_name: 'Lovelace',
      company_id: 'co-1',
    });
  });

  it('preserves a null company_id so the user can clear employment', () => {
    const data = buildFieldUpdateData({
      ...emptySelections(),
      first_name: 'Ada',
      company_id: null,
    });

    expect(data).toEqual({ first_name: 'Ada', company_id: null });
    expect(data).not.toHaveProperty('last_name');
  });

  it('omits empty names', () => {
    const data = buildFieldUpdateData(emptySelections());
    expect(data).toEqual({ company_id: null });
  });
});

describe('overlayFieldSelections', () => {
  it('lets explicit picks override filled duplicate scalars', () => {
    const merged = overlayFieldSelections(
      {
        first_name: 'Ada',
        last_name: 'King',
        job_title: 'Analyst',
        company_id: 'co-acme',
      },
      { first_name: 'Ann', last_name: 'Lovelace', company_id: null }
    );

    expect(merged.first_name).toBe('Ann');
    expect(merged.last_name).toBe('Lovelace');
    expect(merged.company_id).toBeNull();
    expect(merged.job_title).toBe('Analyst');
  });

  it('keeps filled fields that the N-way UI cannot select', () => {
    const merged = overlayFieldSelections(
      {
        first_name: 'Ada',
        linkedin_url: 'https://linkedin.com/in/ada',
        headline: 'Analytical Engine',
      },
      { first_name: 'Ada' }
    );

    expect(merged.linkedin_url).toBe('https://linkedin.com/in/ada');
    expect(merged.headline).toBe('Analytical Engine');
  });

  it('property: every selection key wins over the filled bag', () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.string({ minLength: 1, maxLength: 12 }), fc.string()),
        fc.dictionary(fc.string({ minLength: 1, maxLength: 12 }), fc.string()),
        (filled, selections) => {
          const merged = overlayFieldSelections(filled, selections);
          for (const [key, value] of Object.entries(selections)) {
            expect(merged[key]).toBe(value);
          }
        }
      )
    );
  });
});
