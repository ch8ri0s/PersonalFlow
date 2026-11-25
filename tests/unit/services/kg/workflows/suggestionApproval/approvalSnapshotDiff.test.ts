// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect } from 'vitest';
import { diffSnapshots } from '../../../../../../src/services/kg/workflows/suggestionApproval/approvalSnapshotDiff';
import type { RowSnapshot } from '../../../../../../src/repositories/aiSuggestion/SuggestionApprovalSnapshotRepository';

const contact: RowSnapshot = {
  table: 'entities',
  id: 'c1',
  row: { id: 'c1', name: 'Ada', updated_at: 't0' },
};
const worksAt: RowSnapshot = {
  table: 'relations',
  id: 'r1',
  row: { id: 'r1', is_current: 1 },
};

describe('diffSnapshots', () => {
  it('reports nothing when nothing changed', () => {
    expect(diffSnapshots([contact, worksAt], [contact, worksAt])).toEqual([]);
  });

  it('ignores a row present only after (creations come from the watermark)', () => {
    const linked: RowSnapshot = {
      table: 'entities',
      id: 'co1',
      row: { id: 'co1' },
    };
    expect(diffSnapshots([contact], [contact, linked])).toEqual([]);
  });

  it('reports a changed row with its table and old values, including a column only one side has', () => {
    const renamed: RowSnapshot = {
      ...contact,
      row: { ...contact.row, name: 'Ada L.', updated_at: 't1' },
    };
    const closed: RowSnapshot = {
      ...worksAt,
      row: { id: 'r1', is_current: 1, valid_to: 't1' },
    };
    expect(diffSnapshots([contact, worksAt], [renamed, closed])).toEqual([
      {
        entity_id: 'c1',
        change: 'updated',
        table: 'entities',
        before: contact.row,
      },
      {
        entity_id: 'r1',
        change: 'updated',
        table: 'relations',
        before: worksAt.row,
      },
    ]);
  });

  it('reports a vanished row as deleted, keeping its old values', () => {
    expect(diffSnapshots([contact, worksAt], [contact])).toEqual([
      {
        entity_id: 'r1',
        change: 'deleted',
        table: 'relations',
        before: worksAt.row,
      },
    ]);
  });

  it('keys rows by table and id, so equal ids in two tables stay distinct', () => {
    const sameIdRelation: RowSnapshot = {
      table: 'relations',
      id: 'c1',
      row: { id: 'c1' },
    };
    expect(diffSnapshots([contact, sameIdRelation], [contact])).toEqual([
      {
        entity_id: 'c1',
        change: 'deleted',
        table: 'relations',
        before: { id: 'c1' },
      },
    ]);
  });
});
