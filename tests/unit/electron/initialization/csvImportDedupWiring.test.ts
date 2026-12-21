// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1294 — the composition root wires the canonical contact matcher into
 * `BulkImportService`. The bug was a "canonical branch" no construction site
 * ever wired, so every import fell back to the legacy 0.7 search; this pins
 * the wiring itself.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const setContactDuplicateMatching = vi.fn();

vi.mock('../../../../src/services/kg/workflows/BulkImportService', () => ({
  BulkImportService: class {
    setValidationService = vi.fn();
    setContactRelationService = vi.fn();
    setContactDuplicateMatching = setContactDuplicateMatching;
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock('../../../../src/services/kg/workflows/CSVParserService', () => ({
  CSVParserService: class {
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock('../../../../src/services/kg/workflows/ColumnMappingService', () => ({
  ColumnMappingService: class {
    initialize = vi.fn().mockResolvedValue(undefined);
  },
}));
vi.mock(
  '../../../../src/services/kg/workflows/DuplicateDetectionService',
  () => ({
    DuplicateDetectionService: class {
      initialize = vi.fn().mockResolvedValue(undefined);
      setDeepScanDeps = vi.fn();
      setHistoricalDedupSweep = vi.fn();
    },
  })
);

import { initializeCSVImportServices } from '../../../../src/electron/serviceInitialization';
import { UnifiedDedupMatcher } from '../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';

describe('initializeCSVImportServices wires the import matcher (DW-1294)', () => {
  const searchEntities = vi.fn();

  beforeEach(async () => {
    vi.clearAllMocks();
    await initializeCSVImportServices(
      {} as never,
      {
        repositoryManager: {} as never,
        kgEntityService: { searchEntities } as never,
        kgRelationshipService: {} as never,
        kgSearchService: {} as never,
        validationService: {} as never,
        transactionManager: {} as never,
      } as never
    );
  });

  it('passes the app matcher, the sweep key computation and a contact reader', () => {
    expect(setContactDuplicateMatching).toHaveBeenCalledTimes(1);
    const deps = setContactDuplicateMatching.mock.calls[0]![0];
    expect(deps.unifiedMatcher).toBeInstanceOf(UnifiedDedupMatcher);
    expect(typeof deps.blockingKeys.computeKeys).toBe('function');
  });

  it('reads every current Contact through EntityService', async () => {
    const contacts = [{ id: 'c1', type: 'Contact' }];
    searchEntities.mockResolvedValue({ success: true, data: contacts });
    const deps = setContactDuplicateMatching.mock.calls[0]![0];
    await expect(deps.loadContacts()).resolves.toBe(contacts);
    expect(searchEntities).toHaveBeenCalledWith({ type: 'Contact' });
  });

  it('a failed contact read fails the lookup instead of reading as "no contacts"', async () => {
    searchEntities.mockResolvedValue({ success: false, error: 'db locked' });
    const deps = setContactDuplicateMatching.mock.calls[0]![0];
    await expect(deps.loadContacts()).rejects.toThrow('db locked');
    searchEntities.mockResolvedValue({ success: true });
    await expect(deps.loadContacts()).rejects.toThrow(
      'Could not read contacts'
    );
  });
});
