// SPDX-License-Identifier: EUPL-1.2
/**
 * Import history's Completed / Failed tabs (`bulk-import:get-history`
 * status filter) against real SQLite.
 *
 * The status used to be dropped twice: the IPC schema stripped it, and
 * BulkImportCSV put it at the top level of the query filter, which
 * EntityQueryBuilder ignores. Every tab showed every session.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
vi.unmock('better-sqlite3');
vi.unmock('better-sqlite3-multiple-ciphers');
import { BulkImportCSV } from '../../src/services/kg/workflows/helpers/BulkImportCSV';
import { bulkImportGetHistorySchema } from '../../src/electron/validation/featureSchemas';
import {
  createTestDatabase,
  teardownTestDatabase,
  type TestDatabase,
} from '../helpers/test-database';
import { createEntityServiceFacade } from '../helpers/facade-factory';

describe('bulk-import:get-history status filter (real SQLite)', () => {
  let db: TestDatabase;
  let helper: BulkImportCSV;

  beforeEach(async () => {
    db = await createTestDatabase({ mode: 'memory' });
    const entityService = createEntityServiceFacade(db.instance);
    await entityService.initialize();
    helper = new BulkImportCSV('BulkImportService', entityService, vi.fn());
  });

  afterEach(async () => {
    await teardownTestDatabase(db);
  });

  async function session(filename: string, status: string): Promise<string> {
    const created = await helper.createImportSession({
      filename,
      file_size: 10,
      total_rows: 1,
    });
    expect(created.success).toBe(true);
    const updated = await helper.updateSessionProgress(created.data!.id, {
      status,
    });
    expect(updated.success).toBe(true);
    return created.data!.id;
  }

  it('returns only the sessions in the requested state', async () => {
    const done = await session('done.csv', 'completed');
    const broken = await session('broken.csv', 'failed');

    // The payload as it leaves the schema (status survives parsing).
    const params = bulkImportGetHistorySchema.parse({
      status: 'completed',
      limit: 50,
    });
    const completed = await helper.getImportHistory(params);
    expect(completed.data?.sessions.map((s) => s.id)).toEqual([done]);

    const failed = await helper.getImportHistory({ status: 'failed' });
    expect(failed.data?.sessions.map((s) => s.id)).toEqual([broken]);

    const all = await helper.getImportHistory({});
    expect(all.data?.sessions.map((s) => s.id).sort()).toEqual(
      [done, broken].sort()
    );
  });
});
