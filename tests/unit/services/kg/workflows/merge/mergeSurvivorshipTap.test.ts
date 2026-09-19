// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import {
  collectChangedMergeFields,
  mergedFieldChanged,
  pinChangedMergeFields,
} from '../../../../../../src/services/kg/workflows/merge/mergeSurvivorshipTap';

describe('mergedFieldChanged', () => {
  it('treats identical scalars as unchanged', () => {
    expect(mergedFieldChanged('Jon', 'Jon')).toBe(false);
    expect(mergedFieldChanged(null, null)).toBe(false);
  });

  it('treats a filled-from-duplicate value as changed', () => {
    expect(mergedFieldChanged(undefined, 'John')).toBe(true);
    expect(mergedFieldChanged('Jon', 'John')).toBe(true);
    expect(mergedFieldChanged('acme', null)).toBe(true);
  });

  it('property: Object.is-equal values never count as changed', () => {
    fc.assert(
      fc.property(fc.anything(), (value) => {
        expect(mergedFieldChanged(value, value)).toBe(false);
      })
    );
  });
});

describe('collectChangedMergeFields', () => {
  it('keeps only fields whose merged value differs from the survivor', () => {
    expect(
      collectChangedMergeFields(
        { first_name: 'Jon', last_name: 'Smith', company: 'Acme' },
        { first_name: 'John', last_name: 'Smith', company: 'Acme', title: 'CTO' }
      )
    ).toEqual({ first_name: 'John', title: 'CTO' });
  });

  it('preserves an explicit null company_id clear', () => {
    expect(
      collectChangedMergeFields({ company_id: 'co-1' }, { company_id: null })
    ).toEqual({ company_id: null });
  });

  it('skips undefined merged values so pin() does not unpin', () => {
    expect(
      collectChangedMergeFields({ first_name: 'Jon' }, { first_name: undefined })
    ).toEqual({});
  });
});

describe('pinChangedMergeFields', () => {
  it('no-ops when db cannot prepare (unit-test mocks)', () => {
    expect(() =>
      pinChangedMergeFields(
        {} as never,
        'c1',
        { first_name: 'Jon' },
        { first_name: 'John' }
      )
    ).not.toThrow();
  });

  it('pins each changed field on a real prepare() handle', () => {
    const run = vi.fn();
    const db = {
      prepare: vi.fn(() => ({ run })),
    };

    pinChangedMergeFields(
      db as never,
      'c1',
      { first_name: 'Jon', last_name: 'Smith' },
      { first_name: 'John', last_name: 'Smith' }
    );

    expect(db.prepare).toHaveBeenCalled();
    expect(run).toHaveBeenCalledWith(
      'c1',
      'first_name',
      JSON.stringify('John'),
      expect.any(Number)
    );
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('property: every collected change is pinned exactly once', () => {
    fc.assert(
      fc.property(
        fc.dictionary(fc.stringMatching(/^[a-z_]{1,12}$/), fc.jsonValue(), {
          minKeys: 1,
          maxKeys: 4,
        }),
        fc.dictionary(fc.stringMatching(/^[a-z_]{1,12}$/), fc.jsonValue(), {
          minKeys: 1,
          maxKeys: 4,
        }),
        (original, merged) => {
          const run = vi.fn();
          const db = { prepare: vi.fn(() => ({ run })) };
          const changed = collectChangedMergeFields(original, merged);

          pinChangedMergeFields(db as never, 'c1', original, merged);

          expect(run).toHaveBeenCalledTimes(Object.keys(changed).length);
          for (const [field, value] of Object.entries(changed)) {
            expect(run).toHaveBeenCalledWith(
              'c1',
              field,
              JSON.stringify(value),
              expect.any(Number)
            );
          }
        }
      )
    );
  });
});
