// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { deleteMergedDuplicates } from '../../../../../../src/services/kg/workflows/merge/deleteMergedDuplicates';
import { DatabaseError } from '../../../../../../src/utils/errors';
import type { Entity } from '../../../../../../src/services/kg/EntityService.types';

const dup = (id: string) => ({ id, type: 'Contact', properties: {} }) as Entity;

describe('deleteMergedDuplicates', () => {
  it('re-homes each duplicate source records, then soft-deletes it', async () => {
    const callOrder: string[] = [];
    const run = vi.fn((...args: unknown[]) => {
      callOrder.push(`reassign:${String(args[3])}`);
      return { changes: 1 };
    });
    const deleteEntity = vi.fn(async (id: string) => {
      callOrder.push(`delete:${id}`);
      return { success: true, data: { deleted: true, entityId: id } };
    });

    const result = await deleteMergedDuplicates({
      db: { prepare: vi.fn(() => ({ run })) } as never,
      entityService: { deleteEntity },
      duplicates: [dup('d1'), dup('d2')],
      primaryId: 'p1',
    });

    expect(result).toEqual({ deleted: ['d1', 'd2'], warnings: [] });
    expect(callOrder).toEqual([
      'reassign:d1',
      'delete:d1',
      'reassign:d2',
      'delete:d2',
    ]);
  });

  it('throws (so the merge rolls back) when a delete fails, stopping before later duplicates', async () => {
    const deleteEntity = vi
      .fn()
      .mockResolvedValueOnce({ success: false, error: 'locked' });

    await expect(
      deleteMergedDuplicates({
        db: {} as never,
        entityService: { deleteEntity },
        duplicates: [dup('d1'), dup('d2')],
        primaryId: 'p1',
      })
    ).rejects.toBeInstanceOf(DatabaseError);
    expect(deleteEntity).toHaveBeenCalledTimes(1);
  });
});
