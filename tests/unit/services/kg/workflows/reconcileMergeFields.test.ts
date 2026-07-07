// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { reconcileMergeFields } from '../../../../../src/services/kg/workflows/contactWorkflow/creation/reconcileMergeFields';

describe('reconcileMergeFields (Story 50.6)', () => {
  it('fills a field the stored contact lacks (empty → populated)', () => {
    const { fills, conflicts } = reconcileMergeFields(
      { company: '' },
      { company: 'Acme' }
    );
    expect(fills).toEqual({ company: 'Acme' });
    expect(conflicts).toEqual([]);
  });

  it('fills when the stored key is absent', () => {
    const { fills, conflicts } = reconcileMergeFields({}, { company: 'Acme' });
    expect(fills).toEqual({ company: 'Acme' });
    expect(conflicts).toEqual([]);
  });

  it('flags a genuine conflict (both populated, differ)', () => {
    const { fills, conflicts } = reconcileMergeFields(
      { company: 'OldCo' },
      { company: 'NewCo' }
    );
    expect(fills).toEqual({});
    expect(conflicts).toEqual([
      { field: 'company', prior: 'OldCo', next: 'NewCo' },
    ]);
  });

  it('treats trim + case-only differences as equal (no fill, no conflict)', () => {
    const { fills, conflicts } = reconcileMergeFields(
      { company: 'Acme' },
      { company: '  acme  ' }
    );
    expect(fills).toEqual({});
    expect(conflicts).toEqual([]);
  });

  it('never treats an empty incoming value as a change (never-delete)', () => {
    for (const empty of [undefined, null, '', '   ']) {
      const { fills, conflicts } = reconcileMergeFields(
        { company: 'Acme' },
        { company: empty as unknown }
      );
      expect(fills).toEqual({});
      expect(conflicts).toEqual([]);
    }
  });

  it('skips array and object values entirely', () => {
    const { fills, conflicts } = reconcileMergeFields(
      { emails: ['old@x.com'], meta: { a: 1 } },
      { emails: ['new@x.com'], meta: { a: 2 }, company: 'Acme' }
    );
    expect(fills).toEqual({ company: 'Acme' });
    expect(conflicts).toEqual([]);
  });

  it('never conflicts on FILL_ONLY metadata keys (keeps stored silently)', () => {
    const { fills, conflicts } = reconcileMergeFields(
      { profile_photo_url: 'https://old.cdn/a.png', source: 'apple' },
      { profile_photo_url: 'https://new.cdn/b.png', source: 'linkedin' }
    );
    expect(fills).toEqual({});
    expect(conflicts).toEqual([]);
  });

  it('fills a FILL_ONLY key when stored is empty', () => {
    const { fills } = reconcileMergeFields(
      { source: '' },
      { source: 'linkedin' }
    );
    expect(fills).toEqual({ source: 'linkedin' });
  });

  it('handles number and boolean scalars', () => {
    const fill = reconcileMergeFields({}, { rank: 3, active: true });
    expect(fill.fills).toEqual({ rank: 3, active: true });
    // 1 vs '1' compare equal (String coercion) — no conflict.
    const equal = reconcileMergeFields({ rank: 1 }, { rank: '1' });
    expect(equal.conflicts).toEqual([]);
  });

  it('skips when the stored value is a non-scalar shape', () => {
    const { fills, conflicts } = reconcileMergeFields(
      { company: { name: 'Acme' } },
      { company: 'NewCo' }
    );
    expect(fills).toEqual({});
    expect(conflicts).toEqual([]);
  });

  it('trims a string fill before applying', () => {
    const { fills } = reconcileMergeFields({}, { company: '  Acme  ' });
    expect(fills).toEqual({ company: 'Acme' });
  });
});
