/**
 * DuplicateScanService.runFullScan — `persist` option.
 *
 * The MCP `find-duplicates` tool is a read tool that may run on a read-only
 * connection (AD-2), so it scans with `persist: false`. The scan must still
 * return the same suggestions; it just must not write them to
 * `duplicate_suggestions`. Every other caller keeps the default (persist).
 */
import { describe, it, expect } from 'vitest';
import { DuplicateScanService } from '../../../../../src/services/kg/workflows/DuplicateScanService';
import {
  buildDuplicateScanDb,
  contactRow,
} from '../../../../helpers/duplicateScanDbMock';

const ada = {
  first_name: 'Ada',
  last_name: 'Lovelace',
  email: 'ada@x.example',
};

function duplicatePairDb() {
  return buildDuplicateScanDb([contactRow('c-1', ada), contactRow('c-2', ada)]);
}

describe('DuplicateScanService.runFullScan — persist option', () => {
  it('stores the suggestions by default', async () => {
    const { db, runMock } = duplicatePairDb();
    const service = new DuplicateScanService(db as any);

    const result = await service.runFullScan({});

    expect(result.data!.suggestions).toHaveLength(1);
    expect(runMock).toHaveBeenCalledTimes(1);
    expect(runMock.mock.calls[0].slice(1, 3)).toEqual(['c-1', 'c-2']);
  });

  it('stores the suggestions when persist is true', async () => {
    const { db, runMock } = duplicatePairDb();

    await new DuplicateScanService(db as any).runFullScan({ persist: true });

    expect(runMock).toHaveBeenCalledTimes(1);
  });

  it('returns the same suggestions without writing when persist is false', async () => {
    const { db, runMock } = duplicatePairDb();

    const result = await new DuplicateScanService(db as any).runFullScan({
      persist: false,
    });

    expect(result.success).toBe(true);
    expect(
      result.data!.suggestions.map((s) => [s.contact1_id, s.contact2_id])
    ).toEqual([['c-1', 'c-2']]);
    expect(result.data!.duplicates_found).toBe(1);
    expect(runMock).not.toHaveBeenCalled();
  });

  it('neither stores nor returns a pair whose contact was deleted while the scan ran (DW-325)', async () => {
    const { db, runMock } = buildDuplicateScanDb(
      [contactRow('c-1', ada), contactRow('c-2', ada)],
      ['c-2']
    );

    const result = await new DuplicateScanService(db as any).runFullScan({});

    // Neither stored nor returned: a `persist: false` caller gets the same.
    expect(result.data!.suggestions).toEqual([]);
    expect(result.data!.duplicates_found).toBe(0);
    expect(runMock).not.toHaveBeenCalled();
  });

  it('does not return a pair naming a deleted contact when persist is false (DW-325)', async () => {
    const { db } = buildDuplicateScanDb(
      [contactRow('c-1', ada), contactRow('c-2', ada)],
      ['c-1']
    );

    const result = await new DuplicateScanService(db as any).runFullScan({
      persist: false,
    });

    expect(result.data!.suggestions).toEqual([]);
  });
});
