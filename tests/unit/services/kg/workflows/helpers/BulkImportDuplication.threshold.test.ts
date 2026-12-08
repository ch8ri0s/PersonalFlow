// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — the contact duplicate threshold is a per-call argument on both
 * detection paths; CSV (no argument) keeps 0.7.
 */
import { describe, it, expect, vi } from 'vitest';
import { BulkImportDuplication } from '../../../../../../src/services/kg/workflows/helpers/BulkImportDuplication';

const item = {
  entity_type: 'Contact' as const,
  data: { first_name: 'Ann', last_name: 'Lee', email: 'ann@example.com' },
};

describe('BulkImportDuplication threshold', () => {
  it('uses 0.7 on the search path when no threshold is given', async () => {
    const searchService = {
      findDuplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };
    await new BulkImportDuplication(searchService).findDuplicate(item);
    expect(searchService.findDuplicates).toHaveBeenCalledWith(
      expect.objectContaining({ similarity_threshold: 0.7 })
    );
  });

  it('passes the given threshold on the search path', async () => {
    const existing = { id: 'c1' };
    const searchService = {
      findDuplicates: vi
        .fn()
        .mockResolvedValue({ success: true, data: [{ entity: existing }] }),
    };
    const result = await new BulkImportDuplication(searchService).findDuplicate(
      item,
      0.93
    );
    expect(searchService.findDuplicates).toHaveBeenCalledWith(
      expect.objectContaining({ similarity_threshold: 0.93 })
    );
    expect(result.data).toBe(existing);
  });

  it('passes the given threshold on the DeduplicationService path', async () => {
    const deduplicationService = {
      findDuplicatesFlat: vi
        .fn()
        .mockResolvedValue({ success: true, data: [] }),
    };
    const helper = new BulkImportDuplication({}, deduplicationService as never);
    await helper.findDuplicate(item, 0.93);
    await helper.findDuplicate(item);
    expect(deduplicationService.findDuplicatesFlat).toHaveBeenNthCalledWith(
      1,
      expect.anything(),
      { threshold: 0.93, entityType: 'Contact', maxCandidates: 1 }
    );
    expect(deduplicationService.findDuplicatesFlat).toHaveBeenNthCalledWith(
      2,
      expect.anything(),
      { threshold: 0.7, entityType: 'Contact', maxCandidates: 1 }
    );
  });
});
