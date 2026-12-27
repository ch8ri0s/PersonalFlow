// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { holdsEndedPersonFact } from '../../../../../../src/services/kg/workflows/merge/mergeEndedPersonFact';

function reader(rowsFor: (opts: Record<string, unknown>) => unknown[]) {
  return {
    queryRelations: vi.fn(async (opts: Record<string, unknown>) => ({
      success: true as const,
      data: rowsFor(opts) as never[],
    })),
  };
}

describe('holdsEndedPersonFact', () => {
  it('is false for a non-person type without querying', async () => {
    const r = reader(() => []);
    expect(await holdsEndedPersonFact(r, 'a', 'b', 'works_at')).toBe(false);
    expect(r.queryRelations).not.toHaveBeenCalled();
  });

  it('finds the same-direction ended row, including ended rows', async () => {
    const r = reader((o) => (o.from_entity_id === 'a' ? [{ id: 'r1' }] : []));
    expect(await holdsEndedPersonFact(r, 'a', 'b', 'knows')).toBe(true);
    expect(r.queryRelations).toHaveBeenCalledWith({
      from_entity_id: 'a',
      to_entity_id: 'b',
      relation_type: 'knows',
      includeEnded: true,
    });
  });

  it('finds the inverse ended row (reports_to held as manages)', async () => {
    const r = reader((o) =>
      o.from_entity_id === 'b' && o.relation_type === 'manages'
        ? [{ id: 'r2' }]
        : []
    );
    expect(await holdsEndedPersonFact(r, 'a', 'b', 'reports_to')).toBe(true);
  });

  it('checks only the same direction for a directed non-inverse type', async () => {
    const r = reader(() => []);
    expect(await holdsEndedPersonFact(r, 'a', 'b', 'mentored_by')).toBe(false);
    expect(r.queryRelations).toHaveBeenCalledTimes(1);
  });

  it('throws when the read fails, so the merge does not guess', async () => {
    const r = {
      queryRelations: vi.fn(async () => ({
        success: false as const,
        error: 'db closed',
      })),
    };
    await expect(holdsEndedPersonFact(r, 'a', 'b', 'knows')).rejects.toThrow(
      'Failed to check ended knows on merge target: db closed'
    );
  });
});
