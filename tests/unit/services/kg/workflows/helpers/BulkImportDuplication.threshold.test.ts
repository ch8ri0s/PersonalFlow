// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — the legacy search's contact threshold is a per-call argument;
 * without one it is 0.7. DW-1294: a run with the canonical matcher wired
 * decides contacts by the UnifiedDedupMatcher band and ignores it.
 */
import { describe, it, expect, vi } from 'vitest';
import { BulkImportDuplication } from '../../../../../../src/services/kg/workflows/helpers/BulkImportDuplication';
import { UnifiedDedupMatcher } from '../../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { BlockingKeyService } from '../../../../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import { ImportContactPoolError } from '../../../../../../src/services/kg/workflows/helpers/ImportContactMatcher';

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

  it('a wired run decides contacts with the canonical matcher, never the 0.7 search (DW-1294)', async () => {
    const existing = {
      id: 'c1',
      type: 'Contact',
      properties: {
        first_name: 'Ann',
        last_name: 'Lee',
        email: 'ann@example.com',
      },
    };
    const searchService = { findDuplicates: vi.fn() };
    const helper = new BulkImportDuplication(searchService);
    helper.setContactMatching({
      unifiedMatcher: new UnifiedDedupMatcher(),
      blockingKeys: new BlockingKeyService({ repo: {} as never }),
      loadContacts: async () => [existing as never],
    });

    const run = helper.startRun();
    // A threshold argument is ignored on the canonical path: the band decides.
    const result = await run.findDuplicate(item, 0.1);

    expect(result).toEqual({ success: true, data: existing });
    expect(searchService.findDuplicates).not.toHaveBeenCalled();
  });

  it('a wired run fails the run when the contact pool cannot be read (DW-1300 review)', async () => {
    const helper = new BulkImportDuplication({});
    helper.setContactMatching({
      unifiedMatcher: new UnifiedDedupMatcher(),
      blockingKeys: new BlockingKeyService({ repo: {} as never }),
      loadContacts: async () => {
        throw new Error('db locked');
      },
    });
    const lookup = helper.startRun().findDuplicate(item);
    await expect(lookup).rejects.toBeInstanceOf(ImportContactPoolError);
    await expect(lookup).rejects.toThrow(/db locked/);
  });

  it("a wired run reports a failure of one row's lookup as a failed lookup", async () => {
    const unifiedMatcher = new UnifiedDedupMatcher();
    vi.spyOn(unifiedMatcher, 'scorePair').mockImplementation(() => {
      throw new Error('scoring broke');
    });
    const helper = new BulkImportDuplication({});
    helper.setContactMatching({
      unifiedMatcher,
      blockingKeys: new BlockingKeyService({ repo: {} as never }),
      loadContacts: async () => [
        {
          id: 'c-1',
          type: 'Contact',
          name: '',
          properties: { ...item.data },
          confidence: 1,
          is_current: 1,
          deleted_at: null,
        } as never,
      ],
    });
    const result = await helper.startRun().findDuplicate(item);
    expect(result).toEqual({
      success: false,
      error: 'scoring broke',
      data: null,
    });
  });

  it('a run without the matcher falls back to the legacy search (and keeps remember/forget inert)', async () => {
    const searchService = {
      findDuplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };
    const run = new BulkImportDuplication(searchService).startRun();
    run.remember({ id: 'x', type: 'Contact' } as never);
    run.forget('x');
    await run.findDuplicate(item, 0.93);
    expect(searchService.findDuplicates).toHaveBeenCalledWith(
      expect.objectContaining({ similarity_threshold: 0.93 })
    );
  });

  it('a wired run still sends companies to the legacy name search', async () => {
    const company = { id: 'co1' };
    const searchService = {
      searchByName: vi
        .fn()
        .mockResolvedValue({ success: true, data: [company] }),
    };
    const helper = new BulkImportDuplication(searchService);
    helper.setContactMatching({
      unifiedMatcher: new UnifiedDedupMatcher(),
      blockingKeys: new BlockingKeyService({ repo: {} as never }),
      loadContacts: async () => [],
    });
    const result = await helper
      .startRun()
      .findDuplicate({ entity_type: 'Company', data: { name: 'Acme' } });
    expect(result.data).toBe(company);
  });
});
