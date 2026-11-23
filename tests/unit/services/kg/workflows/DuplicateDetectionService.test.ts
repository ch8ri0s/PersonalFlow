// SPDX-License-Identifier: EUPL-1.2
/**
 * Slim contract tests for the DEPRECATED DuplicateDetectionService wrapper.
 *
 * `DuplicateDetectionService` is `@deprecated` (use `DeduplicationService`).
 * Per ADR-009, fuzzy-matching BEHAVIOR (name/email/phone variations, phonetics,
 * diacritics, threshold boundaries) is owned by the canonical scenario surface
 * (`tests/fixtures/dedup/scenarios/` driven through
 * `DeduplicationService.findAllDuplicates`). Those assertions were removed here
 * rather than re-tested against the retiring wrapper.
 *
 * What remains is only the wrapper's OWN API contract that still has PRODUCTION
 * callers:
 *   - `batchDetectDuplicates` (CSV bulk-import → sessionHandlers.ts)
 *   - `findBestMatch` (email-first → name fallback, match_type, best-of-N) — the
 *     orchestration `batchDetectDuplicates` is built on
 *   - `recommended_action` thresholds (update/skip/create_anyway) consumed by the
 *     import UI
 *   - delegation of `runFullScan` / `getDuplicateSuggestions` /
 *     `checkSingleContact` / `setDeepScanDeps` to the underlying
 *     `DuplicateScanService` (checkSingleContact → ContactCreationWorkflow.ts,
 *     setDeepScanDeps → serviceInitialization.ts).
 *
 * @see /docs/architecture-decisions/ADR-009-deduplication-test-surface.md
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { DuplicateDetectionService } from '../../../../../src/services/kg/workflows/DuplicateDetectionService';
import type { DatabaseService } from '../../../../../src/types/services';
import type { RepositoryManager } from '../../../../../src/repositories/RepositoryManager';
import type { Entity } from '../../../../../src/types/kg';
import type { ContactImportData } from '../../../../../src/types/bulkImport';
import { createMockDatabase } from '../../../../helpers/mockDatabase';

function contact(id: string, properties: Record<string, unknown>): Entity {
  return {
    id,
    type: 'Contact',
    name: `${properties.first_name ?? ''} ${properties.last_name ?? ''}`.trim(),
    properties,
    is_current: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  } as Entity;
}

describe('DuplicateDetectionService (deprecated wrapper contract)', () => {
  let service: DuplicateDetectionService;
  let mockDb: DatabaseService;
  let mockRepositoryManager: RepositoryManager;
  let mockSearchService: {
    findByEmail: ReturnType<typeof vi.fn>;
    searchByName: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    mockDb = createMockDatabase();
    mockRepositoryManager = {
      getEntityRepository: vi.fn(),
      getRelationRepository: vi.fn(),
      isInitialized: vi.fn().mockReturnValue(true),
      initialize: vi.fn().mockResolvedValue(undefined),
    } as any;

    mockSearchService = {
      findByEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
      searchByName: vi.fn().mockResolvedValue({ success: true, data: [] }),
    };

    service = new DuplicateDetectionService(
      mockDb,
      mockRepositoryManager,
      mockSearchService
    );
    await service.initialize();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  // --------------------------------------------------------------------------
  // findBestMatch — email-first → name fallback orchestration (feeds batch)
  // --------------------------------------------------------------------------
  describe('findBestMatch', () => {
    it('returns the email-exact match when the email search hits', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [
          contact('contact-1', {
            first_name: 'John',
            email: 'john@example.com',
          }),
        ],
      });

      const result = await service.findBestMatch({
        first_name: 'John',
        email: 'john@example.com',
      });

      expect(result.success).toBe(true);
      expect(result.data?.existing_contact_id).toBe('contact-1');
      expect(result.data?.confidence).toBeGreaterThan(90);
      expect(result.data?.match_type).toBe('email_exact');
    });

    it('falls back to name matching when the email search misses', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });
      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [contact('contact-1', { first_name: 'John', last_name: 'Doe' })],
      });

      const result = await service.findBestMatch({
        first_name: 'John',
        last_name: 'Doe',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(['email_exact', 'name_fuzzy']).toContain(result.data?.match_type);
      expect(mockSearchService.searchByName).toHaveBeenCalled();
    });

    it('returns null when neither email nor name search finds a candidate', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });
      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.findBestMatch({
        first_name: 'Unknown',
        email: 'unknown@example.com',
      });

      expect(result.success).toBe(true);
      expect(result.data).toBeNull();
    });

    it('selects the highest-confidence candidate among several', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [
          contact('contact-1', {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          }),
          contact('contact-2', {
            first_name: 'John',
            email: 'john@example.com',
          }),
        ],
      });

      const result = await service.findBestMatch({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
      });

      expect(result.success).toBe(true);
      // contact-1 has more matching fields → higher weighted confidence.
      expect(result.data?.existing_contact_id).toBe('contact-1');
    });
  });

  // --------------------------------------------------------------------------
  // batchDetectDuplicates — the CSV bulk-import production contract
  // --------------------------------------------------------------------------
  describe('batchDetectDuplicates', () => {
    it('produces one result per row with 1-based row numbers', async () => {
      mockSearchService.findByEmail
        .mockResolvedValueOnce({
          success: true,
          data: [
            contact('contact-1', {
              first_name: 'John',
              email: 'john@example.com',
            }),
          ],
        })
        .mockResolvedValueOnce({ success: true, data: [] });

      const result = await service.batchDetectDuplicates([
        { first_name: 'John', email: 'john@example.com' },
        { first_name: 'Jane', email: 'jane@example.com' },
      ]);

      expect(result.success).toBe(true);
      expect(result.data?.length).toBe(2);
      expect(result.data?.[0]?.csv_row_number).toBe(1);
      expect(result.data?.[0]?.matches.length).toBeGreaterThan(0);
      expect(result.data?.[1]?.csv_row_number).toBe(2);
      expect(result.data?.[1]?.matches.length).toBe(0);
    });

    it('returns an empty result set for an empty dataset', async () => {
      const result = await service.batchDetectDuplicates([]);
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('echoes the row fields into csv_data', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });
      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      const rows: ContactImportData[] = [
        {
          first_name: 'John',
          last_name: 'Doe',
          email: 'john@example.com',
          company: 'Acme',
        },
      ];

      const result = await service.batchDetectDuplicates(rows);

      expect(result.success).toBe(true);
      expect(result.data?.[0]?.csv_data).toMatchObject({
        first_name: 'John',
        last_name: 'Doe',
        email: 'john@example.com',
        company: 'Acme',
      });
    });
  });

  // --------------------------------------------------------------------------
  // recommended_action thresholds — the import UI's decision contract
  // --------------------------------------------------------------------------
  describe('recommended_action thresholds', () => {
    it('recommends "update" for a high-confidence match (>= 90)', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [
          contact('contact-1', {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com',
          }),
        ],
      });

      const result = await service.batchDetectDuplicates([
        { first_name: 'John', last_name: 'Doe', email: 'john@example.com' },
      ]);

      expect(result.data?.[0]?.recommended_action).toBe('update');
    });

    it('recommends "skip" or "create_anyway" for a medium/low fuzzy match', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });
      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [contact('contact-1', { first_name: 'John', last_name: 'Doe' })],
      });

      const result = await service.batchDetectDuplicates([
        { first_name: 'Jon', last_name: 'Do' },
      ]);

      expect(['skip', 'create_anyway']).toContain(
        result.data?.[0]?.recommended_action
      );
    });

    it('recommends "create_anyway" when there is no match', async () => {
      mockSearchService.findByEmail.mockResolvedValue({
        success: true,
        data: [],
      });
      mockSearchService.searchByName.mockResolvedValue({
        success: true,
        data: [],
      });

      const result = await service.batchDetectDuplicates([
        { first_name: 'New', last_name: 'Contact', email: 'new@example.com' },
      ]);

      expect(result.data?.[0]?.recommended_action).toBe('create_anyway');
    });
  });

  // --------------------------------------------------------------------------
  // Delegation to the underlying DuplicateScanService — the wrapper is a
  // thin forwarder for the scan/suggestion/single-check surface.
  // --------------------------------------------------------------------------
  describe('delegation to DuplicateScanService', () => {
    let scanService: {
      runFullScan: ReturnType<typeof vi.fn>;
      getDuplicateSuggestions: ReturnType<typeof vi.fn>;
      checkSingleContact: ReturnType<typeof vi.fn>;
      setDeepScanDeps: ReturnType<typeof vi.fn>;
    };

    beforeEach(() => {
      scanService = {
        runFullScan: vi.fn().mockResolvedValue({ success: true, data: {} }),
        getDuplicateSuggestions: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        checkSingleContact: vi
          .fn()
          .mockResolvedValue({ success: true, data: {} }),
        setDeepScanDeps: vi.fn(),
      };
      (service as any).scanService = scanService;
    });

    it('runFullScan forwards options to the scan service', async () => {
      const options = { similarity_threshold: 0.8 };
      const out = await service.runFullScan(options);
      expect(scanService.runFullScan).toHaveBeenCalledWith(options);
      expect(out).toEqual({ success: true, data: {} });
    });

    it('getDuplicateSuggestions forwards the status filter', async () => {
      await service.getDuplicateSuggestions('pending');
      expect(scanService.getDuplicateSuggestions).toHaveBeenCalledWith(
        'pending'
      );
    });

    it('checkSingleContact forwards its options', async () => {
      const options = { contact_id: 'c-1', skip_recent_check: true };
      await service.checkSingleContact(options);
      expect(scanService.checkSingleContact).toHaveBeenCalledWith(options);
    });

    it('setDeepScanDeps forwards the deep-scan dependencies', () => {
      const deps = { refreshMailbox: vi.fn() } as any;
      service.setDeepScanDeps(deps);
      expect(scanService.setDeepScanDeps).toHaveBeenCalledWith(deps);
    });
  });

  // --------------------------------------------------------------------------
  // DW-282: the targeted, review-only per-contact check.
  // --------------------------------------------------------------------------
  describe('checkContacts (DW-282)', () => {
    const sweepResult = {
      scanned: 1,
      queued: 1,
      autoMerged: 0,
      skippedKeepSeparate: 0,
      truncatedCandidates: 0,
      cancelled: false,
    };

    it('runs the historical sweep in targeted mode, review-only by default', async () => {
      const run = vi.fn().mockResolvedValue(sweepResult);
      service.setHistoricalDedupSweep({ run } as any);

      const out = await service.checkContacts(['c-1', 'c-2']);

      expect(run).toHaveBeenCalledWith({
        entityIds: ['c-1', 'c-2'],
        autoMerge: false,
        signal: undefined,
      });
      expect(out).toEqual({ success: true, data: sweepResult });
    });

    it('forwards an explicit autoMerge and signal', async () => {
      const run = vi.fn().mockResolvedValue(sweepResult);
      service.setHistoricalDedupSweep({ run } as any);
      const controller = new AbortController();

      await service.checkContacts(['c-1'], {
        autoMerge: true,
        signal: controller.signal,
      });

      expect(run).toHaveBeenCalledWith({
        entityIds: ['c-1'],
        autoMerge: true,
        signal: controller.signal,
      });
    });

    it('returns a failed result (never throws) when the sweep is not wired', async () => {
      const out = await service.checkContacts(['c-1']);

      expect(out.success).toBe(false);
      expect(out.error).toMatch(/not wired/);
    });

    it('serializes overlapping calls: the second starts after the first settled', async () => {
      const events: string[] = [];
      let releaseFirst!: () => void;
      const run = vi
        .fn()
        .mockImplementationOnce(async () => {
          events.push('first:start');
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
          events.push('first:end');
          throw new Error('first failed');
        })
        .mockImplementationOnce(async () => {
          events.push('second:start');
          return sweepResult;
        });
      service.setHistoricalDedupSweep({ run } as any);

      const first = service.checkContacts(['c-1']);
      const second = service.checkContacts(['c-2']);
      await vi.waitFor(() => expect(events).toEqual(['first:start']));
      releaseFirst();

      expect((await first).success).toBe(false);
      expect(await second).toEqual({ success: true, data: sweepResult });
      expect(events).toEqual(['first:start', 'first:end', 'second:start']);
    });

    it('returns a failed result when the sweep throws', async () => {
      service.setHistoricalDedupSweep({
        run: vi.fn().mockRejectedValue(new Error('matcher exploded')),
      } as any);

      const out = await service.checkContacts(['c-1']);

      expect(out.success).toBe(false);
    });
  });
});
