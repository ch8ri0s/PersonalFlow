// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import fc from 'fast-check';
import {
  collectChangedMergeFields,
  mergedFieldChanged,
  pinChangedMergeFields,
  revertMergedSurvivorship,
  revertMergedSurvivorshipFromSnapshots,
  unpinPinsThatDisagreeWithSnapshot,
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

describe('unpinPinsThatDisagreeWithSnapshot', () => {
  it('no-ops when db cannot prepare', () => {
    expect(() =>
      unpinPinsThatDisagreeWithSnapshot({} as never, 'c1', {
        first_name: 'Jon',
      })
    ).not.toThrow();
  });

  it('unpins only fields whose pin hides the snapshot value', () => {
    const pins = [
      {
        entity_id: 'c1',
        field: 'first_name',
        value: JSON.stringify('John'),
        pinned_at: 1,
      },
      {
        entity_id: 'c1',
        field: 'last_name',
        value: JSON.stringify('Smith'),
        pinned_at: 1,
      },
    ];
    const all = vi.fn().mockReturnValue(pins);
    const run = vi.fn();
    const db = {
      prepare: vi.fn((sql: string) =>
        sql.includes('SELECT') ? { all } : { run }
      ),
    };

    unpinPinsThatDisagreeWithSnapshot(db as never, 'c1', {
      first_name: 'Jon',
      last_name: 'Smith',
    });

    expect(run).toHaveBeenCalledWith('c1', 'first_name');
    expect(run).not.toHaveBeenCalledWith('c1', 'last_name');
    expect(run).toHaveBeenCalledTimes(1);
  });
});

describe('revertMergedSurvivorship', () => {
  it('no-ops when db cannot prepare', () => {
    expect(() =>
      revertMergedSurvivorship({
        db: {} as never,
        entityId: 'c1',
        originalProperties: { first_name: 'Jon' },
        duplicateIds: ['d1'],
      })
    ).not.toThrow();
  });

  it('restores reassigned source records even without a snapshot', () => {
    const run = vi.fn().mockReturnValue({ changes: 1 });
    const db = {
      prepare: vi.fn((sql: string) => {
        if (sql.includes('SELECT')) return { all: () => [] };
        return { run };
      }),
    };

    revertMergedSurvivorship({
      db: db as never,
      entityId: 'c1',
      duplicateIds: ['d1'],
    });

    expect(db.prepare).toHaveBeenCalledWith(
      expect.stringContaining("json_extract(provenance, '$.reassigned_from')")
    );
    expect(run).toHaveBeenCalledWith('d1', expect.any(Number), 'c1', 'd1');
  });

  it('reads the target snapshot and unpins fields that hide it', () => {
    const pins = [
      {
        entity_id: 'c1',
        field: 'first_name',
        value: JSON.stringify('John'),
        pinned_at: 1,
      },
    ];
    const run = vi.fn().mockReturnValue({ changes: 1 });
    const db = {
      prepare: vi.fn((sql: string) => {
        if (sql.includes('SELECT')) return { all: () => pins };
        return { run };
      }),
    };

    revertMergedSurvivorshipFromSnapshots({
      db: db as never,
      targetEntityId: 'c1',
      sourceEntityIds: ['d1'],
      snapshots: [
        { entity_id: 'c1', snapshot_data: { first_name: 'Jon' } },
        { entity_id: 'd1', snapshot_data: { first_name: 'John' } },
      ],
    });

    expect(run).toHaveBeenCalledWith('c1', 'first_name');
    expect(run).toHaveBeenCalledWith('d1', expect.any(Number), 'c1', 'd1');
  });
});
