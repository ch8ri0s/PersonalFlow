/**
 * Regression tests for BulkImportCSV.getImportHistory.
 *
 * The original implementation called `this.entityService.findEntities`,
 * a method that has never existed on the EntityService facade — every
 * `bulk-import:get-history` call threw INTERNAL_ERROR from the day it
 * shipped (caught 2026-08-08 by the import-wizard e2e's history
 * assertion). These tests pin the call onto the facade's REAL query
 * surface (`searchEntities`) so a future rename fails here instead of
 * only in a live app.
 */
import { describe, it, expect, vi } from 'vitest';
import { BulkImportCSV } from '../../../../src/services/kg/workflows/helpers/BulkImportCSV';

function makeHelper(searchEntities: ReturnType<typeof vi.fn>) {
  const entityService = { searchEntities };
  const bulkImportFn = vi.fn();
  return new BulkImportCSV('BulkImportService', entityService, bulkImportFn);
}

describe('BulkImportCSV.getImportHistory', () => {
  it('queries ImportSession entities via searchEntities and returns them', async () => {
    const sessions = [
      { id: 's1', type: 'ImportSession', properties: { filename: 'a.csv' } },
      { id: 's2', type: 'ImportSession', properties: { filename: 'b.csv' } },
    ];
    const searchEntities = vi
      .fn()
      .mockResolvedValue({ success: true, data: sessions });
    const helper = makeHelper(searchEntities);

    const result = await helper.getImportHistory({ limit: 10 });

    expect(result.success).toBe(true);
    expect(result.data?.sessions).toEqual(sessions);
    expect(result.data?.total).toBe(2);
    expect(searchEntities).toHaveBeenCalledWith(
      { type: 'ImportSession' },
      {
        limit: 10,
        offset: 0,
        order_by: 'created_at',
        order_direction: 'DESC',
      }
    );
  });

  it('filters by status as a session property (a top-level key is ignored by the query builder)', async () => {
    const searchEntities = vi
      .fn()
      .mockResolvedValue({ success: true, data: [] });
    const helper = makeHelper(searchEntities);

    await helper.getImportHistory({ status: 'completed' });

    expect(searchEntities).toHaveBeenCalledWith(
      { type: 'ImportSession', properties: { status: 'completed' } },
      expect.objectContaining({ limit: 50, offset: 0 })
    );
  });

  it('surfaces a failed query as an unsuccessful ServiceResult', async () => {
    const searchEntities = vi
      .fn()
      .mockResolvedValue({ success: false, error: 'db down' });
    const helper = makeHelper(searchEntities);

    const result = await helper.getImportHistory({});

    expect(result.success).toBe(false);
    expect(result.error).toContain('db down');
  });

  it('fails loudly if the query surface is missing (the shipped bug shape)', async () => {
    const helper = new BulkImportCSV(
      'BulkImportService',
      {} as never, // entityService with NO searchEntities — the original drift
      vi.fn()
    );

    const result = await helper.getImportHistory({});

    expect(result.success).toBe(false);
  });
});
