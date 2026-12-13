/**
 * DW-1132 — `BulkImportService.previewDuplicates`, the import preview's
 * read-only run of the matcher `bulkImport` uses before each create.
 * It must ask the same question (same normalized fields, same default
 * threshold) and must never write.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BulkImportService } from '../../../../src/services/kg/workflows/BulkImportService';
import { TransactionManager } from '../../../../src/services/kg/TransactionManager';

describe('BulkImportService.previewDuplicates (DW-1132)', () => {
  const entityService = { createEntity: vi.fn(), updateEntity: vi.fn() };
  const searchService = {
    findDuplicates: vi.fn(),
    findByEmail: vi.fn(),
    searchByName: vi.fn(),
  };
  let service: BulkImportService;

  beforeEach(() => {
    vi.clearAllMocks();
    const db = {
      beginTransaction: vi.fn(),
      commit: vi.fn(),
      rollback: vi.fn(),
    };
    service = new BulkImportService(
      db as any,
      entityService,
      {},
      searchService,
      new TransactionManager(db as any)
    );
  });

  it('matches each row like bulkImport does and writes nothing', async () => {
    const ada = { id: 'c-ada', type: 'Contact', name: 'Ada Lovelace' };
    searchService.findDuplicates
      .mockResolvedValueOnce({
        success: true,
        data: [{ entity: ada, similarity: 0.95 }],
      })
      .mockResolvedValueOnce({ success: true, data: [] });

    const result = await service.previewDuplicates([
      // camelCase mapping keys are normalized, as bulkImport normalizes them
      {
        entity_type: 'Contact',
        data: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@x.io' },
      },
      { entity_type: 'Contact', data: { email: 'new@x.io' } },
    ]);

    expect(result).toEqual({
      success: true,
      data: [
        { index: 0, match: ada, same_as_index: null },
        { index: 1, match: null, same_as_index: null },
      ],
    });
    expect(searchService.findDuplicates).toHaveBeenNthCalledWith(1, {
      entity_type: 'Contact',
      properties: {
        first_name: 'Ada',
        last_name: 'Lovelace',
        email: 'ada@x.io',
      },
      similarity_threshold: 0.7,
      max_results: 1,
    });
    expect(entityService.createEntity).not.toHaveBeenCalled();
    expect(entityService.updateEntity).not.toHaveBeenCalled();
  });

  it('a failed lookup for one row reads as "no match" for that row only', async () => {
    searchService.findDuplicates
      .mockRejectedValueOnce(new Error('FTS busy'))
      .mockResolvedValueOnce({
        success: true,
        data: [{ entity: { id: 'c-2' }, similarity: 0.9 }],
      });

    const result = await service.previewDuplicates([
      { entity_type: 'Contact', data: { email: 'a@x.io' } },
      { entity_type: 'Contact', data: { email: 'b@x.io' } },
    ]);

    expect(result.data).toEqual([
      { index: 0, match: null, same_as_index: null },
      { index: 1, match: { id: 'c-2' }, same_as_index: null },
    ]);
  });
});
