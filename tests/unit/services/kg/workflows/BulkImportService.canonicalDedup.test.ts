// SPDX-License-Identifier: EUPL-1.2
/**
 * DW-1294 — `BulkImportService` with the canonical contact matcher wired, as
 * production wires it: the commit and the preview each run ONE matcher per
 * run; the commit puts the contacts it writes into the run's index and takes
 * them back out when their batch rolls back; the preview pretends the rows it
 * would create exist, so a repeat names its earlier row. In update mode both
 * re-index the contacts they update (DW-1305).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BulkImportService } from '../../../../../src/services/kg/workflows/BulkImportService';
import { UnifiedDedupMatcher } from '../../../../../src/services/kg/workflows/deduplication/scoring/UnifiedDedupMatcher';
import { BlockingKeyService } from '../../../../../src/services/kg/workflows/deduplication/blocking/BlockingKeyService';
import type { Entity } from '../../../../../src/services/kg/EntityService.types';
import type { BulkImportItem } from '../../../../../src/services/kg/workflows/helpers/types';

const contact = (id: string, properties: Record<string, unknown>): Entity =>
  ({
    id,
    type: 'Contact',
    name: '',
    properties,
    confidence: 1,
    is_current: 1,
    deleted_at: null,
  }) as Entity;

const row = (data: Record<string, unknown>): BulkImportItem => ({
  entity_type: 'Contact',
  data,
});

const bo = { first_name: 'Bo', last_name: 'Ek', email: 'bo@x.io' };

describe('BulkImportService with the canonical matcher (DW-1294)', () => {
  let pool: Entity[];
  let entityService: { createEntity: any; updateEntity: any };
  let searchService: { findDuplicates: any };
  let transactionManager: { withTransaction: any };
  let loadContacts: any;
  let service: BulkImportService;
  let created = 0;

  beforeEach(() => {
    created = 0;
    pool = [];
    entityService = {
      createEntity: vi.fn(async ({ data, source }: any) => ({
        success: true,
        data: { ...contact(`new-${++created}`, data), source },
      })),
      updateEntity: vi.fn(async ({ id, data }: any) => ({
        success: true,
        data: contact(id, data),
      })),
    };
    searchService = { findDuplicates: vi.fn() };
    transactionManager = { withTransaction: vi.fn(async (fn: any) => fn()) };
    loadContacts = vi.fn(async () => pool);
    service = new BulkImportService(
      {} as never,
      entityService,
      {},
      searchService,
      transactionManager as never
    );
    service.setContactDuplicateMatching({
      // As in production: a live source-record reader. These contacts have
      // none, so same-source never applies (DW-361).
      unifiedMatcher: new UnifiedDedupMatcher({
        sourceRecordRepo: { getLiveByEntity: () => [] } as never,
      }),
      blockingKeys: new BlockingKeyService({ repo: {} as never }),
      loadContacts,
    });
  });

  it('commit: one pool read per run, the legacy search never runs, a repeat matches the contact just created', async () => {
    const result = await service.bulkImport({
      items: [row(bo), row({ ...bo, first_name: 'BO' })],
      auto_deduplicate: true,
      duplicate_handling: 'skip',
      source: 'csv_import_s1',
    });

    expect(result.data!.created.map((e) => e.id)).toEqual(['new-1']);
    expect(result.data!.skipped.map((e) => e.id)).toEqual(['new-1']);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(searchService.findDuplicates).not.toHaveBeenCalled();
    // The source the rows are written with is the one the matcher saw.
    expect(entityService.createEntity).toHaveBeenCalledWith(
      expect.objectContaining({ source: 'csv_import_s1' })
    );
  });

  it('commit: each run starts from a fresh pool read', async () => {
    await service.bulkImport({ items: [row(bo)], auto_deduplicate: true });
    await service.bulkImport({ items: [row(bo)], auto_deduplicate: true });
    expect(loadContacts).toHaveBeenCalledTimes(2);
    // The second run's pool (the mock) does not hold the first run's contact.
    expect(entityService.createEntity).toHaveBeenCalledTimes(2);
  });

  it('commit: a contact of a rolled-back batch is forgotten', async () => {
    transactionManager.withTransaction
      .mockImplementationOnce(async (fn: any) => {
        await fn();
        throw new Error('commit failed');
      })
      .mockImplementation(async (fn: any) => fn());

    const result = await service.bulkImport({
      items: [row(bo), row({ ...bo })],
      batch_size: 1,
      auto_deduplicate: true,
      duplicate_handling: 'skip',
    });

    // Row 2 does not match row 1's contact, which was rolled back.
    expect(entityService.createEntity).toHaveBeenCalledTimes(2);
    expect(result.data!.skipped).toEqual([]);
  });

  // Ann exists with an email only. Row 1 is Ann (same email) and adds her
  // phone; row 2 is Ann by name and that phone alone.
  const annRows = [
    row({
      first_name: 'Ann',
      last_name: 'Lee',
      email: 'ann@example.com',
      phone: '+41 79 000 00 01',
    }),
    row({ first_name: 'Ann', last_name: 'Lee', phone: '+41 79 000 00 01' }),
  ];

  const annPool = () => [
    contact('c-ann', {
      first_name: 'Ann',
      last_name: 'Lee',
      email: 'ann@example.com',
    }),
  ];

  it('update (DW-1305): an update is re-indexed on both paths, so row 2 is Ann on both', async () => {
    pool = annPool();
    const forecast = await service.previewDuplicates(annRows, {
      duplicate_handling: 'update',
    });
    const result = await service.bulkImport({
      items: annRows,
      batch_size: 1,
      auto_deduplicate: true,
      duplicate_handling: 'update',
    });

    expect(forecast.data!.map((r) => r.match?.id ?? null)).toEqual([
      'c-ann',
      'c-ann',
    ]);
    expect(result.data!.merged.map((e) => e.id)).toEqual(['c-ann', 'c-ann']);
    expect(result.data!.created).toEqual([]);
  });

  it('skip: nothing is written, so row 2 is a new contact on both paths', async () => {
    pool = annPool();
    const forecast = await service.previewDuplicates(annRows, {
      duplicate_handling: 'skip',
    });
    const result = await service.bulkImport({
      items: annRows,
      auto_deduplicate: true,
      duplicate_handling: 'skip',
    });
    expect(forecast.data!.map((r) => r.match?.id ?? null)).toEqual([
      'c-ann',
      null,
    ]);
    expect(result.data!.skipped.map((e) => e.id)).toEqual(['c-ann']);
    expect(result.data!.created).toHaveLength(1);
  });

  it('update: a rolled-back batch puts the contact back as it was indexed', async () => {
    pool = annPool();
    transactionManager.withTransaction
      .mockImplementationOnce(async (fn: any) => {
        await fn();
        throw new Error('commit failed');
      })
      .mockImplementation(async (fn: any) => fn());

    const result = await service.bulkImport({
      items: [
        annRows[0]!,
        annRows[1]!,
        row({ first_name: 'Ann', last_name: 'Lee', email: 'ann@example.com' }),
      ],
      batch_size: 1,
      auto_deduplicate: true,
      duplicate_handling: 'update',
    });

    // Row 1's update rolled back: row 2 (her new phone only) is not Ann,
    // and row 3 still finds Ann by her email (not dropped from the index).
    expect(result.data!.created).toHaveLength(1);
    expect(entityService.updateEntity).toHaveBeenCalledTimes(2);
    expect(entityService.updateEntity).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 'c-ann' })
    );
  });

  it('update: a failed update is not re-indexed', async () => {
    pool = annPool();
    entityService.updateEntity.mockResolvedValueOnce({
      success: false,
      error: 'nope',
    });
    const result = await service.bulkImport({
      items: annRows,
      auto_deduplicate: true,
      duplicate_handling: 'update',
    });
    // Row 1 falls through to create; row 2 then matches that new contact.
    expect(result.data!.merged.map((e) => e.id)).toEqual(['new-1']);
  });

  it('commit: a created row is indexed from the row, with its real id', async () => {
    // The stored entity comes back reshaped (no phone in properties); the
    // index still keys it by the row's phone, as the preview does.
    entityService.createEntity.mockImplementation(async ({ source }: any) => ({
      success: true,
      data: { ...contact(`new-${++created}`, {}), source },
    }));
    const bo2 = {
      first_name: 'Bo',
      last_name: 'Ek',
      phone: '+41 79 000 00 02',
    };
    const result = await service.bulkImport({
      items: [row(bo2), row({ ...bo2 })],
      auto_deduplicate: true,
      duplicate_handling: 'skip',
    });
    expect(result.data!.created.map((e) => e.id)).toEqual(['new-1']);
    expect(result.data!.skipped.map((e) => e.id)).toEqual(['new-1']);
  });

  it('preview: names the earlier row a repeat is, and matches existing contacts first', async () => {
    const ann = contact('c-ann', {
      first_name: 'Ann',
      last_name: 'Lee',
      email: 'ann@example.com',
    });
    pool = [ann];

    const result = await service.previewDuplicates([
      row(bo),
      row({ first_name: 'Ann', last_name: 'Lee', email: 'ann@example.com' }),
      row({ ...bo, email: ' BO@x.io ' }),
      row({ first_name: 'Ann', last_name: 'Lee', email: 'ann@example.com' }),
    ]);

    expect(result.data).toEqual([
      { index: 0, match: null, same_as_index: null },
      { index: 1, match: ann, same_as_index: null },
      { index: 2, match: null, same_as_index: 0 },
      { index: 3, match: ann, same_as_index: null },
    ]);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(entityService.createEntity).not.toHaveBeenCalled();
    expect(entityService.updateEntity).not.toHaveBeenCalled();
  });

  it('preview: a row the import refuses (no name or email) is not remembered', async () => {
    const result = await service.previewDuplicates([
      row({ company: 'Acme', phone: '+41 79 000 00 02' }),
      row({ company: 'Acme', phone: '+41 79 000 00 02' }),
    ]);
    expect(result.data!.map((r) => r.same_as_index)).toEqual([null, null]);
  });

  it('preview: the pretend contact carries the row source and a joined name', async () => {
    const unifiedMatcher = new UnifiedDedupMatcher();
    const scorePair = vi.spyOn(unifiedMatcher, 'scorePair');
    service.setContactDuplicateMatching({
      unifiedMatcher,
      blockingKeys: new BlockingKeyService({ repo: {} as never }),
      loadContacts,
    });
    await service.previewDuplicates([
      { ...row(bo), source: 'csv_import_s2' },
      { ...row({ ...bo }), source: 'csv_import_s2' },
    ]);
    expect(scorePair).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        bId: 'import-preview-row:0',
        aSource: 'csv_import_s2',
        bSource: 'csv_import_s2',
      })
    );
  });

  describe('a failed contact-pool read fails the run (DW-1300 review)', () => {
    beforeEach(() => {
      loadContacts.mockImplementation(async () => {
        throw new Error('Could not read contacts');
      });
    });

    it('commit: returns an error, creates nothing and reads the pool once', async () => {
      const result = await service.bulkImport({
        items: [row(bo), row({ first_name: 'Cy', last_name: 'Bo' })],
        auto_deduplicate: true,
        duplicate_handling: 'skip',
      });
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Could not read contacts/);
      expect(entityService.createEntity).not.toHaveBeenCalled();
      expect(loadContacts).toHaveBeenCalledTimes(1);
    });

    it('commit: fails even when the run continues past failed batches', async () => {
      const result = await service.bulkImport({
        items: [row(bo)],
        auto_deduplicate: true,
        duplicate_handling: 'skip',
        fail_on_error: false,
      });
      expect(result.success).toBe(false);
      expect(entityService.createEntity).not.toHaveBeenCalled();
    });

    it('preview: success:false, so the wizard shows the check-failed state', async () => {
      const result = await service.previewDuplicates([row(bo), row(bo)]);
      expect(result.success).toBe(false);
      expect(result.error).toMatch(/Could not read contacts/);
      expect(loadContacts).toHaveBeenCalledTimes(1);
    });
  });

  describe('CSV refuses an invalid email (refuse_invalid_email, #1239): preview and commit agree on its repeats', () => {
    // Row 1 has an invalid email, so CSV commit refuses it before the
    // duplicate check; row 2 is the same person by name and phone.
    const refused = {
      first_name: 'Ann',
      last_name: 'Lee',
      email: 'ann@@example.com',
      phone: '+41 79 000 00 07',
    };
    const repeat = {
      first_name: 'Ann',
      last_name: 'Lee',
      phone: '+41 79 000 00 07',
    };

    it('commit: the refused row creates nothing, so its repeat is created', async () => {
      const result = await service.bulkImport({
        items: [row(refused), row(repeat)],
        auto_deduplicate: true,
        duplicate_handling: 'skip',
        refuse_invalid_email: true,
      });
      expect(result.data!.errors.map((e) => e.index)).toEqual([0]);
      expect(result.data!.created).toHaveLength(1);
      expect(result.data!.skipped).toHaveLength(0);
    });

    it('preview with the same rule: the repeat is not "same as" the refused row', async () => {
      const result = await service.previewDuplicates(
        [row(refused), row(repeat)],
        { refuse_invalid_email: true }
      );
      expect(result.data!.map((r) => r.same_as_index)).toEqual([null, null]);
    });

    it('preview without the rule (vCard semantics): the row is importable, so the repeat names it', async () => {
      const result = await service.previewDuplicates([
        row(refused),
        row(repeat),
      ]);
      expect(result.data!.map((r) => r.same_as_index)).toEqual([null, 0]);
    });
  });
});
