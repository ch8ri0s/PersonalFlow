// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1316: the golden-record provenance written by a merge accepts a merge
 * of any size (spec 004 FR-016). The builder's default cluster cap (10)
 * used to throw inside the merge transaction and roll back every merge of
 * more than 10 contacts.
 */
import { describe, it, expect, vi } from 'vitest';
import { writeProvenanceFromMerge } from '../../../../../../src/services/kg/workflows/merge/mergeProvenanceHelpers';
import type { FieldProvenanceRepository } from '../../../../../../src/repositories/FieldProvenanceRepository';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

const contacts = (count: number): Entity[] =>
  Array.from(
    { length: count },
    (_, i) =>
      ({
        id: `c${i}`,
        type: 'Contact',
        name: `C ${i}`,
        source: 'manual',
        properties: { first_name: 'Hana', email: `h${i}@pohl.io` },
        updated_at: `2026-12-${String(10 + i).padStart(2, '0')}T00:00:00.000Z`,
      }) as unknown as Entity
  );

describe('writeProvenanceFromMerge without survivorship records (DW-1316)', () => {
  it.each([2, 10, 11, 25])(
    'writes provenance for a merge of %i contacts',
    (count) => {
      const replaceForEntity = vi.fn();
      const repo = { replaceForEntity } as unknown as FieldProvenanceRepository;

      expect(() =>
        writeProvenanceFromMerge(repo, 'c0', contacts(count))
      ).not.toThrow();

      expect(replaceForEntity).toHaveBeenCalledTimes(1);
      const [entityId, rows] = replaceForEntity.mock.calls[0];
      expect(entityId).toBe('c0');
      expect(rows.map((r: { field: string }) => r.field).sort()).toEqual([
        'email',
        'first_name',
      ]);
    }
  );
});
