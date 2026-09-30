// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import {
  collectChangedMergeFields,
  mergedFieldChanged,
  pinChangedMergeFields,
  pinReassignedSourceConflicts,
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

describe('pinReassignedSourceConflicts', () => {
  it('no-ops when db cannot prepare (unit-test mocks)', () => {
    expect(() =>
      pinReassignedSourceConflicts({} as never, 'c1', { company: 'Acme' })
    ).not.toThrow();
  });

  it('pins a kept survivor field that the reassigned loser payload would hide', () => {
    const records = [
      {
        id: 'sr-survivor',
        entity_id: 'c1',
        connector: 'apple',
        remote_id: 'apple-survivor',
        payload: JSON.stringify({
          first_name: 'Jon',
          last_name: 'Smith',
          company: 'Acme',
        }),
        provenance: JSON.stringify({ source: 'apple' }),
        observed_at: 1000,
        created_at: 1000,
        updated_at: 1000,
      },
      {
        id: 'sr-loser',
        entity_id: 'c1',
        connector: 'apple',
        remote_id: 'apple-loser',
        payload: JSON.stringify({
          first_name: 'John',
          last_name: 'Smith',
          company: 'Globex',
        }),
        provenance: JSON.stringify({ source: 'apple' }),
        observed_at: 2000,
        created_at: 2000,
        updated_at: 2000,
      },
    ];
    const existingPins: Array<{ field: string; value: string }> = [];
    const run = vi.fn();
    const db = {
      prepare: vi.fn((sql: string) => {
        if (String(sql).includes('FROM contact_source_records')) {
          return { all: () => records, get: () => undefined, run };
        }
        if (String(sql).includes('FROM contact_field_pins')) {
          return { all: () => existingPins, get: () => undefined, run };
        }
        return { all: () => [], get: () => undefined, run };
      }),
    };

    pinReassignedSourceConflicts(db as never, 'c1', {
      first_name: 'Jon',
      last_name: 'Smith',
      company: 'Acme',
    });

    // Recency would pick the loser's John/Globex. Pin the merge-kept values.
    expect(run).toHaveBeenCalledWith(
      'c1',
      'first_name',
      JSON.stringify('Jon'),
      expect.any(Number)
    );
    expect(run).toHaveBeenCalledWith(
      'c1',
      'company',
      JSON.stringify('Acme'),
      expect.any(Number)
    );
    expect(run).not.toHaveBeenCalledWith(
      'c1',
      'last_name',
      expect.anything(),
      expect.anything()
    );
  });

  it('does not pin when the golden view already matches the merge result', () => {
    const records = [
      {
        id: 'sr-1',
        entity_id: 'c1',
        connector: 'apple',
        remote_id: 'apple-1',
        payload: JSON.stringify({ company: 'Acme' }),
        provenance: JSON.stringify({ source: 'apple' }),
        observed_at: 1000,
        created_at: 1000,
        updated_at: 1000,
      },
    ];
    const run = vi.fn();
    const db = {
      prepare: vi.fn((sql: string) => {
        if (String(sql).includes('FROM contact_source_records')) {
          return { all: () => records, get: () => undefined, run };
        }
        return { all: () => [], get: () => undefined, run };
      }),
    };

    pinReassignedSourceConflicts(db as never, 'c1', { company: 'Acme' });

    expect(run).not.toHaveBeenCalled();
  });
});
